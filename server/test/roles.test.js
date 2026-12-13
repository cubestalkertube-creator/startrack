import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initRoles, PERMS } from '../src/roles.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE servers (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner INTEGER NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE server_members (server_id TEXT NOT NULL, uid INTEGER NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (server_id, uid));
    INSERT INTO servers VALUES ('srv1', 'Test Guild', 1, 1000);
    INSERT INTO server_members VALUES ('srv1', 1, 1000), ('srv1', 2, 1001), ('srv1', 3, 1002);
  `);
  const events = [];
  const roles = initRoles({
    db,
    push: (uid, ev) => events.push({ uid, ev }),
  });
  return { db, roles, events };
}

test('PERMS exports all 12 distinct bitmask flags', () => {
  const expected = [
    'ADMIN', 'MANAGE_SERVER', 'MANAGE_CHANNELS', 'MANAGE_ROLES',
    'MANAGE_MESSAGES', 'KICK_MEMBERS', 'BAN_MEMBERS', 'CREATE_INVITE',
    'PIN_MESSAGES', 'SEND_MESSAGES', 'MANAGE_THREADS', 'MUTE_MEMBERS',
  ];
  assert.deepEqual(Object.keys(PERMS), expected);
  const seen = new Set();
  for (const key of expected) {
    const bit = PERMS[key];
    assert.equal(Number.isInteger(bit) && bit > 0 && (bit & (bit - 1)) === 0, true, `${key} should be a power of 2`);
    assert.equal(seen.has(bit), false, `${key} bit must be unique`);
    seen.add(bit);
  }
});

test('default @everyone role auto-creates with SEND_MESSAGES | CREATE_INVITE; owner always has all perms', async () => {
  const { db, roles } = setup();
  const def = roles.ensureDefaultRole('srv1');
  assert.equal(def.name, '@everyone');
  assert.equal(def.isDefault, true);
  assert.equal(def.permissions, PERMS.SEND_MESSAGES | PERMS.CREATE_INVITE);

  // Calling ensureDefaultRole again is idempotent
  const def2 = roles.ensureDefaultRole('srv1');
  assert.equal(def2.id, def.id);

  // Owner (uid 1) has every perm
  for (const bit of Object.values(PERMS)) {
    assert.equal(roles.can('srv1', 1, bit), true);
  }

  // Regular member (uid 2) has default perms only
  assert.equal(roles.can('srv1', 2, PERMS.SEND_MESSAGES), true);
  assert.equal(roles.can('srv1', 2, PERMS.CREATE_INVITE), true);
  assert.equal(roles.can('srv1', 2, PERMS.MANAGE_ROLES), false);
  assert.equal(roles.can('srv1', 2, PERMS.KICK_MEMBERS), false);

  // Non-member (uid 99) has no perms
  assert.equal(roles.can('srv1', 99, PERMS.SEND_MESSAGES), false);
  assert.deepEqual(roles.getMemberRoles('srv1', 99), []);

  db.close();
});

test('role CRUD, assignment, ADMIN override, and WS role_updated events', async () => {
  const { db, roles, events } = setup();
  const owner = { id: 1 }, mod = { id: 2 }, member = { id: 3 }, outsider = { id: 99 };

  const call = async (method, path, me, body = {}) => {
    const fn = roles.match(method, path);
    assert.ok(fn, `route should match ${method} ${path}`);
    return fn(me, body, new URL('http://x' + path));
  };

  // Outsider cannot list roles
  await assert.rejects(call('GET', '/api/servers/srv1/roles', outsider), (e) => e[0] === 404);
  // Regular member cannot create roles
  await assert.rejects(call('POST', '/api/servers/srv1/roles', mod, { name: 'Mod' }), (e) => e[0] === 403);

  // Owner creates Moderator role
  const { role: modRole } = await call('POST', '/api/servers/srv1/roles', owner, {
    name: 'Moderator',
    color: '#5865F2',
    permissions: PERMS.KICK_MEMBERS | PERMS.MANAGE_MESSAGES,
    hoist: true,
  });
  assert.equal(modRole.name, 'Moderator');
  assert.equal(modRole.color, '#5865F2');
  assert.equal(modRole.hoist, true);
  assert.equal(modRole.permissions, PERMS.KICK_MEMBERS | PERMS.MANAGE_MESSAGES);
  assert.ok(events.some((e) => e.ev.type === 'role_updated' && e.ev.action === 'created'));

  // Invalid color rejected
  await assert.rejects(
    call('POST', '/api/servers/srv1/roles', owner, { name: 'Bad', color: 'not-a-color' }),
    (e) => e[0] === 400
  );

  // Assign Moderator role to user 2
  const assigned = await call('POST', '/api/servers/srv1/members/2/roles', owner, { roleIds: [modRole.id] });
  assert.deepEqual(assigned, { ok: true, roleIds: [modRole.id] });
  assert.equal(roles.can('srv1', 2, PERMS.KICK_MEMBERS), true);
  assert.equal(roles.can('srv1', 2, PERMS.BAN_MEMBERS), false);
  assert.equal(roles.getMemberRoles('srv1', 2).length, 2); // Moderator + @everyone

  // Patch Moderator role to grant ADMIN -> user 2 now has every permission
  const { role: updated } = await call('PATCH', `/api/servers/srv1/roles/${modRole.id}`, owner, {
    permissions: PERMS.ADMIN,
    name: 'Admin',
  });
  assert.equal(updated.name, 'Admin');
  assert.equal(roles.can('srv1', 2, PERMS.BAN_MEMBERS), true);
  assert.equal(roles.can('srv1', 2, PERMS.MANAGE_ROLES), true);

  // Cannot delete @everyone role
  const { roles: allRoles } = await call('GET', '/api/servers/srv1/roles', member);
  const everyone = allRoles.find((r) => r.isDefault);
  assert.ok(everyone);
  await assert.rejects(call('DELETE', `/api/servers/srv1/roles/${everyone.id}`, owner), (e) => e[0] === 400);

  // Patching @everyone can revoke SEND_MESSAGES for regular members
  await call('PATCH', `/api/servers/srv1/roles/${everyone.id}`, owner, { permissions: 0 });
  assert.equal(roles.can('srv1', 3, PERMS.SEND_MESSAGES), false);
  assert.equal(roles.can('srv1', 2, PERMS.SEND_MESSAGES), true); // Admin still has it

  // Deleting Admin role strips user 2's permissions
  await call('DELETE', `/api/servers/srv1/roles/${modRole.id}`, owner);
  assert.equal(roles.can('srv1', 2, PERMS.BAN_MEMBERS), false);
  assert.equal(roles.getMemberRoles('srv1', 2).length, 1); // only @everyone left

  db.close();
});
