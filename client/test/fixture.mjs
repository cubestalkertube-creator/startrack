import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../dist/', import.meta.url));
const server = fileURLToPath(new URL('../../server/', import.meta.url));

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return port;
}

export async function createFixture({ livekit = false } = {}) {
  if (!existsSync(join(web, 'index.html'))) throw new Error('Сначала соберите клиент через npm run build');
  const port = await freePort();
  const base = 'http://127.0.0.1:' + port;
  const dir = mkdtempSync(join(tmpdir(), 'startrack-browser-'));
  writeFileSync(join(dir, 'detectable.json'), '[]');
  const env = {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dir, WEB_DIR: web,
    APP_SECRET: randomUUID(), ADMIN_TOKEN: '', POLZA_API_KEY: '',
    LIVEKIT_API_KEY: 'testkey', LIVEKIT_API_SECRET: randomUUID(),
    LIVEKIT_URL: 'ws://127.0.0.1:1', LIVEKIT_API_HOST: 'http://127.0.0.1:1',
  };
  let child, browser, media;
  async function startMedia() {
    const apiPort = await freePort();
    const rtcPort = await freePort();
    const config = {
      port: apiPort, bind_addresses: ['127.0.0.1'],
      keys: { [env.LIVEKIT_API_KEY]: env.LIVEKIT_API_SECRET },
      rtc: { node_ip: '127.0.0.1', tcp_port: rtcPort, udp_port: rtcPort, use_external_ip: false },
      logging: { level: 'warn' },
    };
    env.LIVEKIT_URL = 'ws://127.0.0.1:' + apiPort;
    env.LIVEKIT_API_HOST = 'http://127.0.0.1:' + apiPort;
    media = spawn(process.env.LIVEKIT_BIN || 'livekit-server', ['--config-body', JSON.stringify(config)], {
      windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'],
    });
    await once(media, 'spawn');
    for (let i = 0; i < 120 && media.exitCode === null; i++) {
      if (await fetch(env.LIVEKIT_API_HOST).then(r => r.ok, () => false)) return;
      await pause(50);
    }
    throw new Error('Не удалось запустить тестовый LiveKit');
  }
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  }
  async function start() {
    child = spawn(process.execPath, ['src/index.js'], { cwd: server, env, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] });
    for (let i = 0; i < 160 && child.exitCode === null; i++) {
      if (await fetch(base + '/health').then(r => r.ok, () => false)) return;
      await pause(50);
    }
    throw new Error('API не запустился');
  }
  async function close() {
    await browser?.close();
    await stop();
    if (media?.pid && media.exitCode === null && media.signalCode === null) {
      media.kill();
      await once(media, 'exit');
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
  async function api(user, path, body, method = body ? 'POST' : 'GET') {
    const r = await fetch(base + '/api/' + path, {
      method, headers: { Authorization: 'Bearer ' + (user?.token || ''), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(path + ' ' + r.status + ' ' + await r.text());
    return r.json();
  }
  async function account(username, display, extra = {}) {
    const user = await api(null, 'register', { username, password: 'browser-test', tos_agreed: true });
    user.user = await api(user, 'me/profile', { display, ...extra });
    return user;
  }
  async function seed() {
    const me = await account('andrey', 'Андрей');
    const friend = await account('luna', 'Луна', { bio: 'Люблю игры с открытым миром и большие приключения.', custom: 'Собираю пати', bcolor: '#6043ac' });
    const others = [friend, await account('maxwell', 'Макс'), await account('mira', 'Мира'), await account('kit', 'Кит')];
    for (const u of others) {
      await api(me, 'friends/request', { username: u.user.username });
      await api(u, 'friends/accept', { userId: me.user.id });
    }
    const group = await api(me, 'groups/create', { name: 'Вечерний рейд', users: others.map(u => u.user.id) });
    await api(friend, 'group/messages', { group: group.id, text: 'Кто сегодня в игре?' });
    const { server } = await api(me, 'servers', { name: 'Орбита', description: 'Наша команда', language: 'ru' });
    const channel = server.channels.find(c => c.type === 'text');
    await api(me, 'channels/' + channel.id + '/messages', { text: 'Добро пожаловать в команду!' });
    for (const [u, text] of [
      [friend, 'Привет! Как насчёт пары каток сегодня?'],
      [me, 'Привет! Я за, только давай после восьми.'],
      [me, 'Макс и Мира тоже будут.'],
      [friend, 'Отлично, тогда в **20:30** в голосовом. 🎮'],
      [me, 'Договорились!'],
    ]) await api(u, 'dm/messages', { peer: u === me ? friend.user.id : me.user.id, text });
    return { me, friend, group, server, channel };
  }
  const errors = [];
  async function open(user, width = 1366, height = 800, mobile = width <= 760) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, locale: 'ru-RU' });
    page.setDefaultTimeout(6000);
    page.on('pageerror', e => { errors.push(e); console.error(e); });
    if (user) await page.addInitScript(({ base, token }) => {
      if (window === window.top && location.origin === base && !sessionStorage.getItem('init')) {
        sessionStorage.setItem('init', '1');
        localStorage.setItem('token', token);
      }
    }, { base, token: user.token });
    await page.goto(base + '/app', { waitUntil: 'domcontentloaded', timeout: 18000 });
    await page.locator(user ? '.app' : '.auth').waitFor();
    return page;
  }
  try {
    if (livekit) await startMedia();
    await start();
    const executablePath = process.env.CHROME_PATH || [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].find(p => existsSync(p));
    browser = await chromium.launch({ executablePath, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
    return { browser, api, seed, account, start, stop, close, open, base, errors };
  } catch (err) { await close(); throw err; }
}
