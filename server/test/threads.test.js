import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initThreads } from '../src/threads.js';

function createFixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, display TEXT, avatar TEXT);
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender INTEGER NOT NULL, recipient INTEGER NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL, grp INTEGER, kind TEXT, channel TEXT);
    CREATE TABLE groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, owner INTEGER NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE group_members (grp INTEGER NOT NULL, uid INTEGER NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (grp, uid));
  `);
  db.prepare('INSERT INTO users (username) VALUES (?), (?), (?)').run('alice', 'bob', 'charlie');
  db.prepare("INSERT INTO groups (name, owner, created) VALUES ('Team', 1, 100)").run();
  db.prepare('INSERT INTO group_members (grp, uid, joined) VALUES (1, 1, 100), (1, 2, 100)').run();

  const events = [];
  const alice = { id: 1, username: 'alice' };
  const bob = { id: 2, username: 'bob' };
  const charlie = { id: 3, username: 'charlie' };

  const threads = initThreads({
    db,
    isMember: (g, u) => Boolean(db.prepare('SELECT 1 FROM group_members WHERE grp=? AND uid=?').get(g, u)),
    canAccessChannel: (cid, uid) => cid === 'ch1' && (uid === 1 || uid === 2),
    canInChannel: (cid, uid, perm) => cid === 'ch1' && uid === 1 && perm === 'MANAGE_THREADS',
    pushGroup: (gid, ev) => events.push({ target: `g:${gid}`, ev }),
    pushChannel: (cid, ev) => events.push({ target: `c:${cid}`, ev }),
  });

  const addMsg = ({ sender, recipient = 0, text = 'hello', grp = null, channel = null }) =>
    Number(
      db
        .prepare('INSERT INTO messages (sender, recipient, text, created, grp, channel) VALUES (?, ?, ?, ?, ?, ?)')
        .run(sender, recipient, text, Date.now(), grp, channel).lastInsertRowid
    );

  return { db, threads, events, alice, bob, charlie, addMsg };
}

test('threads lifecycle in groups: create, list, post replies, paginate, archive/unarchive', async () => {
  const { db, threads, events, alice, bob, charlie, addMsg } = createFixture();
  const r = threads.routes;

  const dmId = addMsg({ sender: 1, recipient: 2, text: 'dm msg' });
  await assert.rejects(r['POST /api/threads'](alice, { messageId: dmId, title: 'No DM' }), (e) => e[0] === 400);

  const gmId = addMsg({ sender: 1, grp: 1, text: 'Let us discuss v2' });
  await assert.rejects(r['POST /api/threads'](charlie, { messageId: gmId, title: 'Intruder' }), (e) => e[0] === 404);

  const { thread } = await r['POST /api/threads'](bob, { messageId: gmId, title: 'v2 discussion' });
  assert.equal(thread.title, 'v2 discussion');
  assert.equal(thread.messageId, gmId);
  assert.equal(thread.archived, false);
  assert.ok(events.some((e) => e.target === 'g:1' && e.ev.type === 'thread_created'));

  // Duplicate thread on same message rejected
  await assert.rejects(r['POST /api/threads'](alice, { messageId: gmId, title: 'dup' }), (e) => e[0] === 409);

  // List threads
  const listed = await r['GET /api/threads'](alice, {}, new URL('http://x/api/threads?group=1'));
  assert.equal(listed.threads.length, 1);
  assert.equal(listed.threads[0].id, thread.id);

  // Post messages via match()
  const postMatch = threads.match('POST', `/api/threads/${thread.id}/messages`);
  assert.ok(postMatch);
  const m1 = await postMatch.handler(alice, { text: 'First reply' }, new URL(`http://x/api/threads/${thread.id}/messages`), postMatch.params);
  const m2 = await postMatch.handler(bob, { text: 'Second reply' }, new URL(`http://x/api/threads/${thread.id}/messages`), postMatch.params);
  assert.equal(m1.message.text, 'First reply');
  assert.equal(m2.message.text, 'Second reply');
  assert.ok(events.some((e) => e.ev.type === 'thread_message' && e.ev.messageCount === 2));

  // Get messages + pagination
  const getMatch = threads.match('GET', `/api/threads/${thread.id}/messages`);
  const full = await getMatch.handler(alice, {}, new URL(`http://x/api/threads/${thread.id}/messages`), getMatch.params);
  assert.equal(full.messages.length, 2);
  assert.equal(full.thread.messageCount, 2);

  const page = await getMatch.handler(alice, {}, new URL(`http://x/api/threads/${thread.id}/messages?before=${m2.message.id}&limit=10`), getMatch.params);
  assert.equal(page.messages.length, 1);
  assert.equal(page.messages[0].id, m1.message.id);

  // Stranger cannot read or post
  await assert.rejects(getMatch.handler(charlie, {}, new URL(`http://x/api/threads/${thread.id}/messages`), getMatch.params), (e) => e[0] === 404);

  // Archive by group owner (alice) or thread creator (bob)
  const archMatch = threads.match('POST', `/api/threads/${thread.id}/archive`);
  const archived = await archMatch.handler(alice, { archived: true }, new URL(`http://x/api/threads/${thread.id}/archive`), archMatch.params);
  assert.equal(archived.ok, true);
  assert.equal(archived.thread.archived, true);
  assert.ok(events.some((e) => e.ev.type === 'thread_updated' && e.ev.thread.archived === true));

  // Cannot post to archived thread
  await assert.rejects(postMatch.handler(bob, { text: 'late' }, new URL(`http://x/api/threads/${thread.id}/messages`), postMatch.params), (e) => e[0] === 400);

  // Unarchive
  const unarchived = await archMatch.handler(bob, { archived: false }, new URL(`http://x/api/threads/${thread.id}/archive`), archMatch.params);
  assert.equal(unarchived.thread.archived, false);

  // Thread meta helper
  const meta = threads.getThreadMetaByMessages([gmId]);
  assert.equal(meta.get(gmId).threadCount, 2);
  assert.equal(meta.get(gmId).threadId, thread.id);
  db.close();
});

test('threads in channels respect channel access and MANAGE_THREADS permission', async () => {
  const { db, threads, events, alice, bob, addMsg } = createFixture();
  const r = threads.routes;
  const chMsg = addMsg({ sender: 1, channel: 'ch1', text: 'Release checklist' });

  const { thread } = await r['POST /api/threads'](alice, { messageId: chMsg, title: '' });
  assert.equal(thread.title, 'Release checklist');
  assert.equal(thread.channel, 'ch1');
  assert.ok(events.some((e) => e.target === 'c:ch1' && e.ev.type === 'thread_created'));

  const chThreads = await r['GET /api/threads'](bob, {}, new URL('http://x/api/threads?channel=ch1'));
  assert.equal(chThreads.threads.length, 1);

  // bob is not creator and does not have MANAGE_THREADS -> 403
  await assert.rejects(
    r['POST /api/threads/:id/archive'](bob, { archived: true }, new URL(`http://x/api/threads/${thread.id}/archive`), { id: thread.id }),
    (e) => e[0] === 403
  );
  // alice has MANAGE_THREADS (and is creator) -> succeeds
  const res = await r['POST /api/threads/:id/archive'](alice, { archived: true }, new URL(`http://x/api/threads/${thread.id}/archive`), { id: thread.id });
  assert.equal(res.thread.archived, true);
  db.close();
});
