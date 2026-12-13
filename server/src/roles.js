import crypto from 'node:crypto';

export const PERMS = Object.freeze({
  ADMIN: 1 << 0,
  MANAGE_SERVER: 1 << 1,
  MANAGE_CHANNELS: 1 << 2,
  MANAGE_ROLES: 1 << 3,
  MANAGE_MESSAGES: 1 << 4,
  KICK_MEMBERS: 1 << 5,
  BAN_MEMBERS: 1 << 6,
  CREATE_INVITE: 1 << 7,
  PIN_MESSAGES: 1 << 8,
  SEND_MESSAGES: 1 << 9,
  MANAGE_THREADS: 1 << 10,
  MUTE_MEMBERS: 1 << 11,
});

export const ALL_PERMS = Object.values(PERMS).reduce((acc, bit) => acc | bit, 0);
export const DEFAULT_PERMS = PERMS.SEND_MESSAGES | PERMS.CREATE_INVITE;

const MAX_ROLES = 100;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function compileRoutes(routeMap) {
  const compiled = Object.entries(routeMap).map(([key, handler]) => {
    const space = key.indexOf(' ');
    const method = key.slice(0, space);
    const pattern = key.slice(space + 1);
    const names = [];
    const regexStr = '^' + pattern.replace(/:([A-Za-z0-9_]+)/g, (_, name) => {
      names.push(name);
      return '([^/]+)';
    }) + '$';
    return { method, regex: new RegExp(regexStr), names, handler };
  });
  return function match(method, pathname) {
    for (const r of compiled) {
      if (r.method !== method) continue;
      const m = r.regex.exec(pathname);
      if (!m) continue;
      const params = {};
      for (let i = 0; i < r.names.length; i++) params[r.names[i]] = decodeURIComponent(m[i + 1]);
      return (me, body, url) => r.handler(me, body, url, params);
    }
    return null;
  };
}

function roleOut(row) {
  if (!row) return null;
  return {
    id: row.id,
    serverId: row.server_id,
    name: row.name,
    color: row.color || '',
    permissions: Number(row.permissions) || 0,
    hoist: Boolean(row.hoist),
    position: Number(row.position) || 0,
    isDefault: Boolean(row.is_default),
    created: row.created,
  };
}

export function initRoles({ db, push, pushServer, isMember, getServer, audit } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS server_roles (
      id TEXT PRIMARY KEY,
      server_id TEXT NOT NULL,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '',
      permissions INTEGER NOT NULL DEFAULT 0,
      hoist INTEGER NOT NULL DEFAULT 0,
      position INTEGER NOT NULL DEFAULT 0,
      is_default INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS server_roles_server ON server_roles (server_id, position);
    CREATE TABLE IF NOT EXISTS server_member_roles (
      server_id TEXT NOT NULL,
      uid INTEGER NOT NULL,
      role_id TEXT NOT NULL,
      PRIMARY KEY (server_id, uid, role_id)
    );
    CREATE INDEX IF NOT EXISTS server_member_roles_member ON server_member_roles (server_id, uid);
    CREATE INDEX IF NOT EXISTS server_member_roles_role ON server_member_roles (role_id);
  `);

  const q = {
    listByServer: db.prepare('SELECT * FROM server_roles WHERE server_id = ? ORDER BY position DESC, created ASC'),
    getById: db.prepare('SELECT * FROM server_roles WHERE id = ? AND server_id = ?'),
    getDefault: db.prepare('SELECT * FROM server_roles WHERE server_id = ? AND is_default = 1'),
    countByServer: db.prepare('SELECT COUNT(*) AS n FROM server_roles WHERE server_id = ?'),
    maxPos: db.prepare('SELECT COALESCE(MAX(position), 0) AS p FROM server_roles WHERE server_id = ?'),
    insertRole: db.prepare(
      'INSERT INTO server_roles (id, server_id, name, color, permissions, hoist, position, is_default, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ),
    updateRole: db.prepare(
      'UPDATE server_roles SET name = ?, color = ?, permissions = ?, hoist = ?, position = ? WHERE id = ? AND server_id = ?'
    ),
    deleteRole: db.prepare('DELETE FROM server_roles WHERE id = ? AND server_id = ?'),
    deleteRoleAssignments: db.prepare('DELETE FROM server_member_roles WHERE role_id = ?'),
    deleteServerRoles: db.prepare('DELETE FROM server_roles WHERE server_id = ?'),
    deleteServerMemberRoles: db.prepare('DELETE FROM server_member_roles WHERE server_id = ?'),
    deleteMemberRoles: db.prepare('DELETE FROM server_member_roles WHERE server_id = ? AND uid = ?'),
    insertMemberRole: db.prepare('INSERT OR IGNORE INTO server_member_roles (server_id, uid, role_id) VALUES (?, ?, ?)'),
    memberAssignedRoles: db.prepare(`
      SELECT r.* FROM server_member_roles mr
      JOIN server_roles r ON r.id = mr.role_id AND r.server_id = mr.server_id
      WHERE mr.server_id = ? AND mr.uid = ?
      ORDER BY r.position DESC, r.created ASC
    `),
    memberRoleIds: db.prepare('SELECT role_id FROM server_member_roles WHERE server_id = ? AND uid = ?'),
  };

  const hasTable = (name) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));

  const resolveServer = (serverId) => {
    if (getServer) return getServer(serverId);
    if (!hasTable('servers')) return null;
    return db.prepare('SELECT * FROM servers WHERE id = ?').get(serverId) || null;
  };

  const resolveIsMember = (serverId, uid) => {
    if (isMember) return Boolean(isMember(serverId, uid));
    if (hasTable('server_members')) {
      return Boolean(db.prepare('SELECT 1 FROM server_members WHERE server_id = ? AND uid = ?').get(serverId, uid));
    }
    const srv = resolveServer(serverId);
    return Boolean(srv && srv.owner === uid);
  };

  const broadcast = (serverId, payload) => {
    if (pushServer) {
      pushServer(serverId, payload);
      return;
    }
    if (push && hasTable('server_members')) {
      const members = db.prepare('SELECT uid FROM server_members WHERE server_id = ?').all(serverId);
      for (const m of members) push(m.uid, payload);
    }
  };

  const logAudit = (serverId, actor, action, target, details) => {
    if (audit) audit(serverId, actor, action, target, details);
  };

  function ensureDefaultRole(serverId) {
    const sid = String(serverId || '');
    if (!sid) throw [400, 'Invalid serverId'];
    let row = q.getDefault.get(sid);
    if (!row) {
      const id = 'role_' + crypto.randomBytes(8).toString('hex');
      q.insertRole.run(id, sid, '@everyone', '', DEFAULT_PERMS, 0, 0, 1, Date.now());
      row = q.getDefault.get(sid);
    }
    return roleOut(row);
  }

  function listRoles(serverId) {
    ensureDefaultRole(serverId);
    return q.listByServer.all(serverId).map(roleOut);
  }

  function getMemberRoleIds(serverId, uid) {
    return q.memberRoleIds.all(serverId, uid).map((r) => r.role_id);
  }

  function getMemberRoles(serverId, uid) {
    const srv = resolveServer(serverId);
    if (!srv && !resolveIsMember(serverId, uid)) return [];
    const member = resolveIsMember(serverId, uid) || srv?.owner === uid;
    if (!member) return [];
    const def = ensureDefaultRole(serverId);
    const assigned = q.memberAssignedRoles.all(serverId, uid).map(roleOut);
    if (!assigned.some((r) => r.id === def.id)) assigned.push(def);
    return assigned;
  }

  function getPermissions(serverId, uid) {
    const srv = resolveServer(serverId);
    if (srv && srv.owner === uid) return ALL_PERMS;
    if (!resolveIsMember(serverId, uid)) return 0;
    const def = ensureDefaultRole(serverId);
    let bits = def.permissions;
    for (const r of q.memberAssignedRoles.all(serverId, uid)) {
      bits |= Number(r.permissions) || 0;
    }
    if ((bits & PERMS.ADMIN) !== 0) return ALL_PERMS;
    return bits & ALL_PERMS;
  }

  function can(serverId, uid, perm) {
    const srv = resolveServer(serverId);
    if (srv && srv.owner === uid) return true;
    if (!resolveIsMember(serverId, uid)) return false;
    if (!perm) return true;
    const bits = getPermissions(serverId, uid);
    return (bits & PERMS.ADMIN) !== 0 || (bits & perm) === perm;
  }

  function deleteServerRoles(serverId) {
    q.deleteServerMemberRoles.run(serverId);
    q.deleteServerRoles.run(serverId);
  }

  function removeMemberRoles(serverId, uid) {
    q.deleteMemberRoles.run(serverId, uid);
  }

  function requireMember(serverId, uid) {
    const srv = resolveServer(serverId);
    if (!srv && !resolveIsMember(serverId, uid)) throw [404, 'Server not found'];
    if (!resolveIsMember(serverId, uid) && srv?.owner !== uid) throw [404, 'Server not found'];
  }

  function requireManageRoles(serverId, uid) {
    requireMember(serverId, uid);
    if (!can(serverId, uid, PERMS.MANAGE_ROLES)) throw [403, 'Missing MANAGE_ROLES permission'];
  }

  function parseColor(val) {
    if (val === undefined || val === null || val === '') return '';
    const s = String(val).trim();
    if (!s) return '';
    if (!HEX_COLOR.test(s)) throw [400, 'Color must be a hex string like #5865F2'];
    return s;
  }

  function parsePerms(val, fallback = 0) {
    if (val === undefined || val === null) return fallback;
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) throw [400, 'Invalid permissions bitmask'];
    return n & ALL_PERMS;
  }

  const routes = {
    'GET /api/servers/:id/roles': async (me, _b, _url, params) => {
      const serverId = params.id;
      requireMember(serverId, me.id);
      return { roles: listRoles(serverId) };
    },

    'POST /api/servers/:id/roles': async (me, b, _url, params) => {
      const serverId = params.id;
      requireManageRoles(serverId, me.id);
      ensureDefaultRole(serverId);
      const name = String(b?.name ?? '').trim().slice(0, 64);
      if (!name) throw [400, 'Role name is required'];
      if (q.countByServer.get(serverId).n >= MAX_ROLES) throw [400, `Maximum ${MAX_ROLES} roles per server`];
      const color = parseColor(b?.color);
      const permissions = parsePerms(b?.permissions, 0);
      const hoist = b?.hoist ? 1 : 0;
      const defaultPos = Math.max(1, (q.maxPos.get(serverId).p || 0) + 1);
      const position = b?.position !== undefined && Number.isInteger(Number(b.position))
        ? Math.max(1, Number(b.position))
        : defaultPos;
      const id = 'role_' + crypto.randomBytes(8).toString('hex');
      q.insertRole.run(id, serverId, name, color, permissions, hoist, position, 0, Date.now());
      const role = roleOut(q.getById.get(id, serverId));
      logAudit(serverId, me.id, 'role_create', id, { name, permissions });
      broadcast(serverId, { type: 'role_updated', serverId, action: 'created', role });
      return { role };
    },

    'PATCH /api/servers/:id/roles/:roleId': async (me, b, _url, params) => {
      const serverId = params.id;
      const roleId = params.roleId;
      requireManageRoles(serverId, me.id);
      const existing = q.getById.get(roleId, serverId);
      if (!existing) throw [404, 'Role not found'];
      const isDef = Boolean(existing.is_default);
      let name = existing.name;
      if (!isDef && b?.name !== undefined) {
        name = String(b.name).trim().slice(0, 64);
        if (!name) throw [400, 'Role name cannot be empty'];
      }
      const color = !isDef && b?.color !== undefined ? parseColor(b.color) : existing.color;
      const permissions = b?.permissions !== undefined ? parsePerms(b.permissions, existing.permissions) : existing.permissions;
      const hoist = !isDef && b?.hoist !== undefined ? (b.hoist ? 1 : 0) : existing.hoist;
      const position = !isDef && b?.position !== undefined && Number.isInteger(Number(b.position))
        ? Math.max(1, Number(b.position))
        : existing.position;
      q.updateRole.run(name, color, permissions, hoist, position, roleId, serverId);
      const role = roleOut(q.getById.get(roleId, serverId));
      logAudit(serverId, me.id, 'role_update', roleId, { name, permissions });
      broadcast(serverId, { type: 'role_updated', serverId, action: 'updated', role });
      return { role };
    },

    'DELETE /api/servers/:id/roles/:roleId': async (me, _b, _url, params) => {
      const serverId = params.id;
      const roleId = params.roleId;
      requireManageRoles(serverId, me.id);
      const existing = q.getById.get(roleId, serverId);
      if (!existing) throw [404, 'Role not found'];
      if (existing.is_default) throw [400, 'Cannot delete the default @everyone role'];
      q.deleteRoleAssignments.run(roleId);
      q.deleteRole.run(roleId, serverId);
      logAudit(serverId, me.id, 'role_delete', roleId, { name: existing.name });
      broadcast(serverId, { type: 'role_updated', serverId, action: 'deleted', roleId });
      return { ok: true };
    },

    'POST /api/servers/:id/members/:user/roles': async (me, b, _url, params) => {
      const serverId = params.id;
      const targetUid = Number(params.user);
      requireManageRoles(serverId, me.id);
      if (!Number.isSafeInteger(targetUid) || targetUid <= 0) throw [400, 'Invalid user id'];
      if (!resolveIsMember(serverId, targetUid)) throw [404, 'Member not found'];
      if (!Array.isArray(b?.roleIds)) throw [400, 'roleIds must be an array'];
      const uniqueIds = [...new Set(b.roleIds.map((x) => String(x)))];
      for (const rid of uniqueIds) {
        const r = q.getById.get(rid, serverId);
        if (!r || r.is_default) throw [400, `Invalid role id: ${rid}`];
      }
      db.exec('BEGIN');
      try {
        q.deleteMemberRoles.run(serverId, targetUid);
        for (const rid of uniqueIds) q.insertMemberRole.run(serverId, targetUid, rid);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      logAudit(serverId, me.id, 'member_roles_update', String(targetUid), { roleIds: uniqueIds });
      broadcast(serverId, { type: 'role_updated', serverId, action: 'member_roles', userId: targetUid, roleIds: uniqueIds });
      return { ok: true, roleIds: uniqueIds };
    },
  };

  const match = compileRoutes(routes);
  async function handle(method, pathname, me, body, url) {
    const fn = match(method, pathname);
    if (!fn) return { matched: false };
    return { matched: true, result: await fn(me, body, url) };
  }

  return {
    PERMS,
    routes,
    match,
    handle,
    can,
    getPermissions,
    getMemberRoles,
    getMemberRoleIds,
    ensureDefaultRole,
    listRoles,
    deleteServerRoles,
    removeMemberRoles,
  };
}
