import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { WebSocket } from 'ws';

async function freePort() {
  const s = http.createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}

async function waitForEvent(events, predicate, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const hit = events.find(predicate);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('Timed out waiting for WS event; received: ' + JSON.stringify(events.map((e) => e.type)));
}

test('end-to-end Discord-like backend integration: servers, roles, invites, extras, threads, polls, voice, and blocking', { timeout: 30000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'startrack-discord-e2e-'));
  fs.writeFileSync(path.join(dir, 'detectable.json'), '[]');
  const port = await freePort();
  const adminPort = await freePort();
  const base = `http://127.0.0.1:${port}`;
  let logs = '';

  const child = spawn(process.execPath, ['src/index.js'], {
    cwd: new URL('..', import.meta.url),
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      ADMIN_PORT: String(adminPort),
      DATA_DIR: dir,
      APP_SECRET: 'discord-e2e-secret',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (s) => (logs += s));
  child.stderr.on('data', (s) => (logs += s));

  const sockets = [];
  t.after(async () => {
    for (const s of sockets) s.terminate();
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error('Server exited early:\n' + logs);
    try {
      if ((await fetch(base + '/health')).ok) { ready = true; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(ready, 'Server failed to start:\n' + logs);

  const req = async (method, token, url, body) => {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(base + url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, headers: r.headers, data: await r.json().catch(() => null) };
  };
  const ok = async (method, user, url, body) => {
    const r = await req(method, user?.token || '', url, body);
    assert.equal(r.status, 200, `${method} ${url} failed (${r.status}): ${JSON.stringify(r.data)}`);
    return r.data;
  };
  const register = (username) => ok('POST', null, '/api/register', { username, password: 'test-password' });

  // 1. CORS preflight supports PATCH and DELETE
  const preflight = await fetch(base + '/api/servers/test', { method: 'OPTIONS' });
  assert.equal(preflight.status, 200);
  const allowMethods = preflight.headers.get('access-control-allow-methods') || '';
  assert.match(allowMethods, /\bPATCH\b/);
  assert.match(allowMethods, /\bDELETE\b/);

  // Register 3 users: alice (owner), bob (member/friend), charlie (outsider)
  const alice = await register('alice');
  const bob = await register('bob');
  const charlie = await register('charlie');

  // Make alice & bob friends
  await ok('POST', alice, '/api/friends/request', { username: 'bob' });
  await ok('POST', bob, '/api/friends/accept', { userId: alice.user.id });

  // Connect WebSockets for alice and bob
  const connectWs = async (user) => {
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws?token=' + user.token);
    sockets.push(ws);
    const events = [];
    ws.on('message', (raw) => events.push(JSON.parse(raw)));
    await once(ws, 'open');
    return { ws, events };
  };
  const wsAlice = await connectWs(alice);
  const wsBob = await connectWs(bob);

  // 2. Servers, categories, channels, roles
  const { server } = await ok('POST', alice, '/api/servers', { name: 'Star Guild', description: 'HQ' });
  assert.equal(server.name, 'Star Guild');
  const textChan = server.channels.find((c) => c.type === 'text');
  const voiceChan = server.channels.find((c) => c.type === 'voice');
  assert.ok(textChan && voiceChan);

  const patched = await ok('PATCH', alice, `/api/servers/${server.id}`, { name: 'Star Guild Prime' });
  assert.equal(patched.server.name, 'Star Guild Prime');

  const { role: modRole } = await ok('POST', alice, `/api/servers/${server.id}/roles`, {
    name: 'Moderator',
    color: '#5865F2',
    permissions: (1 << 8) | (1 << 9) | (1 << 10), // PIN_MESSAGES | SEND_MESSAGES | MANAGE_THREADS
  });
  const patchedRole = await ok('PATCH', alice, `/api/servers/${server.id}/roles/${modRole.id}`, { name: 'Mod' });
  assert.equal(patchedRole.role.name, 'Mod');

  // 3. Invites: create, preview as bob, join as bob, revoke
  const { invite } = await ok('POST', alice, '/api/invites', { serverId: server.id, maxUses: 5 });
  assert.ok(invite.code);
  const preview = await ok('GET', bob, `/api/invites/${invite.code}`);
  assert.equal(preview.server.id, server.id);

  const joined = await ok('POST', bob, `/api/invites/${invite.code}/join`);
  assert.equal(joined.ok, true);
  assert.equal(joined.server.id, server.id);
  await waitForEvent(wsAlice.events, (e) => e.type === 'server_member_join' && e.serverId === server.id);

  // A shared server gives members public presence updates without giving them DM rights.
  const visitor = await register('visitor');
  await ok('POST', visitor, `/api/invites/${invite.code}/join`);
  const outside = await connectWs(charlie);
  const joinedPresence = await connectWs(visitor);
  const presenceOf = e => e.type === 'presence' && e.userId === visitor.user.id;
  await waitForEvent(wsAlice.events, e => presenceOf(e) && e.status === 'online');
  assert.equal((await req('POST', visitor.token, '/api/dm/messages', { peer: alice.user.id, text: 'hello' })).status, 403);
  await ok('POST', visitor, '/api/me/status', { status: 'invisible' });
  await waitForEvent(wsAlice.events, e => presenceOf(e) && !e.online && e.status === 'offline');
  await ok('POST', visitor, `/api/servers/${server.id}/leave`);
  await ok('POST', visitor, '/api/me/status', { status: 'dnd' });
  await waitForEvent(joinedPresence.events, e => e.type === 'me' && e.user.status === 'dnd');
  // A ping on each socket acts as a barrier after the last update.
  for (const sock of [wsAlice, outside]) {
    sock.ws.send(JSON.stringify({ type: 'ping', at: 743 }));
    await waitForEvent(sock.events, e => e.type === 'pong' && e.at === 743);
  }
  assert.deepEqual(wsAlice.events.filter(presenceOf).map(e => e.status), ['online', 'offline']);
  assert.ok(!outside.events.some(presenceOf));
  joinedPresence.ws.close();
  outside.ws.close();

  // Assign Mod role to bob
  await ok('POST', alice, `/api/servers/${server.id}/members/${bob.user.id}/roles`, { roleIds: [modRole.id] });
  await ok('DELETE', alice, `/api/invites/${invite.code}`);

  // 4. Channel messages + edits, reactions, pins, search, forward, threads, polls
  const { message: chMsg } = await ok('POST', alice, `/api/channels/${textChan.id}/messages`, { text: 'hello guild' });
  assert.equal(chMsg.text, 'hello guild');
  assert.deepEqual(chMsg.reactions, []);
  assert.equal(chMsg.pinned, false);
  await waitForEvent(wsBob.events, (e) => e.type === 'channel_message' && e.msg.id === chMsg.id);

  const editedRes = await ok('POST', alice, '/api/messages/edit', { id: chMsg.id, text: 'hello guild edited' });
  assert.ok(editedRes.edited);
  await ok('POST', bob, '/api/messages/react', { id: chMsg.id, emoji: '🔥' });
  await ok('POST', bob, '/api/messages/pin', { id: chMsg.id, pinned: true });
  const pins = await ok('GET', alice, `/api/messages/pins?channel=${textChan.id}`);
  assert.equal(pins.pins.length, 1);
  assert.equal(pins.pins[0].id, chMsg.id);

  const search = await ok('GET', bob, `/api/messages/search?channel=${textChan.id}&q=edited`);
  assert.equal(search.total, 1);
  assert.equal(search.messages[0].id, chMsg.id);

  // Thread on channel message
  const { thread } = await ok('POST', alice, '/api/threads', { messageId: chMsg.id, title: 'Discussion' });
  await ok('POST', bob, `/api/threads/${thread.id}/messages`, { text: 'thread reply 1' });
  const threadList = await ok('GET', alice, `/api/threads?channel=${textChan.id}`);
  assert.equal(threadList.threads.length, 1);
  assert.equal(threadList.threads[0].messageCount, 1);
  await ok('POST', bob, `/api/threads/${thread.id}/archive`, { archived: true });

  // Poll in channel
  const { poll } = await ok('POST', alice, '/api/polls', {
    channel: textChan.id,
    question: 'Best language?',
    options: ['JS', 'TS'],
  });
  const voted = await ok('POST', bob, `/api/polls/${poll.id}/vote`, { optionId: poll.options[1].id });
  assert.equal(voted.poll.totalVotes, 1);
  await ok('POST', alice, `/api/polls/${poll.id}/close`);

  // Verify channel history decoration includes edited, reactions, pinned, threadCount, threadId, poll
  const chHist = await ok('GET', bob, `/api/channels/${textChan.id}/messages`);
  const decoratedChMsg = chHist.messages.find((m) => m.id === chMsg.id);
  assert.ok(decoratedChMsg.edited);
  assert.equal(decoratedChMsg.reactions[0].emoji, '🔥');
  assert.equal(decoratedChMsg.pinned, true);
  assert.equal(decoratedChMsg.threadId, thread.id);
  assert.equal(decoratedChMsg.threadCount, 1);
  const decoratedPollMsg = chHist.messages.find((m) => m.id === poll.messageId);
  assert.ok(decoratedPollMsg.poll);
  assert.equal(decoratedPollMsg.poll.closed, true);

  // Discussion messages share a channel's posting restrictions.
  const question = { question: 'Удобное время?', options: ['Сейчас', 'Позже'] };
  assert.equal((await req('POST', bob.token, '/api/polls', { ...question, channel: voiceChan.id })).status, 400);
  await ok('PATCH', alice, '/api/channels/' + textChan.id, { slowmode: 60 });
  await ok('POST', bob, '/api/polls', { ...question, channel: textChan.id });
  assert.equal((await req('POST', bob.token, '/api/channels/' + textChan.id + '/messages', { text: 'next' })).status, 429);
  assert.equal((await req('POST', bob.token, '/api/polls', { ...question, channel: textChan.id })).status, 429);
  await ok('PATCH', alice, '/api/channels/' + textChan.id, { slowmode: 0 });

  // Forward channel message to DM & check DM decoration
  await ok('POST', alice, '/api/messages/forward', { id: chMsg.id, toPeer: bob.user.id });
  const dmHist = await ok('GET', bob, `/api/dm/messages?peer=${alice.user.id}`);
  assert.ok(dmHist.length >= 1);
  assert.ok(Array.isArray(dmHist[0].reactions));
  assert.equal(dmHist[0].pinned, false);
  assert.equal(dmHist[0].threadCount, 0);
  assert.equal(dmHist[0].poll, null);

  // 5. LiveKit voice channel authorization & WS voice state + disconnect cleanup
  const lkTok = await ok('POST', bob, '/api/call/token', { channel: voiceChan.id });
  assert.equal(lkTok.room, `ch_${voiceChan.id}`);
  assert.ok(lkTok.token);

  const lkAlias = await ok('POST', bob, '/api/livekit/token', { room: `ch_${voiceChan.id}` });
  assert.equal(lkAlias.room, `ch_${voiceChan.id}`);

  const forbiddenVoice = await req('POST', charlie.token, '/api/call/token', { channel: voiceChan.id });
  assert.equal(forbiddenVoice.status, 403);
  assert.equal((await req('POST', bob.token, '/api/call/token', { channel: textChan.id })).status, 403);
  assert.equal((await req('POST', bob.token, '/api/livekit/token', { room: 'ch_' + textChan.id })).status, 403);

  wsBob.ws.send(JSON.stringify({ type: 'voice_join', channelId: voiceChan.id, muted: true }));
  const joinedVoiceEv = await waitForEvent(
    wsAlice.events,
    (e) => e.type === 'voice_channel_state' && e.channelId === voiceChan.id && e.users.some((u) => u.userId === bob.user.id)
  );
  assert.equal(joinedVoiceEv.users[0].muted, true);

  // Closing bob's WS drops him from voice state
  wsBob.ws.close();
  await waitForEvent(
    wsAlice.events,
    (e) => e.type === 'voice_channel_state' && e.channelId === voiceChan.id && e.users.length === 0
  );

  // 6. Social: blocking enforces DM, friend request, and direct call restrictions
  await ok('POST', alice, '/api/users/block', { user: bob.user.id });
  assert.equal((await req('POST', bob.token, '/api/dm/messages', { peer: alice.user.id, text: 'blocked!' })).status, 403);
  assert.equal((await req('POST', bob.token, '/api/call/token', { peer: alice.user.id })).status, 403);
  assert.equal((await req('GET', bob.token, `/api/call/status?peer=${alice.user.id}`)).status, 403);
  await ok('POST', alice, '/api/users/block', { user: charlie.user.id });
  assert.equal((await req('POST', charlie.token, '/api/friends/request', { username: 'alice' })).status, 403);

  // Unblock bob -> DM works again
  await ok('DELETE', alice, `/api/users/block/${bob.user.id}`);
  const dmAfterUnblock = await ok('POST', bob, '/api/dm/messages', { peer: alice.user.id, text: 'unblocked!' });
  assert.equal(dmAfterUnblock.text, 'unblocked!');

  // Social: mute, notes, bookmarks, group meta
  await ok('POST', alice, '/api/conversations/mute', { key: `u${bob.user.id}`, muted: true, level: 'mentions' });
  const settings = await ok('GET', alice, '/api/conversations/settings');
  assert.equal(settings.settings[`u${bob.user.id}`].level, 'mentions');

  await ok('POST', alice, '/api/users/note', { user: bob.user.id, note: 'Teammate' });
  const notes = await ok('GET', alice, '/api/users/notes');
  assert.equal(notes.notes[bob.user.id], 'Teammate');

  await ok('POST', alice, '/api/bookmarks', { messageId: dmAfterUnblock.id });
  const bm = await ok('GET', alice, '/api/bookmarks');
  assert.equal(bm.bookmarks.length, 1);
  await ok('DELETE', alice, `/api/bookmarks/${dmAfterUnblock.id}`);

  const grp = await ok('POST', alice, '/api/groups/create', { users: [bob.user.id], name: 'Squad' });
  const meta = await ok('POST', alice, `/api/groups/${grp.id}/meta`, { topic: 'Planning', icon: 'star' });
  assert.equal(meta.group.topic, 'Planning');
  const grpHist = await ok('GET', bob, `/api/group/messages?group=${grp.id}`);
  assert.ok(grpHist.length >= 1);
  assert.ok(Array.isArray(grpHist[0].reactions));
});
