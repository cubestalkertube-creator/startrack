import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import { initApps } from '../src/apps.js';

test('drafts stay private; publishing exposes an immutable application by its unique command', async () => {
  const db = new DatabaseSync(':memory:');
  const { routes: r } = initApps(db);
  const author = { id: 1 }, friend = { id: 2 };
  const one = await r['POST /api/apps/save'](author, { name: 'Моя игра', html: '<h1>Игра</h1>' });
  const two = await r['POST /api/apps/save'](friend, { name: 'Моя игра', html: '<h1>Другая</h1>' });
  assert.notEqual(one.slug, two.slug);
  assert.equal(one.html, undefined, 'list responses must not ship executable code');
  const get = (who, id) => r['GET /api/apps/get'](who, {}, new URL('http://x/?id=' + id));
  await assert.rejects(get(friend, one.id), (e) => e[0] === 404);
  await assert.rejects(r['POST /api/apps/publish'](friend, { id: one.id }), (e) => e[0] === 404);
  const info = await r['POST /api/apps/publish'](author, { id: one.id, name: 'Готовая игра' });
  assert.match(info.slug, /^готовая-игра-/);
  const published = await get(friend, info.slug);
  assert.equal(published.name, 'Готовая игра');
  assert.equal(published.html, '<h1>Игра</h1>');
  await assert.rejects(r['POST /api/apps/save'](author, { ...one, html: 'replacement' }), (e) => e[0] === 409);
  await assert.rejects(r['POST /api/apps/delete'](friend, { id: one.id }), (e) => e[0] === 403);
  assert.equal((await r['GET /api/apps'](friend)).apps.length, 1);
  await r['POST /api/apps/delete'](author, { id: one.id });
  await assert.rejects(get(friend, info.slug), (e) => e[0] === 404);
  db.close();
});

test('saving a draft rejects empty source or name', () => {
  const db = new DatabaseSync(':memory:');
  const { save } = initApps(db), me = { id: 1 };
  assert.throws(() => save(me, { name: ' ', html: 'x' }), (e) => e[0] === 400);
  assert.throws(() => save(me, { name: 'Игра', html: ' ' }), (e) => e[0] === 400);
  db.close();
});

test('large HTML streams from upload to published game with isolation and embedded audio', async (t) => {
  const db = new DatabaseSync(':memory:');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'startrack-app-'));
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  const { routes, raw } = initApps(db, { directory, secret: 'test-secret' });
  const author = { id: 1 }, friend = { id: 2 };
  const html = '<meta name="startrack-viewport" content="640x480"><canvas width="640" height="480"></canvas>' +
    '<audio src="data:audio/wav;base64,AA=="></audio><!--' + 'я\"'.repeat(600_000) + '-->';
  async function request(method, url, me, body = '') {
    const payload = Buffer.from(body);
    const req = Object.assign(Readable.from([payload.subarray(0, 1), payload.subarray(1)]), {
      method, headers: { 'content-length': payload.length },
    });
    const chunks = [];
    const res = new Writable({ write(chunk, _enc, next) { chunks.push(chunk); next(); } });
    res.writeHead = (status, headers) => { res.headers = headers; res.status = status; };
    let json;
    assert.equal(await raw(req, res, url, (status, data) => { res.status = status; json = data; }, () => me), true);
    return { status: res.status, headers: res.headers, json, body: Buffer.concat(chunks).toString('utf8') };
  }
  const upload = new URL('https://startrack.test/api/apps/upload?name=Game');
  await assert.rejects(request('POST', upload, null, html), (e) => e[0] === 401);
  await assert.rejects(request('POST', upload, author, '   '), (e) => e[0] === 400);
  assert.deepEqual(fs.readdirSync(directory), []);
  const { json: app } = await request('POST', upload, author, html);
  assert.equal(db.prepare('SELECT html FROM chat_apps WHERE id = ?').get(app.id).html, '');
  const key = new URL('https://startrack.test/?id=' + app.id);
  await assert.rejects(routes['GET /api/apps/view'](friend, {}, key), (e) => e[0] === 404);
  await routes['POST /api/apps/publish'](author, { id: app.id });
  const view = await routes['GET /api/apps/view'](friend, {}, key);
  const url = new URL(view.document, upload);
  const game = await request('GET', url, null);
  assert.match(game.headers['Content-Security-Policy'], /^sandbox allow-scripts;.*media-src data: blob:;.*connect-src data: blob:/);
  assert.equal(game.body.endsWith(html), true);
  const legacy = await request('GET', new URL('/api/apps/get?id=' + app.id, upload), friend);
  assert.equal(JSON.parse(legacy.body).html, html);
  url.searchParams.delete('sig');
  await assert.rejects(request('GET', url, null), (e) => e[0] === 404);
  await routes['POST /api/apps/delete'](author, { id: app.id });
  assert.deepEqual(fs.readdirSync(directory), []);
  await assert.rejects(request('GET', new URL(view.document, upload), null), (e) => e[0] === 404);
});
