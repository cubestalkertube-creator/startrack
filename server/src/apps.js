import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

const APP_CSP = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' data: blob:; style-src 'unsafe-inline' data: blob:; img-src data: blob:; media-src data: blob:; font-src data: blob:; connect-src data: blob:; worker-src blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const VIEWPORT_SCRIPT = String.raw`<!doctype html><script>
(() => {
  const report = () => {
    const size = document.querySelector('meta[name="startrack-viewport"]')?.content.match(/^(\d+)\s*x\s*(\d+)$/i);
    const canvas = Array.from(document.querySelectorAll('canvas[width][height]'))
      .filter(c => c.getBoundingClientRect().width > 0 && c.getBoundingClientRect().height > 0)
      .reduce((main, c) => !main || c.width * c.height > main.width * main.height ? c : main, null);
    if (size || canvas) parent.postMessage({
      type: 'startrack-app-viewport',
      width: size ? Number(size[1]) : canvas.width,
      height: size ? Number(size[2]) : canvas.height,
    }, '*');
    return Boolean(size || canvas);
  };
  addEventListener('load', () => { if (!report()) setTimeout(report, 1200); }, { once: true });
})();
</script>`;

export function initApps(db, { directory, secret, minFree = 0 } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS chat_apps (
    id TEXT PRIMARY KEY, owner INTEGER NOT NULL, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL,
    description TEXT NOT NULL, html TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL, updated INTEGER NOT NULL
  ); CREATE INDEX IF NOT EXISTS chat_apps_owner ON chat_apps(owner, updated);`);
  if (!db.prepare('PRAGMA table_info(chat_apps)').all().some((column) => column.name === 'file')) {
    db.exec('ALTER TABLE chat_apps ADD COLUMN file TEXT');
  }
  if (directory) fs.mkdirSync(directory, { recursive: true });
  const fields = 'id, owner, name, slug, description, published, created, updated';
  const byKey = db.prepare(`SELECT ${fields}, file FROM chat_apps WHERE id = ? OR slug = ?`);
  const meta = ({ file, ...app }) => app;
  const readHtml = db.prepare('SELECT html FROM chat_apps WHERE id = ?');
  const removeFile = (file) => {
    if (!file) return;
    try { fs.rmSync(path.join(directory, file), { force: true }); }
    catch (error) { console.error('App file cleanup failed', error); }
  };
  function get(me, key) {
    const app = byKey.get(key, key);
    if (!app || (!app.published && app.owner !== me.id)) throw [404, 'Приложение не найдено или ещё не опубликовано'];
    return app;
  }
  function save(me, b, file = null) {
    const name = String(b.name || '').trim().slice(0, 60);
    const html = String(b.html || '');
    if (!name || (!file && !html.trim())) throw [400, 'Укажите название и HTML приложения'];
    let old;
    if (b.id) {
      old = get(me, String(b.id));
      if (old.owner !== me.id) throw [403, 'Менять приложение может только автор'];
      if (old.published) throw [409, 'Для новой версии создайте черновик: опубликованная версия уже отправлена людям'];
    }
    if (!old && db.prepare('SELECT COUNT(*) AS n FROM chat_apps WHERE owner = ?').get(me.id).n >= 100) throw [429, 'Можно создать до 100 приложений'];
    const id = old?.id || crypto.randomBytes(12).toString('hex');
    const base = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 36) || 'app';
    const slug = old?.slug || base + '-' + id.slice(0, 8);
    const now = Date.now();
    const description = String(b.description || '').trim().slice(0, 240);
    db.prepare(`INSERT INTO chat_apps (id, owner, name, slug, description, html, created, updated, file) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, html=excluded.html, updated=excluded.updated, file=excluded.file`)
      .run(id, me.id, name, slug, description, html, now, now, file);
    removeFile(old?.file);
    return meta(get(me, id));
  }
  const appKey = (url) => url.searchParams.get('id') || '';
  const viewMac = (id, expires) => crypto.createHmac('sha256', secret).update(`app-view:${id}:${expires}`).digest();
  const uploading = new Set();
  async function upload(req, me, url, authenticate) {
    const name = url.searchParams.get('name')?.trim();
    const size = Number(req.headers['content-length']);
    if (!name || (req.headers['content-length'] !== undefined && !size)) throw [400, 'Укажите название и HTML приложения'];
    if (uploading.has(me.id)) throw [429, 'Дождитесь окончания загрузки приложения'];
    const available = () => {
      const { bavail, bsize } = fs.statfsSync(directory);
      return bavail * bsize - minFree;
    };
    const free = available();
    if (free <= 0 || size > free) throw [507, 'На сервере недостаточно места'];
    const file = crypto.randomBytes(16).toString('hex') + '.html';
    const target = path.join(directory, file);
    let bytes = 0, hasContent = false;
    const decoder = new TextDecoder();
    uploading.add(me.id);
    try {
      // Keep the request outside the pipeline so an interrupted write can still return an HTTP error.
      const source = req.iterator({ destroyOnReturn: false });
      await pipeline(async function* () {
        let checkAfter = 0;
        for await (const chunk of source) {
          bytes += chunk.length;
          if (bytes > checkAfter) {
            if (available() < chunk.length) throw [507, 'На сервере недостаточно места'];
            checkAfter = bytes + 1024 * 1024;
          }
          if (!hasContent) hasContent = Boolean(decoder.decode(chunk, { stream: true }).trim());
          yield chunk;
        }
      }, fs.createWriteStream(target, { flags: 'wx' }));
      if (!bytes || (size && bytes !== size) || (!hasContent && !decoder.decode().trim())) throw [400, 'Загрузите непустой HTML-файл'];
      if (!authenticate()) throw [401, 'Нужен вход'];
      return save(me, { name }, file);
    } catch (error) {
      removeFile(file);
      if (error.code === 'ENOSPC') throw [507, 'На сервере недостаточно места'];
      throw error;
    } finally {
      uploading.delete(me.id);
    }
  }
  async function raw(req, res, url, send, authenticate) {
    const route = `${req.method} ${url.pathname}`;
    if (route === 'POST /api/apps/upload') {
      const me = authenticate();
      if (!me) throw [401, 'Нужен вход'];
      send(200, await upload(req, me, url, authenticate));
      return true;
    }
    if (route === 'GET /api/apps/get') {
      const me = authenticate();
      if (!me) throw [401, 'Нужен вход'];
      const app = get(me, appKey(url));
      if (!app.file) return false;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      await pipeline(async function* () {
        yield JSON.stringify(meta(app)).slice(0, -1) + ',"html":"';
        for await (const chunk of fs.createReadStream(path.join(directory, app.file), { encoding: 'utf8' })) {
          yield JSON.stringify(chunk).slice(1, -1);
        }
        yield '"}';
      }, res);
      return true;
    }
    if (route !== 'GET /api/apps/document') return false;
    const id = appKey(url);
    const expires = url.searchParams.get('expires') || '';
    const signature = url.searchParams.get('sig') || '';
    if (!/^[0-9a-f]{24}$/.test(id) || !/^\d{13}$/.test(expires) || Number(expires) < Date.now() ||
        !/^[A-Za-z0-9_-]{43}$/.test(signature) ||
        !crypto.timingSafeEqual(Buffer.from(signature, 'base64url'), viewMac(id, expires))) {
      throw [404, 'Приложение недоступно'];
    }
    const app = byKey.get(id, id);
    if (!app) throw [404, 'Приложение недоступно'];
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': APP_CSP,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    });
    if (!app.file) res.end(VIEWPORT_SCRIPT + readHtml.get(app.id).html);
    else await pipeline(async function* () {
      yield VIEWPORT_SCRIPT;
      yield* fs.createReadStream(path.join(directory, app.file));
    }, res);
    return true;
  }
  return { save, raw, removeFile, drop: (uid) => db.prepare('DELETE FROM chat_apps WHERE owner = ? RETURNING file').all(uid), routes: {
    'GET /api/apps': async (me) => ({ apps: db.prepare(`SELECT ${fields} FROM chat_apps WHERE owner = ? ORDER BY updated DESC`).all(me.id) }),
    'GET /api/apps/get': async (me, _b, url) => {
      const app = get(me, appKey(url));
      return { ...meta(app), html: readHtml.get(app.id).html };
    },
    'GET /api/apps/view': async (me, _b, url) => {
      const app = get(me, appKey(url));
      const expires = Date.now() + 600_000;
      const sig = viewMac(app.id, expires).toString('base64url');
      return { ...meta(app), document: `/api/apps/document?id=${app.id}&expires=${expires}&sig=${sig}` };
    },
    'GET /api/apps/info': async (me, _b, url) => meta(get(me, String(url.searchParams.get('id') || ''))),
    'POST /api/apps/save': async (me, b) => save(me, b),
    'POST /api/apps/publish': async (me, b) => {
      const app = get(me, String(b.id || ''));
      if (app.owner !== me.id) throw [403, 'Публиковать приложение может только автор'];
      if (b.name !== undefined && !String(b.name).trim()) throw [400, 'Укажите название'];
      const name = String(b.name || app.name).trim().slice(0, 60);
      const base = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 36) || 'app';
      const slug = app.published ? app.slug : base + '-' + app.id.slice(0, 8);
      db.prepare('UPDATE chat_apps SET published = 1, name = ?, slug = ?, updated = ? WHERE id = ?').run(name, slug, Date.now(), app.id);
      return meta(get(me, app.id));
    },
    'POST /api/apps/delete': async (me, b) => {
      const app = get(me, String(b.id || ''));
      if (app.owner !== me.id) throw [403, 'Удалять приложение может только автор'];
      db.prepare('DELETE FROM chat_apps WHERE id = ?').run(app.id);
      removeFile(app.file);
      return { ok: true };
    },
  } };
}
