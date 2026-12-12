import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initRoles, PERMS } from '../src/roles.js';
import { initServers } from '../src/servers.js';
import { initInvites } from '../src/invites.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, owner INTEGER NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE group_members (grp INTEGER NOT NULL, uid INTEGER NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (grp, uid));
    INSERT INTO users (id, username, created) VALUES (1, 'alice', 1000), (2, 'bob', 1001), (3, 'charlie', 1002);
    INSERT INTO groups (id, name, owner, created) VALUES (10, 'Friends Chat', 1, 1000);
    INSERT INTO group_members (grp, uid, joined) VALUES (10, 1, 1000);
  `);
  const events = [];
  const push = (uid, ev) => events.push({ uid, ev });
  const roles = initRoles({ db, push });
  const servers = initServers({ db, push, roles });
  const invites = initInvites({ db, servers, roles, push, maxGroup: 2 });

  const call = async (method, urlStr, me, body = {}) => {
    const url = new URL(urlStr, 'http://x');
    const fn = invites.match(method, url.pathname) || servers.match(method, url.pathname) || roles.match(method, url.pathname);
    assert.ok(fn, `No route matched ${method} ${url.pathname}`);
    return fn(me, body, url);
  };

  return { db, roles, servers, invites, events, call };
}

test('server invite create, list, preview, join, maxUses, ban check, and revoke', async () => {
  const { db, servers, roles, call } = setup();
  const alice = { id: 1 }, bob = { id: 2 }, charlie = { id: 3 };

  const { server } = await call('POST', '/api/servers', alice, { name: 'Invite Guild' });

  // Non-member cannot create invite
  await assert.rejects(call('POST', '/api/invites', bob, { serverId: server.id }), (e) => e[0] === 404);

  // Create single-use invite
  const { invite } = await call('POST', '/api/invites', alice, { serverId: server.id, maxUses: 1, expiresInSec: 3600 });
  assert.equal(invite.serverId, server.id);
  assert.equal(invite.maxUses, 1);
  assert.equal(invite.uses, 0);
  assert.ok(invite.code.length >= 6);

  // List invites
  const { invites: list } = await call('GET', `/api/invites?serverId=${server.id}`, alice);
  assert.equal(list.length, 1);
  assert.equal(list[0].code, invite.code);

  // Preview invite
  const preview = await call('GET', `/api/invites/${invite.code}`, bob);
  assert.equal(preview.server.name, 'Invite Guild');
  assert.equal(preview.server.memberCount, 1);

  // Bob joins via invite
  const joined = await call('POST', `/api/invites/${invite.code}/join`, bob);
  assert.equal(joined.ok, true);
  assert.equal(joined.server.memberCount, 2);
  assert.equal(servers.isMember(server.id, bob.id), true);

  // Invite is now exhausted (maxUses = 1) -> 410 Gone
  await assert.rejects(call('GET', `/api/invites/${invite.code}`, charlie), (e) => e[0] === 410);
  await assert.rejects(call('POST', `/api/invites/${invite.code}/join`, charlie), (e) => e[0] === 410);

  // Unlimited invite + ban check
  const { invite: inv2 } = await call('POST', '/api/invites', alice, { serverId: server.id });
  await call('POST', `/api/servers/${server.id}/ban`, alice, { user: charlie.id, reason: 'No' });
  await assert.rejects(call('POST', `/api/invites/${inv2.code}/join`, charlie), (e) => e[0] === 403);

  // Joining when already a member is idempotent and does not increment uses
  await call('POST', `/api/invites/${inv2.code}/join`, bob);
  const { invite: after } = await call('GET', `/api/invites/${inv2.code}`, alice);
  assert.equal(after.uses, 0);

  // Bob cannot revoke Alice's invite without MANAGE_SERVER
  await assert.rejects(call('DELETE', `/api/invites/${inv2.code}`, bob), (e) => e[0] === 403);
  // Alice revokes it
  await call('DELETE', `/api/invites/${inv2.code}`, alice);
  await assert.rejects(call('GET', `/api/invites/${inv2.code}`, bob), (e) => e[0] === 404);

  // Revoking CREATE_INVITE on @everyone blocks Bob from creating invites
  const everyone = roles.ensureDefaultRole(server.id);
  await call('PATCH', `/api/servers/${server.id}/roles/${everyone.id}`, alice, { permissions: PERMS.SEND_MESSAGES });
  await assert.rejects(call('POST', '/api/invites', bob, { serverId: server.id }), (e) => e[0] === 403);

  db.close();
});

test('group invite create, preview, join, maxGroup enforcement, expiry, and revoke', async () => {
  const { db, call } = setup();
  const alice = { id: 1 }, bob = { id: 2 }, charlie = { id: 3 };

  // Create group invite
  const { invite } = await call('POST', '/api/invites', alice, { groupId: 10 });
  assert.equal(invite.groupId, 10);

  const { invites: list } = await call('GET', '/api/invites?groupId=10', alice);
  assert.equal(list.length, 1);

  const preview = await call('GET', `/api/invites/${invite.code}`, bob);
  assert.equal(preview.group.name, 'Friends Chat');
  assert.equal(preview.group.memberCount, 1);

  // Bob joins -> group now has 2/2 members
  const joined = await call('POST', `/api/invites/${invite.code}/join`, bob);
  assert.equal(joined.ok, true);
  assert.equal(joined.group.memberCount, 2);

  // Charlie cannot join because maxGroup = 2
  await assert.rejects(call('POST', `/api/invites/${invite.code}/join`, charlie), (e) => e[0] === 400);

  // Expired invite returns 410
  const { invite: expInv } = await call('POST', '/api/invites', alice, { groupId: 10, expiresInSec: 1 });
  db.prepare('UPDATE invites SET expires_at = ? WHERE code = ?').run(Date.now() - 1000, expInv.code);
  await assert.rejects(call('GET', `/api/invites/${expInv.code}`, charlie), (e) => e[0] === 410);

  // Revoke group invite
  await call('DELETE', `/api/invites/${invite.code}`, alice);
  await assert.rejects(call('GET', `/api/invites/${invite.code}`, bob), (e) => e[0] === 404);

  db.close();
});
