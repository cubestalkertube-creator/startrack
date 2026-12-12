import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initMessageExtras } from '../src/message-extras.js';

function createFixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, pass TEXT NOT NULL DEFAULT 'x', created INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE friends (a INTEGER NOT NULL, b INTEGER NOT NULL, status TEXT NOT NULL, PRIMARY KEY (a, b));
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender INTEGER NOT NULL, recipient INTEGER NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL, file TEXT, grp INTEGER, kind TEXT, reply INTEGER);
    CREATE TABLE files (id TEXT PRIMARY KEY, sender INTEGER NOT NULL, recipient INTEGER NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, type TEXT NOT NULL, w INTEGER, h INTEGER, created INTEGER NOT NULL, grp INTEGER, gif TEXT, media TEXT, duration REAL);
    CREATE TABLE groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, owner INTEGER NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE group_members (grp INTEGER NOT NULL, uid INTEGER NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (grp, uid));
  `);
  db.prepare('INSERT INTO users (username) VALUES (?), (?), (?)').run('alice', 'bob', 'charlie');
  db.prepare("INSERT INTO friends (a, b, status) VALUES (1, 2, 'accepted')").run();
  db.prepare("INSERT INTO groups (name, owner, created) VALUES ('Squad', 1, 100)").run();
  db.prepare('INSERT INTO group_members (grp, uid, joined) VALUES (1, 1, 100), (1, 2, 100)').run();

  const events = [];
  const alice = { id: 1, username: 'alice' };
  const bob = { id: 2, username: 'bob' };
  const charlie = { id: 3, username: 'charlie' };

  const extras = initMessageExtras({
    db,
    isFriend: (a, b) => Boolean(db.prepare("SELECT 1 FROM friends WHERE status='accepted' AND ((a=? AND b=?) OR (a=? AND b=?))").get(a, b, b, a)),
    isMember: (g, u) => Boolean(db.prepare('SELECT 1 FROM group_members WHERE grp=? AND uid=?').get(g, u)),
    push: (uid, ev) => events.push({ target: `u:${uid}`, ev }),
    pushGroup: (gid, ev) => events.push({ target: `g:${gid}`, ev }),
    pushChannel: (cid, ev) => events.push({ target: `c:${cid}`, ev }),
    canAccessChannel: (cid, uid) => cid === 'ch1' && (uid === 1 || uid === 2),
    canInChannel: (cid, uid, perm) => !(cid === 'ch1' && uid === 2 && perm === 'PIN_MESSAGES'),
    getAccessibleChannels: (uid) => (uid === 1 || uid === 2 ? ['ch1'] : []),
    isBlocked: (a, b) => a === 3 || b === 3,
  });

  const addMsg = ({ sender, recipient = 0, text = 'hello', grp = null, channel = null, file = null, kind = null }) =>
    Number(
      db
        .prepare('INSERT INTO messages (sender, recipient, text, created, file, grp, kind, channel) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(sender, recipient, text, Date.now(), file, grp, kind, channel).lastInsertRowid
    );

  return { db, extras, events, alice, bob, charlie, addMsg };
}

test('message editing enforces author-only, non-empty, max length, and emits WS', async () => {
  const { db, extras, events, alice, bob, charlie, addMsg } = createFixture();
  const r = extras.routes;
  const id = addMsg({ sender: 1, recipient: 2, text: 'initial' });

  await assert.rejects(r['POST /api/messages/edit'](bob, { id, text: 'hacked' }), (e) => e[0] === 403);
  await assert.rejects(r['POST /api/messages/edit'](charlie, { id, text: 'nope' }), (e) => e[0] === 404);
  await assert.rejects(r['POST /api/messages/edit'](alice, { id, text: '   ' }), (e) => e[0] === 400);
  await assert.rejects(r['POST /api/messages/edit'](alice, { id, text: 'a'.repeat(4001) }), (e) => e[0] === 400);

  const res = await r['POST /api/messages/edit'](alice, { id, text: 'updated text' });
  assert.equal(res.ok, true);
  assert.equal(res.id, id);
  assert.equal(res.text, 'updated text');
  assert.equal(typeof res.edited, 'number');
  assert.ok(events.some((e) => e.target === 'u:2' && e.ev.type === 'message_edited' && e.ev.text === 'updated text'));

  const decorated = extras.decorate({ id, text: 'updated text' }, 1);
  assert.equal(decorated.edited, res.edited);
  db.close();
});

test('emoji reactions toggle add/remove, track users, and emit WS', async () => {
  const { db, extras, events, alice, bob, charlie, addMsg } = createFixture();
  const r = extras.routes;
  const id = addMsg({ sender: 1, grp: 1, text: 'party' });

  await assert.rejects(r['POST /api/messages/react'](charlie, { id, emoji: '🔥' }), (e) => e[0] === 404);
  await assert.rejects(r['POST /api/messages/react'](alice, { id, emoji: '  ' }), (e) => e[0] === 400);

  const r1 = await r['POST /api/messages/react'](alice, { id, emoji: '🔥' });
  assert.equal(r1.ok, true);
  assert.equal(r1.reactions.length, 1);
  assert.equal(r1.reactions[0].count, 1);
  assert.deepEqual(r1.reactions[0].users, ['alice']);

  const r2 = await r['POST /api/messages/react'](bob, { id, emoji: '🔥' });
  assert.equal(r2.reactions[0].count, 2);
  assert.deepEqual(r2.reactions[0].users, ['alice', 'bob']);

  // Toggle off
  const r3 = await r['POST /api/messages/react'](alice, { id, emoji: '🔥' });
  assert.equal(r3.reactions[0].count, 1);
  assert.deepEqual(r3.reactions[0].users, ['bob']);

  assert.ok(events.some((e) => e.target === 'g:1' && e.ev.type === 'reaction_update'));
  db.close();
});

test('pinned messages support pin/unpin/list, channel perm check, and decorateMany', async () => {
  const { db, extras, events, alice, bob, charlie, addMsg } = createFixture();
  const r = extras.routes;
  const dmId = addMsg({ sender: 1, recipient: 2, text: 'important dm' });
  const chId = addMsg({ sender: 1, channel: 'ch1', text: 'channel notice' });

  const p1 = await r['POST /api/messages/pin'](bob, { id: dmId, pinned: true });
  assert.deepEqual(p1, { ok: true, id: dmId, pinned: true });
  assert.ok(events.some((e) => e.ev.type === 'pin_update' && e.ev.id === dmId && e.ev.pinned === true));

  const list = await r['GET /api/messages/pins'](alice, {}, new URL('http://x/api/messages/pins?peer=2'));
  assert.equal(list.pins.length, 1);
  assert.equal(list.pins[0].id, dmId);
  assert.equal(list.pins[0].pinned, true);

  // Channel pin perm check: bob lacks PIN_MESSAGES on ch1
  await assert.rejects(r['POST /api/messages/pin'](bob, { id: chId, pinned: true }), (e) => e[0] === 403);
  await r['POST /api/messages/pin'](alice, { id: chId, pinned: true });
  const chPins = await r['GET /api/messages/pins'](bob, {}, new URL('http://x/api/messages/pins?channel=ch1'));
  assert.equal(chPins.pins.length, 1);
  assert.equal(chPins.pins[0].id, chId);

  // Unpin
  await r['POST /api/messages/pin'](alice, { id: dmId, pinned: false });
  const listAfter = await r['GET /api/messages/pins'](alice, {}, new URL('http://x/api/messages/pins?peer=2'));
  assert.equal(listAfter.pins.length, 0);

  // Stranger cannot list pins
  await assert.rejects(r['GET /api/messages/pins'](charlie, {}, new URL('http://x/api/messages/pins?group=1')), (e) => e[0] === 404);

  const many = extras.decorateMany([{ id: dmId, text: 'important dm' }, { id: chId, text: 'channel notice' }], 1);
  assert.equal(many[0].pinned, false);
  assert.equal(many[1].pinned, true);
  db.close();
});

test('message search is strictly access-checked and supports q, from, has, before, limit', async () => {
  const { db, extras, alice, bob, charlie, addMsg } = createFixture();
  const r = extras.routes;

  db.prepare('INSERT INTO files (id, sender, recipient, name, size, type, created, media) VALUES (?,?,?,?,?,?,?,?)')
    .run('fimg', 1, 2, 'photo.png', 100, 'image/png', 1, null);
  db.prepare('INSERT INTO files (id, sender, recipient, name, size, type, created, media) VALUES (?,?,?,?,?,?,?,?)')
    .run('fvoice', 2, 1, 'voice.webm', 50, 'audio/webm', 2, 'voice');

  addMsg({ sender: 1, recipient: 2, text: 'Check https://startrack.app now' });
  addMsg({ sender: 1, recipient: 2, text: 'Привет Мир', file: 'fimg' });
  addMsg({ sender: 2, recipient: 1, text: '', file: 'fvoice' });
  addMsg({ sender: 3, recipient: 3, text: 'secret charlie https://startrack.app' });
  addMsg({ sender: 1, channel: 'ch1', text: 'Channel announcement' });

  // Global search for alice must NOT leak charlie's message
  const links = await r['GET /api/messages/search'](alice, {}, new URL('http://x/api/messages/search?has=link'));
  assert.equal(links.total, 1);
  assert.equal(links.messages[0].sender, 1);

  // Case-insensitive Cyrillic search
  const cyr = await r['GET /api/messages/search'](bob, {}, new URL('http://x/api/messages/search?q=' + encodeURIComponent('привет')));
  assert.equal(cyr.total, 1);
  assert.equal(cyr.messages[0].text, 'Привет Мир');

  // has=image & has=voice & from=bob
  const imgs = await r['GET /api/messages/search'](alice, {}, new URL('http://x/api/messages/search?peer=2&has=image'));
  assert.equal(imgs.total, 1);
  const voices = await r['GET /api/messages/search'](alice, {}, new URL('http://x/api/messages/search?peer=2&has=voice&from=bob'));
  assert.equal(voices.total, 1);

  // Access check on unauthorized channel/group
  await assert.rejects(r['GET /api/messages/search'](charlie, {}, new URL('http://x/api/messages/search?channel=ch1')), (e) => e[0] === 404);
  await assert.rejects(r['GET /api/messages/search'](charlie, {}, new URL('http://x/api/messages/search?group=1')), (e) => e[0] === 404);
  db.close();
});

test('message forwarding copies message to DM, group, or channel with access checks', async () => {
  const { db, extras, events, alice, charlie, addMsg } = createFixture();
  const r = extras.routes;
  const srcId = addMsg({ sender: 1, recipient: 2, text: 'forward me!' });

  const fwdGroup = await r['POST /api/messages/forward'](alice, { id: srcId, toGroup: 1 });
  assert.equal(fwdGroup.ok, true);
  assert.equal(fwdGroup.message.grp, 1);
  assert.equal(fwdGroup.message.text, 'forward me!');
  assert.equal(fwdGroup.message.forwardedFrom, srcId);
  assert.ok(events.some((e) => e.target === 'g:1' && e.ev.type === 'message'));

  const fwdCh = await r['POST /api/messages/forward'](alice, { id: srcId, toChannel: 'ch1' });
  assert.equal(fwdCh.ok, true);
  assert.equal(fwdCh.message.channel, 'ch1');
  assert.ok(events.some((e) => e.target === 'c:ch1' && e.ev.type === 'channel_message'));

  await assert.rejects(r['POST /api/messages/forward'](charlie, { id: srcId, toGroup: 1 }), (e) => e[0] === 404);
  await assert.rejects(r['POST /api/messages/forward'](alice, { id: srcId, toPeer: 2, toGroup: 1 }), (e) => e[0] === 400);
  db.close();
});
