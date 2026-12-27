import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initRoles, PERMS } from '../src/roles.js';
import { initServers } from '../src/servers.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      display TEXT DEFAULT '',
      avatar TEXT DEFAULT '',
      created INTEGER NOT NULL
    );
    CREATE TABLE messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender INTEGER NOT NULL,
      recipient INTEGER NOT NULL,
      text TEXT NOT NULL,
      created INTEGER NOT NULL,
      file TEXT,
      grp INTEGER,
      kind TEXT,
      reply INTEGER
    );
    INSERT INTO users (id, username, display, created) VALUES
      (1, 'alice', 'Alice', 1000),
      (2, 'bob', 'Bob', 1001),
      (3, 'charlie', 'Charlie', 1002);
  `);
  const events = [];
  const push = (uid, ev) => events.push({ uid, ev });
  const roles = initRoles({ db, push });
  const servers = initServers({ db, push, roles });

  const call = async (method, urlStr, me, body = {}) => {
    const url = new URL(urlStr, 'http://x');
    const fn = servers.match(method, url.pathname) || roles.match(method, url.pathname);
    assert.ok(fn, `No route matched ${method} ${url.pathname}`);
    return fn(me, body, url);
  };

  return { db, roles, servers, events, call };
}

test('server creation auto-creates default categories, channels, and @everyone role', async () => {
  const { db, call, events } = setup();
  const alice = { id: 1 };

  const { server } = await call('POST', '/api/servers', alice, { name: 'Startrack HQ', description: 'Main hub' });
  assert.equal(server.name, 'Startrack HQ');
  assert.equal(server.owner, 1);
  assert.equal(server.memberCount, 1);
  assert.equal(server.categories.length, 2);
  assert.equal(server.categories[0].name, 'Text Channels');
  assert.equal(server.categories[1].name, 'Voice Channels');
  assert.equal(server.channels.length, 2);
  const textCh = server.channels.find((c) => c.type === 'text');
  const voiceCh = server.channels.find((c) => c.type === 'voice');
  assert.equal(textCh.name, 'general');
  assert.equal(voiceCh.name, 'General');
  assert.equal(voiceCh.room, `ch_${voiceCh.id}`);
  assert.equal(server.roles.length, 1);
  assert.equal(server.roles[0].name, '@everyone');
  assert.ok(events.some((e) => e.uid === 1 && e.ev.type === 'server_created'));

  const { servers: list } = await call('GET', '/api/servers', alice);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, server.id);

  // Patch server
  const { server: updated } = await call('PATCH', `/api/servers/${server.id}`, alice, { name: 'Renamed HQ', banner: 'b.png' });
  assert.equal(updated.name, 'Renamed HQ');
  assert.equal(updated.banner, 'b.png');

  db.close();
});

test('categories, channels, messages, slowmode, and SEND_MESSAGES enforcement', async () => {
  const { db, servers, roles, call, events } = setup();
  const alice = { id: 1 }, bob = { id: 2 }, charlie = { id: 3 };

  const { server } = await call('POST', '/api/servers', alice, { name: 'Dev Guild' });
  servers.addMember(server.id, bob.id);

  // Non-admin Bob cannot create category or channel
  await assert.rejects(call('POST', `/api/servers/${server.id}/categories`, bob, { name: 'Extra' }), (e) => e[0] === 403);
  await assert.rejects(call('POST', `/api/servers/${server.id}/channels`, bob, { name: 'dev', type: 'text' }), (e) => e[0] === 403);

  // Alice creates category + channel with 10s slowmode
  const { category } = await call('POST', `/api/servers/${server.id}/categories`, alice, { name: 'Engineering' });
  const { channel } = await call('POST', `/api/servers/${server.id}/channels`, alice, {
    name: 'backend',
    type: 'text',
    categoryId: category.id,
    topic: 'API discussion',
    slowmode: 10,
  });
  assert.equal(channel.categoryId, category.id);
  assert.equal(channel.slowmode, 10);
  assert.ok(events.some((e) => e.ev.type === 'channel_created' && e.ev.channel.id === channel.id));

  // Access checks
  assert.equal(servers.canAccessChannel(channel.id, bob.id), true);
  assert.equal(servers.canAccessChannel(channel.id, charlie.id), false);
  await assert.rejects(call('GET', `/api/channels/${channel.id}/messages`, charlie), (e) => e[0] === 404);

  // Bob sends a message -> succeeds; second message immediately -> 429 slowmode
  const { message: m1 } = await call('POST', `/api/channels/${channel.id}/messages`, bob, { text: 'Hello world' });
  assert.equal(m1.text, 'Hello world');
  assert.equal(m1.sname, 'bob');
  await assert.rejects(call('POST', `/api/channels/${channel.id}/messages`, bob, { text: 'Spam' }), (e) => e[0] === 429);

  // Alice (owner) bypasses slowmode and replies to m1
  const { message: m2 } = await call('POST', `/api/channels/${channel.id}/messages`, alice, { text: 'Welcome!', reply: m1.id });
  const { message: m3 } = await call('POST', `/api/channels/${channel.id}/messages`, alice, { text: 'Second msg' });
  assert.equal(m2.reply, m1.id);

  // Fetch history with limit & before cursor
  const { messages: page1 } = await call('GET', `/api/channels/${channel.id}/messages?limit=2`, bob);
  assert.deepEqual(page1.map((m) => m.id), [m2.id, m3.id]);
  const { messages: page2 } = await call('GET', `/api/channels/${channel.id}/messages?before=${m2.id}&limit=2`, bob);
  assert.deepEqual(page2.map((m) => m.id), [m1.id]);

  // Disable slowmode and revoke SEND_MESSAGES on @everyone -> Bob gets 403
  await call('PATCH', `/api/channels/${channel.id}`, alice, { slowmode: 0, topic: 'Read only' });
  const everyone = roles.ensureDefaultRole(server.id);
  await call('PATCH', `/api/servers/${server.id}/roles/${everyone.id}`, alice, { permissions: 0 });
  await assert.rejects(call('POST', `/api/channels/${channel.id}/messages`, bob, { text: 'Blocked' }), (e) => e[0] === 403);

  // Patch & delete category (unassigns channel categoryId cleanly)
  const { category: cat2 } = await call('PATCH', `/api/categories/${category.id}`, alice, { name: 'Core Eng', position: 5 });
  assert.equal(cat2.name, 'Core Eng');
  await call('DELETE', `/api/categories/${category.id}`, alice);
  assert.equal(servers.getServerView(server.id).channels.find((c) => c.id === channel.id).categoryId, null);

  // Delete channel
  await call('DELETE', `/api/channels/${channel.id}`, alice);
  assert.equal(servers.canAccessChannel(channel.id, alice.id), false);

  db.close();
});

test('members, kick, ban/unban, leave, audit log, voice state, and server delete', async () => {
  const { db, servers, call, events } = setup();
  const alice = { id: 1 }, bob = { id: 2 }, charlie = { id: 3 };

  const { server } = await call('POST', '/api/servers', alice, { name: 'Voice Guild' });
  const voiceCh = server.channels.find((c) => c.type === 'voice');
  servers.addMember(server.id, bob.id);
  servers.addMember(server.id, charlie.id);

  // Members list includes profile info + roleIds
  const { members, roles } = await call('GET', `/api/servers/${server.id}/members`, bob);
  assert.equal(members.length, 3);
  assert.equal(members.find((m) => m.id === 2).username, 'bob');
  assert.deepEqual(members.find((m) => m.id === 2).roleIds, []);
  assert.equal(roles.length, 1);

  // Voice channel state
  const usersInVoice = servers.setVoiceState(voiceCh.id, bob.id, { muted: true, video: false });
  assert.equal(usersInVoice.length, 1);
  assert.equal(usersInVoice[0].room, `ch_${voiceCh.id}`);
  assert.equal(servers.getVoiceStates(server.id)[voiceCh.id].length, 1);
  assert.ok(events.some((e) => e.ev.type === 'voice_channel_state' && e.ev.channelId === voiceCh.id));

  // Kick Bob -> drops voice state and removes membership
  await call('POST', `/api/servers/${server.id}/kick`, alice, { user: bob.id });
  assert.equal(servers.isMember(server.id, bob.id), false);
  assert.deepEqual(servers.getVoiceStates(server.id), {});

  // Ban Charlie -> cannot rejoin until unbanned
  await call('POST', `/api/servers/${server.id}/ban`, alice, { user: charlie.id, reason: 'Spamming' });
  assert.equal(servers.isMember(server.id, charlie.id), false);
  assert.throws(() => servers.addMember(server.id, charlie.id), (e) => e[0] === 403);

  const { bans } = await call('GET', `/api/servers/${server.id}/bans`, alice);
  assert.equal(bans.length, 1);
  assert.equal(bans[0].userId, charlie.id);
  assert.equal(bans[0].reason, 'Spamming');

  // Unban Charlie -> can rejoin and leave
  await call('DELETE', `/api/servers/${server.id}/ban/${charlie.id}`, alice);
  servers.addMember(server.id, charlie.id);
  assert.equal(servers.isMember(server.id, charlie.id), true);
  await call('POST', `/api/servers/${server.id}/leave`, charlie);
  assert.equal(servers.isMember(server.id, charlie.id), false);

  // Owner cannot leave
  await assert.rejects(call('POST', `/api/servers/${server.id}/leave`, alice), (e) => e[0] === 400);

  // Audit log has kick, ban, unban
  const { logs } = await call('GET', `/api/servers/${server.id}/audit`, alice);
  const actions = logs.map((l) => l.action);
  assert.ok(actions.includes('member_kick'));
  assert.ok(actions.includes('member_ban'));
  assert.ok(actions.includes('member_unban'));

  // Delete server
  await call('DELETE', `/api/servers/${server.id}`, alice);
  assert.equal(servers.getServer(server.id), null);
  assert.ok(events.some((e) => e.uid === 1 && e.ev.type === 'server_deleted' && e.ev.serverId === server.id));

  db.close();
});

test('server artwork is stored once, rolls back on invalid input and is removed with the server', async () => {
  const { db, call, servers } = setup();
  const alice = { id: 1 };
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const { server } = await call('POST', '/api/servers', alice, { name: 'Орбита', icon: png, language: 'ru' });
  const path = '/api/servers/' + server.id;
  assert.equal(server.channels.find(c => c.type === 'text').name, 'общий');
  assert.match(server.icon, /^\/api\/server-images\/[0-9a-f]{32}$/);
  const id = server.icon.split('/').pop();
  assert.equal(servers.getImage(id).mime, 'image/png');
  const { server: updated } = await call('PATCH', path, alice, { icon: server.icon, banner: png });
  assert.equal(updated.icon, server.icon);
  assert.notEqual(updated.banner, updated.icon);
  await assert.rejects(call('PATCH', path, alice, { icon: null, banner: 'data:image/png;base64,YWJj' }), e => e[0] === 415);
  assert.ok(servers.getImage(id));
  assert.equal(servers.getServerView(server.id).banner, updated.banner);
  await call('PATCH', path, alice, { icon: null });
  assert.equal(servers.getImage(id), undefined);
  await call('DELETE', path, alice);
  assert.equal(db.prepare('SELECT count(*) AS n FROM server_images').get().n, 0);
  db.close();
});
