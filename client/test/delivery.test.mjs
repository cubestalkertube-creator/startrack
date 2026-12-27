import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';

const chat = '#send textarea';
async function send(page, text) {
  await page.fill(chat, text);
  await page.press(chat, 'Enter');
}
const message = (p, text) => p.locator('#msgs .msg p').filter({ hasText: text });
const connected = p => p.locator('#link-banner[data-state=connected]').waitFor({ state: 'attached', timeout: 15000 });

test('offline queue survives navigation, HTTP and WS race safely, restarting API restores history', {timeout: 70000}, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend, group, channel } = await fx.seed();
  const p = await fx.open(me);
  await connected(p);
  const dm = '#flist .dm[data-act=open][data-id="' + friend.user.id + '"]';
  await p.click(dm);
  await message(p, 'Договорились!').waitFor();

  await p.context().setOffline(true);
  await p.locator('#link-banner[data-state=offline]').waitFor();
  await send(p, 'Сообщение без сети');
  await p.locator('.pending-msg.waiting').waitFor({ state: 'attached' });
  await p.fill(chat, 'Следующий черновик');
  await p.click('#flist .dm[data-act=gopen]');
  assert.equal(await p.locator('.pending-msg').count(), 0);
  await fx.api(friend, 'dm/messages', { peer: me.user.id, text: 'Отправлено пока ты офлайн' });
  await p.context().setOffline(false);
  await connected(p);
  await p.click(dm);
  await message(p, 'Сообщение без сети').waitFor();
  await message(p, 'Отправлено пока ты офлайн').waitFor();
  assert.equal(await p.inputValue(chat), 'Следующий черновик');
  assert.equal(await p.locator('.pending-msg').count(), 0);
  assert.equal(await message(p, 'Сообщение без сети').count(), 1);

  // Commit the first POST, lose its response and retry with the same clientId.
  let attempts = 0;
  await p.route('**/api/dm/messages', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    if (++attempts === 1) { await route.fetch(); return route.abort('failed'); }
    await route.continue();
  });
  await send(p, 'Проверка повтора');
  await message(p, 'Проверка повтора').waitFor();
  await p.waitForResponse(r => r.url().endsWith('/api/dm/messages') && r.request().method() === 'POST' && r.status() === 200);
  assert.equal(attempts, 2);
  const history = await fx.api(me, 'dm/messages?peer=' + friend.user.id);
  assert.equal(history.filter(m => m.text === 'Проверка повтора').length, 1);
  assert.equal(await message(p, 'Проверка повтора').count(), 1);
  await p.unroute('**/api/dm/messages');

  await p.route('**/api/dm/messages', route => route.fulfill({ status: 403, json: { error: 'Отправка запрещена' } }), { times: 1 });
  await send(p, 'Неудачная отправка');
  await p.fill(chat, 'Новый текст');
  await p.locator('.pending-msg.failed').waitFor();
  await p.click('[data-act=retry-send]');
  await message(p, 'Неудачная отправка').waitFor();
  assert.equal(await p.inputValue(chat), 'Новый текст');

  // A delayed history snapshot must not drop a live message received in the meantime.
  let release;
  const block = new Promise(resolve => { release = resolve; });
  let ready;
  const fetched = new Promise(resolve => { ready = resolve; });
  await p.route('**/api/group/messages?*', async route => {
    const response = await route.fetch();
    ready();
    await block;
    await route.fulfill({ response });
  }, { times: 1 });
  await p.click('#flist .dm[data-act=gopen]');
  await fetched;
  await fx.api(friend, 'group/messages', { group: group.id, text: 'Пришло посреди загрузки' });
  await message(p, 'Пришло посреди загрузки').waitFor();
  release();
  await message(p, 'Кто сегодня в игре?').waitFor();
  assert.equal(await message(p, 'Пришло посреди загрузки').count(), 1);

  await p.click('[data-srv-open]');
  await message(p, 'Добро пожаловать в команду!').waitFor();
  await send(p, 'Живой канал');
  await message(p, 'Живой канал').waitFor();
  await fx.api(me, 'channels/' + channel.id + '/messages', { text: 'С другого устройства' });
  await message(p, 'С другого устройства').waitFor();
  assert.equal(await message(p, 'Живой канал').count(), 1);
  await p.click('.rb.home');
  await p.click(dm);
  await message(p, 'Неудачная отправка').waitFor();
  await p.fill(chat, 'Останется при обрыве');
  await fx.stop();
  await p.locator('#link-banner[data-state=retrying]').waitFor();
  let reloads = 0;
  p.on('request', req => { if (req.url().includes('/api/dm/messages?')) reloads++; });
  await fx.start();
  await connected(p);
  await fx.api(friend, 'dm/messages', { peer: me.user.id, text: 'После перезапуска' });
  await message(p, 'После перезапуска').waitFor();
  assert.equal(reloads, 1);
  assert.equal(await p.inputValue(chat), 'Останется при обрыве');
  assert.deepEqual(fx.errors, []);
});

test('failed session check keeps credentials until an actual authentication failure', async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const me = await fx.account('orbit', 'Орбита');
  const p = await fx.open(me);
  await connected(p);
  await p.route('**/api/me', route => route.fulfill({ status: 503 }), { times: 1 });
  await p.reload();
  await p.locator('#retry-login').waitFor();
  await p.click('#retry-login');
  await connected(p);
  await p.route('**/api/me', route => route.fulfill({ status: 401 }), { times: 1 });
  await p.reload();
  await p.locator('.auth').waitFor();
  assert.equal(await p.evaluate(() => localStorage.getItem('token')), '');
  assert.deepEqual(fx.errors, []);
});

test('delayed history preserves live edits and deletes, covered messages wait for a read receipt', { timeout: 55000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const sendDM = text => fx.api(friend, 'dm/messages', { text, peer: me.user.id });
  const edit = await sendDM('Старый вариант');
  const del = await sendDM('Будет удалено');
  const p = await fx.open(me);
  await connected(p);
  const dm = '#flist [data-act=open][data-id="' + friend.user.id + '"]';
  let ready, release;
  const started = new Promise(r => { ready = r; });
  const hold = new Promise(r => { release = r; });
  await p.route('**/api/dm/messages?*', async route => {
    const response = await route.fetch();
    ready();
    await hold;
    await route.fulfill({ response });
  }, { times: 1 });
  await p.click(dm);
  await started;
  await fx.api(friend, 'messages/edit', { id: edit.id, text: 'Новый вариант' });
  await fx.api(friend, 'messages/delete', { id: del.id });
  await sendDM('Пришло по сокету');
  await message(p, 'Пришло по сокету').waitFor();
  release();
  await message(p, 'Новый вариант').waitFor();
  assert.equal(await message(p, 'Старый вариант').count(), 0);
  assert.equal(await message(p, 'Будет удалено').count(), 0);
  assert.equal(await message(p, 'Пришло по сокету').count(), 1);
  const lastRead = async () => {
    const rows = await fx.api(friend, 'messages/reads?peer=' + me.user.id);
    return rows.find(r => r.uid === me.user.id)?.last || 0;
  };
  await p.locator(dm + ' .pill').waitFor({ state: 'hidden' });
  await p.click('[data-act=settings]');
  await p.locator('.settings').waitFor();
  const hidden = await sendDM('За настройками');
  await message(p, 'За настройками').waitFor({ state: 'attached' });
  await p.locator(dm + ' .pill').waitFor({ state: 'attached' });
  await p.waitForTimeout(520); // Longer than the read debounce.
  assert.ok((await lastRead()) < hidden.id);
  await p.keyboard.press('Escape');
  await p.locator('.settings').waitFor({ state: 'detached' });
  await p.locator(dm + ' .pill').waitFor({ state: 'detached' });
  assert.equal(await lastRead(), hidden.id);
  assert.deepEqual(fx.errors, []);
});

test('reload after an interrupted acknowledgement preserves text and drafts, logout clears them', { timeout: 45000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const p = await fx.open(me);
  const dm = '#flist .dm[data-act=open][data-id="' + friend.user.id + '"]';
  const text = 'Не потерять при перезагрузке';
  const draft = 'Незаконченная мысль';
  let suppress = true;
  await p.routeWebSocket('**/ws?*', client => {
    const upstream = client.connectToServer();
    upstream.onMessage(packet => {
      if (suppress && JSON.parse(packet.toString()).type === 'message') return;
      client.send(packet);
    });
  });
  await p.reload();
  await connected(p);
  await p.click(dm);
  await message(p, 'Договорились!').waitFor();
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  let committed;
  const posted = new Promise(resolve => { committed = resolve; });
  const sends = [];
  await p.route('**/api/dm/messages', async route => {
    sends.push(route.request().postDataJSON().clientId);
    if (sends.length > 1) return route.continue();
    await route.fetch();
    committed();
    await hold;
    await route.abort('failed').catch(() => {});
  });
  await send(p, text);
  await posted;
  await p.waitForSelector('.pending-msg.sending');
  await p.fill(chat, draft);
  suppress = false;
  await p.reload();
  release();
  await connected(p);
  await p.click(dm);
  await message(p, text).waitFor();
  assert.equal(await p.inputValue(chat), draft);
  assert.equal(await message(p, text).count(), 1);
  assert.equal(new Set(sends).size, 1);
  assert.equal((await fx.api(me, 'dm/messages?peer=' + friend.user.id)).filter(m => m.text === text).length, 1);
  await p.unroute('**/api/dm/messages');
  await p.route('**/api/dm/messages', route => route.fulfill({ status: 403, json: { error: 'Отправка запрещена' } }));
  await send(p, 'Нужен ручной повтор');
  await p.waitForSelector('.pending-msg.failed');
  await p.fill(chat, draft);
  await p.reload();
  await connected(p);
  await p.click(dm);
  await p.waitForSelector('.pending-msg.failed');
  assert.equal(await p.inputValue(chat), draft);
  await p.click('[data-act=settings]');
  await p.click('[data-set=logout]:visible');
  await p.getByRole('button', { name: 'Выйти', exact: true }).last().click();
  await p.waitForSelector('.auth');
  const saved = await p.evaluate(() => JSON.stringify(sessionStorage));
  assert.ok(!saved.includes(draft) && !saved.includes('Нужен ручной повтор'));
  assert.deepEqual(fx.errors, []);
});

test('HTTP chat continues while WebSocket is blocked and stops polling on recovery', { timeout: 42000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const p = await fx.open(me, 390, 844);
  let blocked = true;
  let polls = 0;
  await p.routeWebSocket('**/ws?*', ws => blocked ? ws.close({ code: 1011 }) : ws.connectToServer());
  p.on('request', req => { if (req.url().includes('/api/conversations?sync=1')) polls++; });
  await p.reload();
  await p.tap('#flist .dm[data-act=open][data-id="' + friend.user.id + '"]');
  await p.locator('#link-banner[data-fallback=true]').waitFor({ timeout: 9000 });
  await p.fill(chat, 'Отправлено без WebSocket');
  await p.tap('#send-btn');
  await message(p, 'Отправлено без WebSocket').waitFor();
  await fx.api(friend, 'dm/messages', { text: 'Ответ при ограниченном доступе', peer: me.user.id });
  await message(p, 'Ответ при ограниченном доступе').waitFor({ timeout: 11500 });
  assert.ok(polls >= 2);
  let tokens = 0;
  await p.route('**/api/call/token', route => { tokens++; return route.fulfill({ status: 403, json: { error: 'Unexpected dial' } }); });
  await p.tap('#topbar [data-act=call]');
  await p.locator('#toast.show').filter({ hasText: 'восстановить соединение' }).waitFor();
  await p.tap('.tb-back');
  await p.tap('#flist [data-act=gopen]');
  await p.tap('#topbar [data-act=gcall]');
  assert.equal(await p.locator('#call').isVisible(), false);
  assert.equal(tokens, 0, 'a call cannot ring peers without signaling');
  await p.tap('.tb-back');
  await p.tap('#flist .dm[data-act=open][data-id="' + friend.user.id + '"]');
  blocked = false;
  await p.tap('#link-banner [data-retry]');
  await connected(p);
  const before = polls;
  await fx.api(friend, 'dm/messages', { text: 'Снова мгновенно', peer: me.user.id });
  await message(p, 'Снова мгновенно').waitFor();
  await new Promise(resolve => setTimeout(resolve, 6100));
  assert.equal(polls, before, 'a second polling loop must not survive a recovered socket');
  assert.equal(await message(p, 'Ответ при ограниченном доступе').count(), 1);
  assert.deepEqual(fx.errors, []);
});

test('reopening a long chat pages cached rows offline and preserves existing message elements', { timeout: 35000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  for (let i = 1; i <= 120; i++) {
    await fx.api(friend, 'dm/messages', { peer: me.user.id, text: 'Сообщение №' + i });
  }
  const p = await fx.open(me, 390, 844);
  const dm = '#flist .dm[data-act=open][data-id="' + friend.user.id + '"]';
  await p.tap(dm);
  const rows = p.locator('#msgs .msg[data-mid]');
  await message(p, 'Сообщение №120').waitFor();
  assert.equal(await rows.count(), 50);
  const saved = await rows.last().elementHandle();
  await p.locator('#msgs').evaluate(box => { box.scrollTop = 0; });
  await p.waitForFunction(() => document.querySelectorAll('#msgs .msg[data-mid]').length >= 110);
  await p.locator('#msgs').evaluate(box => { box.scrollTop = 0; });
  await p.waitForSelector('#msgs .intro');
  assert.equal(await rows.count(), 125);
  assert.ok(await saved.evaluate(el => el.isConnected));
  assert.equal(await p.locator('#msgs .rx-quick').count(), 0, 'touch menus should not render hidden desktop shortcuts');
  await p.tap('.tb-back');
  await p.context().setOffline(true);
  await p.tap(dm);
  await message(p, 'Сообщение №120').waitFor();
  assert.equal(await rows.count(), 100);
  await p.locator('#msgs').evaluate(box => { box.scrollTop = 0; });
  await p.waitForSelector('#msgs .intro');
  assert.equal(await rows.count(), 125);
  await p.fill(chat, 'Ожидает сети');
  await p.tap('#send-btn');
  await p.waitForSelector('.pending-msg.waiting');
  await p.context().setOffline(false);
  await connected(p);
  await message(p, 'Ожидает сети').waitFor();
  assert.equal(await rows.count(), 126);
  assert.deepEqual(fx.errors, []);
});

test('a silent socket is detected by the connection check and missed messages are recovered', { timeout: 36000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const pc = await fx.open(me);
  let connections = 0, ignored = 0, silent = false;
  await pc.routeWebSocket('**/ws?*', socket => {
    const server = socket.connectToServer();
    const original = ++connections === 1;
    server.onMessage(data => {
      if (original && silent) { ignored++; return; }
      socket.send(data);
    });
  });
  await pc.reload();
  await connected(pc);
  await pc.click('#flist .dm[data-act=open][data-id="' + friend.user.id + '"]');
  await message(pc, 'Договорились!').waitFor();
  await pc.fill(chat, 'Продолжу после связи');
  await pc.click('[data-act=settings]');
  await pc.locator('#network-status').filter({ hasText: /мс/ }).waitFor();
  silent = true;
  await pc.click('#network-check');
  await pc.locator('#network-status').filter({ hasText: /Проверяем/ }).waitFor();
  const text = 'Восстановить после проверки';
  await fx.api(friend, 'dm/messages', { peer: me.user.id, text });
  await pc.waitForFunction(() => document.querySelector('#link-banner')?.dataset.state === 'retrying', null, { timeout: 11000 });
  assert.ok(ignored >= 2);
  await connected(pc);
  assert.equal(connections, 2);
  await pc.click('.set-close');
  await message(pc, text).waitFor();
  assert.equal(await message(pc, text).count(), 1);
  assert.equal(await pc.inputValue(chat), 'Продолжу после связи');
  assert.deepEqual(fx.errors, []);
});

test('a slow desktop update service never delays sign-in or interrupts an active session', async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const me = await fx.account('spaceman', 'Илья');
  const page = await fx.browser.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror', err => fx.errors.push(err));
  await page.addInitScript(({token, base}) => {
    if (window !== top || location.origin !== base) return;
    localStorage.setItem('server', base);
    localStorage.setItem('tokenServer', base);
    localStorage.setItem('token', token);
    localStorage.setItem('mascot', '0');
    const original = window.fetch;
    window.fetch = (...args) => {
      if (String(args[0]) === base + '/api/me') window.authorizing = performance.now();
      return original(...args);
    };
    window.__TAURI_INTERNALS__ = {
      invoke: async command => {
        switch (command) {
          case 'update_check':
            window.checkingUpdate = performance.now();
            if (sessionStorage.getItem('nextBoot')) return ['9.0.0', 'Test'];
            return new Promise(resolve => { window.releaseUpdate = resolve; });
          case 'update_install':
            window.installingUpdate = true;
            throw new Error('Тестовая ошибка установки');
          case 'update_progress': return [0, 0];
          case 'running_procs': return [];
          default: throw new Error('Unavailable');
        }
      },
    };
  }, {token: me.token, base: fx.base});
  await page.goto(fx.base + '/app', {waitUntil: 'domcontentloaded'});
  await connected(page);
  const gap = await page.evaluate(() => Math.abs(window.authorizing - window.checkingUpdate));
  assert.ok(gap < 900, 'Sign-in waited for the updater for ' + Math.round(gap) + ' ms');
  await page.evaluate(() => window.releaseUpdate(['9.0.0', 'Test']));
  await page.waitForSelector('#rail [data-act=update]');
  assert.equal(await page.evaluate(() => !!window.installingUpdate), false);
  await page.evaluate(() => sessionStorage.setItem('nextBoot', '1'));
  await page.reload();
  await page.click('#updSkip');
  await connected(page);
  assert.equal(await page.evaluate(() => !!window.installingUpdate), true);
  assert.deepEqual(fx.errors, []);
});
