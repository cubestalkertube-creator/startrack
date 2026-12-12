import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initPolls } from '../src/polls.js';

function createFixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL);
    CREATE TABLE friends (a INTEGER NOT NULL, b INTEGER NOT NULL, status TEXT NOT NULL, PRIMARY KEY (a, b));
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender INTEGER NOT NULL, recipient INTEGER NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL, file TEXT, grp INTEGER, kind TEXT, channel TEXT);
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

  const polls = initPolls({
    db,
    isFriend: (a, b) => Boolean(db.prepare("SELECT 1 FROM friends WHERE status='accepted' AND ((a=? AND b=?) OR (a=? AND b=?))").get(a, b, b, a)),
    isMember: (g, u) => Boolean(db.prepare('SELECT 1 FROM group_members WHERE grp=? AND uid=?').get(g, u)),
    canAccessChannel: (cid, uid) => cid === 'ch1' && (uid === 1 || uid === 2),
    push: (uid, ev) => events.push({ target: `u:${uid}`, ev }),
    pushGroup: (gid, ev) => events.push({ target: `g:${gid}`, ev }),
    pushChannel: (cid, ev) => events.push({ target: `c:${cid}`, ev }),
  });

  return { db, polls, events, alice, bob, charlie };
}

test('single-choice poll: create, vote switch, toggle off, close, and WS events', async () => {
  const { db, polls, events, alice, bob, charlie } = createFixture();
  const r = polls.routes;

  await assert.rejects(r['POST /api/polls'](alice, { question: 'Q', options: ['Only one'], group: 1 }), (e) => e[0] === 400);
  await assert.rejects(r['POST /api/polls'](charlie, { question: 'Q', options: ['A', 'B'], group: 1 }), (e) => e[0] === 404);

  const { poll } = await r['POST /api/polls'](alice, {
    question: 'What game tonight?',
    options: ['CS2', 'Dota 2', 'Minecraft'],
    group: 1,
  });
  assert.equal(poll.question, 'What game tonight?');
  assert.equal(poll.options.length, 3);
  assert.equal(poll.multi, false);
  assert.ok(poll.messageId > 0);
  assert.ok(events.some((e) => e.target === 'g:1' && e.ev.type === 'poll_created'));

  const [opt0, opt1] = poll.options;

  // Alice votes opt0
  const voteMatch = polls.match('POST', `/api/polls/${poll.id}/vote`);
  const v1 = await voteMatch.handler(alice, { optionId: opt0.id }, new URL(`http://x/api/polls/${poll.id}/vote`), voteMatch.params);
  assert.equal(v1.poll.totalVotes, 1);
  assert.equal(v1.poll.options[0].votes, 1);
  assert.equal(v1.poll.options[0].percent, 100);
  assert.deepEqual(v1.poll.myVotes, [opt0.id]);

  // Alice switches vote to opt1 (single-choice replaces previous vote)
  const v2 = await voteMatch.handler(alice, { optionId: opt1.id }, new URL(`http://x/api/polls/${poll.id}/vote`), voteMatch.params);
  assert.equal(v2.poll.totalVotes, 1);
  assert.equal(v2.poll.options[0].votes, 0);
  assert.equal(v2.poll.options[1].votes, 1);

  // Bob votes opt0
  const v3 = await voteMatch.handler(bob, { optionId: opt0.id }, new URL(`http://x/api/polls/${poll.id}/vote`), voteMatch.params);
  assert.equal(v3.poll.totalVotes, 2);
  assert.equal(v3.poll.totalVoters, 2);
  assert.equal(v3.poll.options[0].percent, 50);
  assert.equal(v3.poll.options[1].percent, 50);

  // Bob toggles off opt0
  const v4 = await voteMatch.handler(bob, { optionId: opt0.id }, new URL(`http://x/api/polls/${poll.id}/vote`), voteMatch.params);
  assert.equal(v4.poll.totalVotes, 1);

  // Stranger cannot view or vote
  const getMatch = polls.match('GET', `/api/polls/${poll.id}`);
  await assert.rejects(getMatch.handler(charlie, {}, new URL(`http://x/api/polls/${poll.id}`), getMatch.params), (e) => e[0] === 404);
  await assert.rejects(voteMatch.handler(charlie, { optionId: opt0.id }, new URL(`http://x/api/polls/${poll.id}/vote`), voteMatch.params), (e) => e[0] === 404);

  // Only creator can close
  const closeMatch = polls.match('POST', `/api/polls/${poll.id}/close`);
  await assert.rejects(closeMatch.handler(bob, {}, new URL(`http://x/api/polls/${poll.id}/close`), closeMatch.params), (e) => e[0] === 403);
  const closed = await closeMatch.handler(alice, {}, new URL(`http://x/api/polls/${poll.id}/close`), closeMatch.params);
  assert.equal(closed.poll.closed, true);
  assert.ok(events.some((e) => e.ev.type === 'poll_closed'));

  // Voting after close rejected
  await assert.rejects(voteMatch.handler(bob, { optionId: opt0.id }, new URL(`http://x/api/polls/${poll.id}/vote`), voteMatch.params), (e) => e[0] === 400);

  // Hydration helper
  const byMsg = polls.getPollByMessage(poll.messageId, alice.id);
  assert.equal(byMsg.id, poll.id);
  assert.equal(byMsg.closed, true);
  db.close();
});

test('multi-choice poll and expiry enforcement', async () => {
  const { db, polls, alice, bob } = createFixture();
  const r = polls.routes;

  const { poll } = await r['POST /api/polls'](alice, {
    question: 'Pick toppings',
    options: ['Cheese', 'Pepperoni', 'Mushrooms'],
    multi: true,
    expiresInSec: 3600,
    channel: 'ch1',
  });
  assert.equal(poll.multi, true);
  assert.ok(poll.expiresAt > Date.now());

  const [o0, o1] = poll.options;
  await r['POST /api/polls/:id/vote'](bob, { optionId: o0.id }, null, { id: poll.id });
  const res = await r['POST /api/polls/:id/vote'](bob, { optionId: o1.id }, null, { id: poll.id });
  assert.equal(res.poll.totalVotes, 2);
  assert.equal(res.poll.totalVoters, 1);
  assert.equal(res.poll.myVotes.length, 2);

  // Simulate expiration
  db.prepare('UPDATE polls SET expires_at = ? WHERE id = ?').run(Date.now() - 1000, poll.id);
  const fetched = await r['GET /api/polls/:id'](alice, {}, null, { id: poll.id });
  assert.equal(fetched.poll.closed, true);
  await assert.rejects(r['POST /api/polls/:id/vote'](alice, { optionId: o0.id }, null, { id: poll.id }), (e) => e[0] === 400);
  db.close();
});
