import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initSocial } from '../src/social.js';

function createFixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, display TEXT, avatar TEXT);
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender INTEGER NOT NULL, recipient INTEGER NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL, file TEXT, grp INTEGER, kind TEXT, channel TEXT);
    CREATE TABLE files (id TEXT PRIMARY KEY, sender INTEGER NOT NULL, recipient INTEGER NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, type TEXT NOT NULL, created INTEGER NOT NULL, media TEXT);
    CREATE TABLE groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, owner INTEGER NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE group_members (grp INTEGER NOT NULL, uid INTEGER NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (grp, uid));
  `);
  db.prepare('INSERT INTO users (username, display) VALUES (?, ?), (?, ?), (?, ?)').run(
    'alice', 'Alice',
    'bob', 'Bob',
    'charlie', 'Charlie'
  );
  db.prepare("INSERT INTO groups (name, owner, created) VALUES ('Crew', 1, 100)").run();
  db.prepare('INSERT INTO group_members (grp, uid, joined) VALUES (1, 1, 100), (1, 2, 100)').run();

  const events = [];
  const alice = { id: 1, username: 'alice' };
  const bob = { id: 2, username: 'bob' };
  const charlie = { id: 3, username: 'charlie' };

  const social = initSocial({
    db,
    isMember: (g, u) => Boolean(db.prepare('SELECT 1 FROM group_members WHERE grp=? AND uid=?').get(g, u)),
    canAccessChannel: (cid, uid) => cid === 'ch1' && (uid === 1 || uid === 2),
    pushGroup: (gid, ev) => events.push({ target: `g:${gid}`, ev }),
  });

  const addMsg = ({ sender, recipient = 0, text = 'hi', grp = null, channel = null }) =>
    Number(
      db
        .prepare('INSERT INTO messages (sender, recipient, text, created, grp, channel) VALUES (?, ?, ?, ?, ?, ?)')
        .run(sender, recipient, text, Date.now(), grp, channel).lastInsertRowid
    );

  return { db, social, events, alice, bob, charlie, addMsg };
}

test('user blocking: block, unblock, list, and symmetric isBlocked helper', async () => {
  const { db, social, alice, bob } = createFixture();
  const r = social.routes;

  await assert.rejects(r['POST /api/users/block'](alice, { user: alice.id }), (e) => e[0] === 400);
  await assert.rejects(r['POST /api/users/block'](alice, { user: 999 }), (e) => e[0] === 404);

  const b1 = await r['POST /api/users/block'](alice, { user: 'bob' });
  assert.equal(b1.ok, true);
  assert.equal(b1.blocked.length, 1);
  assert.equal(b1.blocked[0].id, 2);
  assert.equal(social.isBlocked(1, 2), true);
  assert.equal(social.isBlocked(2, 1), true);
  assert.equal(social.isBlocked(1, 3), false);

  const list = await r['GET /api/users/blocked'](alice);
  assert.equal(list.blocked.length, 1);

  const delMatch = social.match('DELETE', '/api/users/block/2');
  assert.ok(delMatch);
  const u1 = await delMatch.handler(alice, {}, new URL('http://x/api/users/block/2'), delMatch.params);
  assert.equal(u1.blocked.length, 0);
  assert.equal(social.isBlocked(1, 2), false);
  db.close();
});

test('conversation mute/notification settings and user notes', async () => {
  const { db, social, alice } = createFixture();
  const r = social.routes;

  await assert.rejects(r['POST /api/conversations/mute'](alice, { key: 'g1', muted: true, level: 'invalid' }), (e) => e[0] === 400);

  const s1 = await r['POST /api/conversations/mute'](alice, { key: 'g1', muted: true, level: 'mentions' });
  assert.equal(s1.ok, true);
  assert.equal(s1.setting.level, 'mentions');
  assert.equal(s1.setting.muted, true);

  await r['POST /api/conversations/mute'](alice, { key: 'u2', muted: false, level: 'all' });
  const all = await r['GET /api/conversations/settings'](alice);
  assert.equal(all.settings.g1.level, 'mentions');
  assert.equal(all.settings.u2.muted, false);

  // User notes
  const n1 = await r['POST /api/users/note'](alice, { user: 2, note: 'Teammate from CS2' });
  assert.equal(n1.ok, true);
  assert.equal(n1.note, 'Teammate from CS2');
  const notes = await r['GET /api/users/notes'](alice);
  assert.equal(notes.notes[2], 'Teammate from CS2');

  // Empty note deletes it
  await r['POST /api/users/note'](alice, { user: 'bob', note: '   ' });
  const notesAfter = await r['GET /api/users/notes'](alice);
  assert.equal(notesAfter.notes[2], undefined);
  db.close();
});

test('bookmarks: save, list with access control, and delete', async () => {
  const { db, social, alice, charlie, addMsg } = createFixture();
  const r = social.routes;

  const dmId = addMsg({ sender: 1, recipient: 2, text: 'save this link' });
  const chId = addMsg({ sender: 2, channel: 'ch1', text: 'important channel msg' });

  await assert.rejects(r['POST /api/bookmarks'](charlie, { messageId: dmId }), (e) => e[0] === 404);
  await r['POST /api/bookmarks'](alice, { messageId: dmId });
  await r['POST /api/bookmarks'](alice, { messageId: chId });

  const listed = await r['GET /api/bookmarks'](alice);
  assert.equal(listed.bookmarks.length, 2);

  const delMatch = social.match('DELETE', `/api/bookmarks/${dmId}`);
  assert.ok(delMatch);
  await delMatch.handler(alice, {}, new URL(`http://x/api/bookmarks/${dmId}`), delMatch.params);
  const after = await r['GET /api/bookmarks'](alice);
  assert.equal(after.bookmarks.length, 1);
  assert.equal(after.bookmarks[0].messageId, chId);
  db.close();
});

test('group meta: topic, icon, and owner transfer permissions', async () => {
  const { db, social, events, alice, bob, charlie } = createFixture();

  const metaMatch = social.match('POST', '/api/groups/1/meta');
  assert.ok(metaMatch);

  // Stranger rejected
  await assert.rejects(
    metaMatch.handler(charlie, { topic: 'hack' }, new URL('http://x/api/groups/1/meta'), metaMatch.params),
    (e) => e[0] === 404
  );

  // Member can update topic/icon
  const r1 = await metaMatch.handler(
    bob,
    { topic: 'Friday gaming', icon: '🎮' },
    new URL('http://x/api/groups/1/meta'),
    metaMatch.params
  );
  assert.equal(r1.ok, true);
  assert.equal(r1.group.topic, 'Friday gaming');
  assert.equal(r1.group.icon, '🎮');
  assert.ok(events.some((e) => e.target === 'g:1' && e.ev.type === 'group_updated'));

  // Non-owner cannot transfer ownership
  await assert.rejects(
    metaMatch.handler(bob, { owner: 2 }, new URL('http://x/api/groups/1/meta'), metaMatch.params),
    (e) => e[0] === 403
  );

  // Owner cannot transfer to non-member
  await assert.rejects(
    metaMatch.handler(alice, { owner: 3 }, new URL('http://x/api/groups/1/meta'), metaMatch.params),
    (e) => e[0] === 400
  );

  // Owner transfers to bob
  const r2 = await metaMatch.handler(
    alice,
    { owner: 2 },
    new URL('http://x/api/groups/1/meta'),
    metaMatch.params
  );
  assert.equal(r2.group.owner, 2);
  db.close();
});
