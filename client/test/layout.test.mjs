import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';

const chat = '#send textarea';
const sizes = [[320, 568], [390, 844], [844, 390], [768, 1024], [820, 650], [1024, 768], [1366, 800]];
const sections = ['account', 'profile', 'messages', 'appearance', 'security', 'voice', 'sounds', 'assistant'];

async function settings(page, tab) {
  if (await page.isVisible('#settings-section')) await page.selectOption('#settings-section', tab);
  else await page.click('.sn[data-set=' + tab + ']');
}

async function fits(page, stage, required = []) {
  const problems = await page.evaluate(async required => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const problems = [];
    const containers = 'html,body,#root,.app,.auth,.side,.main,#flist,#chat,#friend-rows,#topbar,#msgs,#send,.composer,.settings,.set-body,.set-content,.set-nav,.dlg,.message-menu,.mep-fwd-modal,.mep-fwd-list';
    for (const el of document.querySelectorAll(containers)) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 2) {
        problems.push([el.id || el.className || el.nodeName, el.scrollWidth, el.clientWidth]);
      }
    }
    for (const selector of required) {
      const el = document.querySelector(selector);
      const rect = el?.getBoundingClientRect();
      if (!rect?.width || !rect.height || rect.x < -1 || rect.y < -1 || rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1) {
        problems.push([selector, rect?.toJSON()]);
      }
    }
    return problems;
  }, required);
  const { width, height } = page.viewportSize();
  assert.deepEqual(problems, [], width + 'x' + height + ' ' + stage + ': ' + JSON.stringify(problems));
}

test('phone, landscape, tablet and desktop fit long names, code, composer and all settings sections', { timeout: 105000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const profile = { display: 'Ш'.repeat(32), custom: 'С'.repeat(128), bio: 'И'.repeat(190), pronouns: 'Т'.repeat(40) };
  for (const u of [me, friend]) await fx.api(u, 'me/profile', profile);
  const token = 'W'.repeat(230);
  await fx.api(friend, 'dm/messages', { peer: me.user.id, text: token + '\n\n```js\n' + token + '\n```' });
  for (const [width, height] of sizes) {
    const narrow = width <= 760 || (width <= 1000 && height <= 520);
    const p = await fx.open(me, width, height, narrow);
    const dm = '#flist .dm[data-act=open][data-id="' + friend.user.id + '"]';
    await p.waitForSelector(dm);
    await fits(p, 'inbox', ['#find', '[data-act=settings]']);
    await p.click('#navfr');
    await p.waitForSelector('#friend-rows .frow');
    await fits(p, 'friends', ['#topbar']);
    if (narrow) await p.click('.tb-back');
    await p.click(dm);
    await p.waitForSelector('#msgs pre');
    await p.fill(chat, ('Длинная строка ' + token + '\n').repeat(11));
    await fits(p, 'chat', ['#topbar', '#composer-more', chat, '#send-btn']);
    await p.fill(chat, '');
    if (narrow) await p.click('.tb-back');
    await p.click('[data-act=settings]');
    for (const section of sections) {
      await settings(p, section);
      await fits(p, section, ['.set-close']);
    }
    await p.click('.set-close');
    await p.close();
  }
  assert.deepEqual(fx.errors, []);
});

test('mobile registration validates each step, keeps server selection and accepts a valid account', {timeout: 24000}, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const p = await fx.open(null, 320, 568);
  await p.tap('.auth .submit');
  await p.getByText('Введите ник и пароль.').waitFor();
  await p.tap('[data-mode=register]');
  await p.fill('[name=username]', 'testorbit');
  await p.fill('[name=password]', 'browser-test');
  await p.tap('[data-reveal=auth-password]');
  assert.equal(await p.getAttribute('[name=password]', 'type'), 'text');
  await p.tap('[data-reveal=auth-password]');
  assert.equal(await p.getAttribute('[name=password]', 'type'), 'password');
  await p.fill('[name=password2]', 'browser-test-wrong');
  await p.tap('.auth .submit');
  await p.getByText('Пароли не совпадают.').waitFor();
  await p.fill('[name=password2]', 'browser-test');
  await p.tap('.auth .submit');
  await p.locator('.auth .err').filter({ hasText: 'согласиться' }).waitFor();
  await p.tap('.auth summary');
  await p.tap('#chk');
  await p.waitForSelector('.auth .srv.ok');
  assert.equal(await p.inputValue('[name=server]'), fx.base);
  await fits(p, 'registration');
  await p.check('#authTosAgreed');
  await p.tap('.auth .submit');
  await p.waitForSelector('.app');
  await p.reload();
  await p.waitForSelector('#userbar .ub-me');
  assert.match(await p.innerText('#userbar'), /testorbit/);
  assert.deepEqual(fx.errors, []);
});

test('settings protect unsaved profiles, persist chat preferences and unblock the right user', {timeout: 40000}, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const other = await fx.account('oldfriend', 'Старый друг');
  await fx.api(me, 'users/block', { user: other.user.id });
  const p = await fx.open(me, 390, 844);
  const dm = '#flist .dm[data-act=open][data-id="' + friend.user.id + '"]';
  await p.tap(dm);
  await p.fill(chat, 'Строка');
  await p.press(chat, 'Enter');
  assert.equal(await p.inputValue(chat), 'Строка\n');
  await p.press(chat, 'Control+Enter');
  await p.locator('#msgs .msg p').filter({ hasText: 'Строка' }).waitFor();
  await p.tap('.tb-back');
  await p.tap('[data-act=settings]');
  await settings(p, 'profile');
  await p.fill('#pf-display', 'Штурман');
  await settings(p, 'messages');
  assert.equal(await p.inputValue('#settings-section'), 'profile');
  assert.equal(await p.inputValue('#pf-display'), 'Штурман');
  await p.tap('#pf-save');
  await p.locator('.savebar').waitFor({ state: 'hidden' });
  assert.equal((await fx.api(me, 'me')).display, 'Штурман');
  await settings(p, 'messages');
  for (const pref of ['enterSends', 'chatPreviews', 'notifyPreview']) await p.tap('[data-pref=' + pref + ']');
  await p.tap('[data-density=compact]');
  await p.press('.ux-range', 'End');
  assert.equal(await p.innerText('[data-font-val]'), '20px');
  await settings(p, 'appearance');
  await p.tap('[data-tid=mint_apple]');
  await p.tap('#less-motion');
  await settings(p, 'security');
  await p.tap('[data-unblock="' + other.user.id + '"]');
  await p.getByText('Заблокированных пользователей нет.').waitFor();
  await p.tap('.set-close');
  await p.reload();
  await p.waitForSelector(dm);
  await p.waitForSelector('html[data-reduced-motion][data-theme-mode=light] body.density-compact');
  assert.ok(!(await p.innerText(dm)).includes('Строка'));
  await p.tap(dm);
  await p.waitForSelector('#msgs .msg p');
  assert.equal(await p.locator('#msgs .msg p').first().evaluate(el => getComputedStyle(el).fontSize), '20px');
  await p.fill(chat, 'Отправляется по Enter');
  await p.press(chat, 'Enter');
  await p.locator('#msgs .msg p').filter({ hasText: 'Отправляется по Enter' }).waitFor();
  await fits(p, 'light and large type', ['#topbar', chat]);
  await p.tap('.tb-back');
  await p.tap('[data-act=settings]');
  await settings(p, 'messages');
  assert.equal(await p.isChecked('[data-pref=notifyPreview]'), false);
  await p.tap('[data-pref=notify]');
  assert.equal(await p.isDisabled('[data-pref=notifyPreview]'), true);
  assert.deepEqual(fx.errors, []);
});

test('assistant, app preview and shared playback controls stay reachable on small touch screens', { timeout: 50000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const p = await fx.open(me, 320, 568);
  const dm = '#flist [data-act=open][data-id="' + friend.user.id + '"]';
  const draft = 'Вопрос про настройки';
  let requests = 0;
  await p.route('**/api/verity', route => {
    if (route.request().method() === 'GET') return route.continue();
    requests++;
    return route.fulfill({ status: 400, json: { error: 'Нет модели в тесте' } });
  });
  const assistant = () => p.tap('#assistant-nav [data-act=verity]');
  await assistant();
  await p.waitForSelector('#vchat textarea');
  await fits(p, 'assistant header', ['[data-act=vside]', '#vchat textarea', '.v-go']);
  await p.fill('#vchat textarea', draft);
  await p.press('#vchat textarea', 'Enter');
  assert.equal(await p.inputValue('#vchat textarea'), draft + '\n');
  await p.setInputFiles('#vfile', { name: 'план.txt', mimeType: 'text/plain', buffer: Buffer.from('test') });
  await p.waitForSelector('.v-chip-att');
  await p.tap('[data-act=vside]');
  await p.waitForSelector('.v-pf');
  await p.tap('.tb-back');
  assert.equal(await p.isVisible('#vchat textarea'), true);
  await p.tap('.tb-back');
  await p.tap(dm);
  await p.waitForSelector('#send textarea');
  assert.equal(await p.inputValue('#send textarea'), '');
  await p.tap('.tb-back');
  await assistant();
  assert.equal(await p.inputValue('#vchat textarea'), draft + '\n');
  await p.waitForSelector('.v-chip-att');
  assert.equal(requests, 0);
  await p.tap('.tb-back');
  await p.tap(dm);

  await p.tap('#composer-more');
  await p.tap('#composer-menu [data-act=apps]');
  const choose = p.waitForEvent('filechooser');
  await p.tap('[data-app-action=import]');
  await (await choose).setFiles({
    name: 'Л'.repeat(54) + '.html', mimeType: 'text/html',
    buffer: Buffer.from('<!doctype html><html><body><h1>Проверка</h1></body></html>'),
  });
  await p.waitForSelector('.app-preview iframe');
  await fits(p, 'app with long name', ['[data-app-action=library]', '[data-app-action=publish]', '.app-publish-form input']);
  await p.fill('.app-publish-form input', 'Таблица счёта');
  await p.tap('[data-app-action=publish]');
  await p.tap('[data-app-action=share-current]');
  assert.match(await p.inputValue('#send textarea'), /^\/app /);
  await p.tap('#send-btn');
  await p.waitForSelector('.chat-app-card iframe');
  assert.equal(await p.getAttribute('.chat-app-card iframe', 'sandbox'), 'allow-scripts');

  await p.tap('[data-act=chat-menu]');
  await p.tap('[data-act=party]');
  await p.waitForSelector('#partybox .yt-bar');
  const controls = ['.yt-form input', '[data-y=go]', '[data-y=queue]', '[data-y=close]', '#send textarea'];
  await fits(p, 'party', controls);
  await p.tap('[data-y=queue]');
  await p.waitForSelector('.yt-q');
  await fits(p, 'queue', controls);
  await p.setViewportSize({ width: 844, height: 390 });
  await fits(p, 'queue landscape', controls);
  await p.tap('[data-y=close]');
  await p.locator('#partybox').waitFor({ state: 'hidden' });
  await p.waitForSelector('.chat-app-card iframe');
  assert.deepEqual(fx.errors, []);
});

test('a resized phone keyboard leaves reply, attachments, long text and send reachable', { timeout: 30000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const phone = await fx.open(me, 390, 844);
  await phone.tap('#flist .dm[data-act=open][data-id="' + friend.user.id + '"]');
  await phone.locator('.msg[data-mid]').last().locator('[data-msg-action=menu]').tap();
  await phone.tap('.message-menu [data-m=reply]');
  await phone.setInputFiles('#attfile', ['notes.txt', 'raid.txt'].map(name => ({
    name, mimeType: 'text/plain', buffer: Buffer.from('notes'),
  })));
  const caption = 'Длинное сообщение с ответом\n'.repeat(11) + 'Встретимся в игре';
  await phone.fill(chat, caption);
  const controls = ['#reply-bar button', '.att-card-del', '#composer-more', chat, '#send-btn'];
  for (const [width, height] of [[320, 568], [390, 398], [320, 280], [844, 218]]) {
    await phone.setViewportSize({ width, height });
    await fits(phone, 'reduced height with keyboard', controls);
    const covered = await phone.evaluate(controls => controls.filter(selector => {
      const el = document.querySelector(selector);
      const r = el.getBoundingClientRect();
      return !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), controls);
    assert.deepEqual(covered, []);
  }
  await phone.tap('#composer-more');
  await fits(phone, 'attachment menu', ['#composer-menu', '#attach']);
  await phone.keyboard.press('Escape');
  await phone.locator('.att-card-del').first().tap();
  assert.equal(await phone.locator('.att-card').count(), 1);
  await phone.tap('#send-btn');
  await phone.waitForSelector('#msgs .att-n a');
  const row = (await fx.api(me, 'dm/messages?peer=' + friend.user.id)).at(-1);
  assert.equal(row.text, caption);
  assert.equal(row.file.name, 'raid.txt');
  assert.ok(row.reply?.id);
  assert.deepEqual(fx.errors, []);
});

test('keyboard navigation follows the sidebar, returns focus and dismisses only the top dialog', { timeout: 40000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const pc = await fx.open(me);
  await pc.click('#flist [data-act=open][data-id="' + friend.user.id + '"]');
  await pc.waitForSelector('#msgs .msg.head');
  await pc.waitForSelector('#flist > .dm:nth-child(5)');
  const first = await pc.getAttribute('#flist > .dm:first-child', 'data-id');
  assert.equal(first, String(friend.user.id));
  await pc.keyboard.press('Alt+ArrowDown');
  await pc.waitForSelector('#flist > .dm.sel[data-act=gopen]');
  await pc.keyboard.press('Alt+ArrowUp');
  await pc.waitForSelector('#flist > .dm.sel[data-act=open][data-id="' + first + '"]');
  await pc.focus(chat);
  await pc.keyboard.press('Control+,');
  await settings(pc, 'messages');
  await pc.click('#chat-shortcuts');
  await pc.waitForSelector('.ks-grid');
  await pc.keyboard.press('Escape');
  assert.equal(await pc.isVisible('.settings'), true);
  assert.equal(await pc.evaluate(() => document.activeElement.id), 'chat-shortcuts');
  await pc.keyboard.press('Escape');
  assert.equal(await pc.isVisible('.settings'), false);
  assert.equal(await pc.evaluate(() => document.activeElement.matches('#send textarea')), true);
  await pc.keyboard.press('Control+/');
  await pc.waitForSelector('.ks-modal');
  await pc.keyboard.press('Escape');
  await pc.keyboard.press('Control+k');
  await pc.waitForSelector('.qs-input');
  await pc.keyboard.press('ArrowDown');
  assert.equal(await pc.getAttribute('.qs-input', 'aria-activedescendant'), await pc.getAttribute('.qs-item.active', 'id'));
  await pc.keyboard.press('Escape');
  await pc.click('[data-srv-open]');
  await pc.press('[data-srv-hdr]', 'Enter');
  await pc.waitForSelector('.srv-dropdown');
  assert.equal(await pc.evaluate(() => document.activeElement.matches('[data-dd]')), true);
  await pc.keyboard.press('Escape');
  await pc.waitForSelector('.srv-dropdown', { state: 'hidden' });
  assert.ok(await pc.evaluate(() => document.activeElement.matches('[data-srv-hdr]')));
  const phone = await fx.open(me, 320, 568);
  await phone.tap('[data-act=quick]');
  await fits(phone, 'quick switcher', ['.qs-input', '.qs-overlay .ks-close', '.qs-list']);
  await phone.tap('.qs-overlay .ks-close');
  await phone.keyboard.press('Control+/');
  await phone.waitForSelector('.ks-grid');
  await fits(phone, 'shortcuts', ['.ks-grid', '.ks-close']);
  await phone.tap('.ks-close');
  assert.equal(await phone.locator('.qs-overlay').count(), 0);
  assert.deepEqual(fx.errors, []);
});

test('mobile Back dismisses panels before leaving a chat or settings with unsaved changes', { timeout: 40000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const phone = await fx.open(me, 390, 844);
  const dm = '#flist [data-act=open][data-id="' + friend.user.id + '"]';
  await phone.tap(dm);
  await phone.fill(chat, 'Оставить в поле ввода');
  const back = async selector => {
    await phone.goBack();
    await phone.locator(selector).first().waitFor({ state: 'hidden', timeout: 2000 });
  };
  await phone.tap('#topbar [data-act=profile]');
  await phone.waitForSelector('#profile');
  await back('#profile');
  assert.ok(await phone.isVisible(chat));
  await phone.tap('#topbar [data-act=chat-search]');
  await phone.waitForSelector('.srch-input');
  await back('.srch-input');
  await phone.tap('#composer-more');
  await phone.tap('#poll-btn');
  await phone.waitForSelector('.tp-poll-modal');
  await back('.tp-poll-modal');
  await phone.tap('#composer-more');
  await phone.tap('#composer-menu [data-act=apps]');
  await phone.waitForSelector('#app-room');
  await back('#app-room');
  assert.ok(await phone.isVisible(chat));
  assert.equal(await phone.inputValue(chat), 'Оставить в поле ввода');
  await back('.app.m-main');
  await phone.waitForSelector(dm);
  await phone.tap('[data-act=settings]');
  await settings(phone, 'profile');
  await phone.fill('#pf-display', 'Другое имя');
  await phone.goBack();
  assert.equal(await phone.inputValue('#pf-display'), 'Другое имя');
  await phone.tap('#pf-reset');
  await back('.settings');
  await phone.tap('.side [data-act=apps]');
  await phone.waitForSelector('#app-room');
  await back('#app-room');
  await phone.tap(dm);
  assert.equal(await phone.inputValue(chat), 'Оставить в поле ввода');
  await back('.app.m-main');
  assert.ok(await phone.isVisible(dm));
  assert.deepEqual(fx.errors, []);
});
