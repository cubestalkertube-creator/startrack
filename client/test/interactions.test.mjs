import test from 'node:test';
import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';

async function groupChat(page) {
  await page.locator('#flist [data-act=gopen]').first().click();
  await page.locator('.msg.head').first().waitFor();
}

async function messageMenu(page, text, action, touch = true) {
  const message = page.locator('.msg[data-mid]').filter({ hasText: text }).first();
  if (touch) await message.locator('[data-msg-action=menu]').tap();
  else {
    await message.hover();
    await message.locator('[data-msg-action=menu]').click();
  }
  await page.locator('.message-menu ' + action).click();
}

test('group polls and thread replies arrive live on both clients and survive reopening', { timeout: 75000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend } = await fx.seed();
  const phone = await fx.open(me, 320, 568);
  const pc = await fx.open(friend);
  await Promise.all([groupChat(phone), groupChat(pc)]);

  // Moving to a different field immediately must not be undone by a delayed autofocus.
  await phone.evaluate(() => {
    document.getElementById('poll-btn').click();
    document.querySelector('[data-tp-opt-idx="0"]').focus();
  });
  await phone.waitForTimeout(60);
  assert.equal(await phone.evaluate(() => document.activeElement.dataset.tpOptIdx), '0');
  await phone.tap('.tp-modal-head [data-tp-poll-cancel]');
  const question = 'Когда встречаемся?';
  await phone.tap('#composer-more');
  await phone.tap('#poll-btn');
  await phone.fill('.tp-poll-modal [name=question]', question);
  await phone.fill('[data-tp-opt-idx="0"]', 'Сегодня');
  await phone.fill('[data-tp-opt-idx="1"]', 'Завтра');
  await phone.selectOption('.tp-poll-modal [name=duration]', '0');
  await phone.tap('[data-tp-poll-submit]');
  for (const page of [phone, pc]) {
    await page.locator('.tp-poll-q').filter({ hasText: question }).waitFor();
    assert.equal(await page.locator('#msgs .tp-poll-card').count(), 1);
    assert.equal(await page.locator('#msgs').getByText(question, { exact: true }).count(), 1);
    assert.match(await page.locator('.tp-poll-meta').innerText(), /Без срока/);
  }
  await pc.locator('[data-tp-poll-vote]').first().click();
  await phone.locator('.tp-poll-meta').filter({ hasText: '1 голос' }).waitFor();
  await phone.locator('[data-tp-poll-vote]').last().tap();
  await pc.locator('.tp-poll-meta').filter({ hasText: '2 голоса' }).waitFor();
  assert.equal(await pc.locator('[data-tp-poll-vote]').first().getAttribute('aria-pressed'), 'true');
  assert.equal(await pc.locator('[data-tp-poll-vote]').last().getAttribute('aria-pressed'), 'false');
  assert.equal(await pc.locator('[data-tp-poll-close]').count(), 0);
  await phone.tap('[data-tp-poll-close]');
  await pc.locator('.tp-poll-ended').waitFor();
  assert.equal(await pc.locator('[data-tp-poll-vote]:enabled').count(), 0);

  const parent = 'Кто сегодня в игре?';
  await messageMenu(phone, parent, '[data-mx=thread]');
  await phone.fill('#tp-new-title', 'Состав группы');
  await phone.fill('.tp-composer textarea', 'Я с вами!');
  await phone.tap('.tp-send-btn');
  await phone.locator('.tp-tmsg-text').filter({ hasText: 'Я с вами!' }).waitFor();
  await pc.locator('.tp-thread-badge-count').filter({ hasText: '1 ответ' }).waitFor();
  await pc.click('.tp-thread-badge');
  await pc.locator('.tp-tmsg-text').filter({ hasText: 'Я с вами!' }).waitFor();
  await pc.fill('.tp-composer textarea', 'Отлично!');
  await pc.press('.tp-composer textarea', 'Enter');
  await phone.locator('.tp-tmsg-text').filter({ hasText: 'Отлично!' }).waitFor();
  const draft = 'Собираюсь через десять минут';
  await pc.fill('.tp-composer textarea', draft);
  await phone.tap('.tp-drawer-head [data-tp-archive]');
  await pc.waitForSelector('.tp-archived-banner');
  await phone.tap('.tp-archived-banner [data-tp-archive]');
  await pc.waitForSelector('.tp-composer textarea');
  assert.equal(await pc.inputValue('.tp-composer textarea'), draft);
  for (const page of [phone, pc]) {
    await page.locator('[data-tp-close-drawer]').click();
    await page.getByText('2 ответа', { exact: true }).waitFor();
  }
  await phone.route('**/api/group/messages?*', async route => {
    const response = await route.fetch();
    await new Promise(resolve => setTimeout(resolve, 1400)); // let the cached row be used first
    await route.fulfill({ response });
  }, { times: 1 });
  await phone.reload({ waitUntil: 'domcontentloaded' });
  await groupChat(phone);
  await phone.locator('.tp-poll-ended').waitFor();
  await messageMenu(phone, parent, '[data-mx=thread]');
  await phone.getByText('Состав группы', { exact: true }).waitFor();
  assert.equal(await phone.locator('.tp-tmsg-text').count(), 2);
  assert.deepEqual(fx.errors, []);
});

test('mentions, bookmarks and paged search jump into an unopened chat beyond the first history page', { timeout: 75000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend, group } = await fx.seed();
  const send = text => fx.api(friend, 'dm/messages', { peer: me.user.id, text });
  const early = await send('Зайдёшь, @Andrey?');
  await send('Похожий ник @andrey2');
  for (let i = 1; i <= 56; i++) await send('Расписание матчей ' + i);
  const page = await fx.open(me);
  await groupChat(page);

  await page.click('#chat-menu [data-act=inbox]');
  await page.locator('.ux-inbox-card-text').filter({ hasText: 'Зайдёшь' }).waitFor();
  assert.equal(await page.locator('.ux-inbox-card').count(), 1);
  await page.click('[data-jump-msg="' + early.id + '"]');
  await page.locator('#msgs .msg-flash').filter({ hasText: 'Зайдёшь' }).waitFor();
  await messageMenu(page, 'Зайдёшь', '[data-mx=bookmark]', false);
  await page.getByText('Сохранено в закладки', { exact: true }).waitFor();
  assert.deepEqual((await fx.api(me, 'bookmarks?ids=1')).ids, [early.id]);

  // Simulate the physical Ctrl+F key with a Cyrillic keyboard layout.
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'а', ctrlKey: true })));
  await page.waitForFunction(() => document.activeElement?.classList.contains('srch-input'));
  await page.fill('.srch-input', 'Расписание');
  await page.press('.srch-input', 'Enter');
  await page.locator('.srch-more').waitFor();
  assert.equal(await page.locator('.srch-card').count(), 25);
  await page.click('.srch-more');
  await page.locator('.srch-card').nth(49).waitFor();
  await page.click('.srch-more');
  await page.locator('.srch-card').nth(55).waitFor();
  assert.equal(await page.locator('.srch-more').count(), 0);
  await page.locator('.srch-jump').last().click();
  await page.locator('#msgs .msg-flash').filter({ hasText: 'Расписание матчей 1' }).waitFor();
  await page.keyboard.press('Control+k');
  await page.fill('.qs-input', group.name);
  await page.press('.qs-input', 'Enter');
  await page.locator('#msgs').getByText('Кто сегодня в игре?', { exact: true }).waitFor();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await groupChat(page);
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  await page.route('**/api/mentions', async route => { await hold; await route.continue(); });
  const late = page.waitForResponse(r => r.url().endsWith('/api/mentions'));
  await page.click('#chat-menu [data-act=inbox]');
  await page.click('.ux-inbox-tab[data-tab=bookmarks]');
  await page.locator('[data-bm-id]').waitFor();
  release();
  await late;
  assert.match(await page.locator('[data-bm-id]').innerText(), /Луна/);
  assert.match(await page.locator('[data-bm-id]').innerText(), /Зайдёшь/);
  await page.click('[data-bm-id] [data-jump-msg]');
  await page.locator('#msgs .msg-flash').filter({ hasText: 'Зайдёшь' }).waitFor();
  await messageMenu(page, 'Зайдёшь', '[data-mx=bookmark]', false);
  await page.getByText('Удалено из закладок', { exact: true }).waitFor();
  assert.deepEqual((await fx.api(me, 'bookmarks?ids=1')).ids, []);
  assert.deepEqual(fx.errors, []);
});

test('replies, reactions, pins, multiline editing and attachment forwards work across clients', { timeout: 46000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend, group } = await fx.seed();
  const phone = await fx.open(me, 320, 568);
  const pc = await fx.open(friend);
  await phone.tap('#flist .dm[data-act=open][data-id="' + friend.user.id + '"]');
  await pc.click('#flist .dm[data-act=open][data-id="' + me.user.id + '"]');
  const original = 'Как насчёт пары каток';
  const reply = 'Да, в восемь';
  await messageMenu(phone, original, '[data-m=reply]');
  await phone.waitForSelector('#reply-bar');
  await phone.fill('#send textarea', reply);
  await phone.tap('#send-btn');
  const row = pc.locator('#msgs .msg[data-mid]').filter({ hasText: reply });
  await row.waitFor();
  assert.match(await row.locator('.msg-quote').innerText(), /пары каток/);
  const id = await row.getAttribute('data-mid');
  const target = '#msgs [data-mid="' + id + '"]';
  await row.hover();
  await row.locator('.rx-qbtn').first().click();
  await phone.tap(target + ' .rx-pill');
  await row.locator('.rx-count').filter({ hasText: '2' }).waitFor();
  assert.equal(await phone.getAttribute(target + ' .rx-pill', 'aria-pressed'), 'true');
  await messageMenu(phone, reply, '[data-m=pin]');
  await pc.waitForSelector('#pinbar');
  await messageMenu(phone, reply, '[data-mx=edit]');
  await phone.fill('.mep-editor textarea', 'Встречаемся пораньше');
  await phone.press('.mep-editor textarea', 'Enter');
  assert.equal(await phone.inputValue('.mep-editor textarea', { timeout: 1700 }), 'Встречаемся пораньше\n');
  await phone.fill('.mep-editor textarea', 'Встречаемся пораньше\n```\n19:30\n```');
  await phone.tap('[data-ed=save]');
  for (const p of [pc, phone]) {
    await p.waitForSelector(target + ' .md-codeblock');
    assert.equal(await p.locator(target + ' .md-codeblock').count(), 1);
    assert.equal(await p.locator(target + ' .mep-edited').count(), 1);
    assert.equal(await p.locator(target + ' .rx-count').innerText(), '2');
    await p.locator('#pinbar').filter({ hasText: 'Встречаемся пораньше' }).waitFor();
  }
  const file = { name: 'бронь.txt', mimeType: 'text/plain', buffer: Buffer.from('по пятницам') };
  await phone.setInputFiles('#attfile', file);
  await phone.tap('#send-btn');
  await pc.waitForSelector('#msgs .att-n a');
  await messageMenu(phone, file.name, '[data-mx=forward]');
  const forward = '[data-fwd-type=group][data-fwd-id="' + group.id + '"]';
  await phone.tap(forward);
  await phone.waitForSelector(forward + '.sent');
  await phone.tap('[data-fwd-close]');
  await groupChat(pc);
  await pc.waitForSelector('#msgs .message-forwarded');
  assert.equal(await pc.locator('#msgs .att-n a').first().innerText(), file.name);
  assert.equal(await pc.locator('#msgs .message-forwarded').count(), 1);
  assert.deepEqual(fx.errors, []);
});
