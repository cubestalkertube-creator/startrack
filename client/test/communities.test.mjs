import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createFixture } from './fixture.mjs';

const artwork = fileURLToPath(new URL('../src/assets/orbit.webp', import.meta.url));

async function inView(page, selector) {
  const bounds = await page.locator(selector).first().boundingBox();
  const { width, height } = page.viewportSize();
  assert.ok(bounds && bounds.x >= -1 && bounds.y >= -1 && bounds.x + bounds.width <= width + 1 &&
    bounds.y + bounds.height <= height + 1, selector + ' ' + JSON.stringify(bounds));
}

test('create, customize and join a community, manage channels and roles at 320 px', { timeout: 100000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const me = await fx.account('owner', 'Владелец');
  const guest = await fx.account('pilots', 'Пилот');
  const a = await fx.open(me, 320, 568);
  const b = await fx.open(guest, 390, 844);
  const menu = async name => {
    await a.tap('[data-srv-hdr]');
    await a.tap('[data-dd=' + name + ']');
    if (name !== 'settings') await inView(a, '.srv-modal-head [data-close]');
  };
  await a.tap('[data-srv-add]');
  await inView(a, '#srv-create-btn');
  await a.fill('#srv-name-in', 'Звёздный патруль');
  await a.setInputFiles('#srv-icon-file', artwork);
  await a.waitForSelector('.srv-icon-preview img');
  await a.tap('#srv-create-btn');
  await a.locator('.srv-ch-name').filter({ hasText: 'общий' }).waitFor();
  await a.waitForFunction(() => document.querySelector('[data-srv-open] img')?.naturalWidth > 0);
  await menu('newcat');
  await a.fill('#srv-cat-name', 'Рейды');
  await a.tap('#srv-cat-save');
  await a.locator('.srv-cat-name').filter({ hasText: 'Рейды' }).waitFor();
  await menu('newch');
  await a.fill('#srv-ch-name', 'тактика');
  await a.selectOption('#srv-ch-cat', { label: 'Рейды' });
  await a.tap('#srv-ch-save');
  await a.locator('.srv-ch-name').filter({ hasText: 'тактика' }).waitFor();
  assert.equal(await a.locator('.srv-ch-name').count(), 3);
  await menu('invite');
  await a.selectOption('#srv-inv-uses', '1');
  await a.tap('#srv-inv-gen');
  await a.waitForSelector('#srv-inv-latest');
  const code = await a.inputValue('#srv-inv-latest');
  await a.tap('.srv-modal-head [data-close]');
  await b.tap('[data-srv-add]');
  await b.tap('[data-tab=join]');
  await b.fill('#srv-inv-in', code);
  await b.locator('.srv-inv-preview').filter({ hasText: 'Звёздный патруль' }).waitFor();
  await b.tap('#srv-join-btn');
  await b.locator('.srv-ch-name').filter({ hasText: 'тактика' }).waitFor();

  await menu('settings');
  await inView(a, '[data-sclose]');
  await a.setInputFiles('#ov-banner-file', artwork);
  await a.waitForFunction(() => document.querySelector('.srv-banner-preview')?.style.backgroundImage.includes('data:image'));
  await a.tap('#ov-save');
  await a.waitForFunction(() => document.querySelector('.srv-banner-preview')?.style.backgroundImage.includes('/api/server-images/'));
  await a.selectOption('.srv-section', 'roles');
  await a.tap('#role-create');
  await a.locator('.srv-role-item.active').filter({ hasText: 'Новая роль' }).waitFor();
  assert.equal(await a.locator('[data-role-sel]').count(), 2, 'the POST and WS event must not duplicate a role');
  await a.fill('#role-name', 'Штурман');
  await a.tap('#role-save');
  await a.locator('.srv-role-item.active').filter({ hasText: 'Штурман' }).waitFor();
  await a.selectOption('.srv-section', 'members');
  await a.selectOption('[data-mrole-add="' + guest.user.id + '"]', { label: 'Штурман' });
  await a.locator('.srv-role-chip').filter({ hasText: 'Штурман' }).waitFor();
  await a.selectOption('.srv-section', 'audit');
  await a.locator('.srv-audit-action').filter({ hasText: 'Изменены роли участника' }).waitFor();
  await a.tap('[data-sclose]');
  await b.locator('.srv-ch-name').filter({ hasText: 'тактика' }).tap();
  await b.fill('#send textarea', 'Проверяем канал');
  await b.tap('#send-btn');
  await a.locator('.srv-ch-name').filter({ hasText: 'тактика' }).tap();
  await a.getByText('Проверяем канал', { exact: true }).waitFor();
  const state = (await fx.api(me, 'servers')).servers[0];
  await fx.stop();
  await fx.start();
  for (const src of [state.icon, state.banner]) {
    assert.match(src, /^\/api\/server-images\//);
    const r = await fetch(fx.base + src);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^image\//);
    assert.ok((await r.arrayBuffer()).byteLength > 256);
  }
  assert.deepEqual(fx.errors, []);
});

test('channel permissions and temporary group restrictions update live without losing drafts', { timeout: 45000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me, friend, server, channel, group } = await fx.seed();
  const { invite } = await fx.api(me, 'invites', { serverId: server.id });
  await fx.api(friend, 'invites/' + invite.code + '/join', {});
  const guest = await fx.open(friend, 320, 568);
  guest.setDefaultTimeout(6500);
  const role = (await fx.api(me, 'servers')).servers[0].roles.find(r => r.isDefault);
  const setRole = permissions => fx.api(me, 'servers/' + server.id + '/roles/' + role.id, { permissions }, 'PATCH');

  await guest.tap('[data-srv-open]');
  await guest.tap('[data-ch-open="' + channel.id + '"] .srv-ch-name');
  await guest.fill('#send textarea', 'Сохрани меня');
  await setRole(0);
  await guest.getByText('Канал только для чтения').waitFor();
  assert.equal(await guest.locator('#send').count(), 0);
  await guest.tap('#msgs [data-msg-action=menu]');
  for (const item of ['[data-m=reply]', '[data-mx=pin]', '[data-mx=thread]', '[data-act=delmsg]']) {
    assert.equal(await guest.locator('.message-menu ' + item).isVisible(), false, item);
  }
  await guest.keyboard.press('Escape');
  await setRole(role.permissions);
  assert.equal(await guest.inputValue('#send textarea'), 'Сохрани меня');
  await guest.tap('#send-btn');
  await guest.getByText('Сохрани меня', { exact: true }).waitFor();

  const pc = await fx.open(friend);
  pc.setDefaultTimeout(6500);
  await pc.locator('#flist [data-act=gopen]').first().click();
  await pc.fill('#send textarea', 'После тайм-аута');
  await fx.api(me, 'groups/member/mute', { group: group.id, user: friend.user.id, duration: 2 });
  await pc.waitForSelector('#mute-remaining');
  await pc.waitForSelector('#send textarea');
  assert.equal(await pc.inputValue('#send textarea'), 'После тайм-аута');

  const toggleFiles = send_media => fx.api(me, 'groups/settings', { group: group.id, perms: { send_media } });
  await pc.setInputFiles('#attfile', { name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('test') });
  await pc.waitForSelector('#attShelf .att-card');
  await toggleFiles(false);
  await pc.waitForSelector('#attShelf .staged-blocked');
  assert.equal(await pc.isDisabled('#send-btn'), true);
  await pc.press('#send textarea', 'Enter');
  assert.equal(await pc.inputValue('#send textarea'), 'После тайм-аута');
  await toggleFiles(true);
  await pc.waitForSelector('#attShelf .att-card');
  assert.equal(await pc.isEnabled('#send-btn'), true);
  await toggleFiles(false);
  await pc.click('#attShelf .staged-blocked button');
  await pc.click('#send-btn');
  await pc.getByText('После тайм-аута', { exact: true }).waitFor();
  const history = await fx.api(me, 'group/messages?group=' + group.id);
  assert.equal(history.filter(m => m.text === 'После тайм-аута').length, 1);
  assert.ok(!history.some(m => m.file));
  assert.deepEqual(fx.errors, []);
});

test('community member presence follows sign-in, profile edits, invisible mode and sign-out without friendship', { timeout: 35000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const owner = await fx.account('captain', 'Капитан');
  const member = await fx.account('guest', 'Гость');
  const { server } = await fx.api(owner, 'servers', { name: 'Турнир', language: 'ru' });
  const { invite } = await fx.api(owner, 'invites', { serverId: server.id });
  await fx.api(member, 'invites/' + invite.code + '/join', {});
  const pc = await fx.open(owner, 1440, 900);
  await pc.click('[data-srv-open]');
  const row = '.srv-members [data-mem-id="' + member.user.id + '"]';
  await pc.waitForSelector(row + '.offline');
  const phone = await fx.open(member, 390, 844);
  await pc.waitForSelector(row + ':not(.offline) .st.online');
  const badge = await pc.locator(row + ' .st').boundingBox();
  assert.ok(badge.width >= 10 && badge.height >= 10, 'status badge must be visible');
  await pc.focus(row + ' .srv-mem-profile');
  await fx.api(member, 'me/profile', { display: 'Пилот', custom: 'Ищу команду' });
  await pc.locator(row).filter({ hasText: 'Ищу команду' }).waitFor();
  assert.equal(await pc.locator(row + ' .srv-mem-name').textContent(), 'Пилот');
  assert.ok(await pc.locator(row + ' .srv-mem-profile:focus').count(), 'presence changes must retain keyboard focus');
  await fx.api(member, 'me/status', { status: 'invisible' });
  await pc.waitForSelector(row + '.offline .st.offline');
  assert.equal(await pc.locator(row + ' .srv-mem-sub').count(), 0);
  await fx.api(member, 'me/status', { status: 'dnd' });
  await pc.waitForSelector(row + ':not(.offline) .st.dnd');

  // Hold an old members response while the server delivers a newer status.
  const socketReady = pc.waitForEvent('websocket');
  await pc.reload();
  const ws = await socketReady;
  await pc.waitForSelector('#link-banner[data-state=connected]', { state: 'attached' });
  const snapshot = Promise.withResolvers();
  const release = Promise.withResolvers();
  await pc.route('**/api/servers/' + server.id + '/members', async route => {
    const response = await route.fetch();
    snapshot.resolve();
    await release.promise;
    await route.fulfill({ response });
  }, { times: 1 });
  await pc.click('[data-srv-open]');
  await snapshot.promise;
  try {
    const update = ws.waitForEvent('framereceived', {
      timeout: 6000,
      predicate: ({ payload }) => {
        const event = JSON.parse(String(payload));
        return event.type === 'presence' && event.userId === member.user.id && event.status === 'idle';
      },
    });
    await fx.api(member, 'me/status', { status: 'idle' });
    await update;
  } finally { release.resolve(); }
  await pc.waitForSelector(row + ':not(.offline) .st.idle');
  await pc.focus(row + ' .srv-mem-profile');
  await phone.close();
  await pc.waitForSelector(row + '.offline .st.offline');
  await pc.keyboard.press('Enter');
  await pc.locator('.pop').filter({ hasText: 'Пилот' }).waitFor();
  assert.deepEqual(fx.errors, []);
});
