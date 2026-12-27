import crypto from 'node:crypto';
import { PERMS } from './roles.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const MAX_INVITES_PER_TARGET = 100;

function generateCode(len = 8) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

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

function inviteOut(row) {
  if (!row) return null;
  return {
    code: row.code,
    serverId: row.server_id || null,
    groupId: row.group_id != null ? Number(row.group_id) : null,
    creator: row.creator,
    maxUses: Number(row.max_uses) || 0,
    uses: Number(row.uses) || 0,
    expiresAt: row.expires_at != null ? Number(row.expires_at) : null,
    created: row.created,
  };
}

export function initInvites({
  db,
  servers,
  roles: rolesOpt,
  push = () => {},
  pushGroup,
  isGroupMember,
  getGroup,
  addGroupMember,
  groupView,
  maxGroup = 10,
} = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS invites (
      code TEXT PRIMARY KEY,
      server_id TEXT,
      group_id INTEGER,
      creator INTEGER NOT NULL,
      max_uses INTEGER NOT NULL DEFAULT 0,
      uses INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS invites_server ON invites (server_id);
    CREATE INDEX IF NOT EXISTS invites_group ON invites (group_id);
  `);

  const roles = rolesOpt || servers?.roles;

  const q = {
    getByCode: db.prepare('SELECT * FROM invites WHERE code = ?'),
    listByServer: db.prepare('SELECT * FROM invites WHERE server_id = ? ORDER BY created DESC'),
    listByGroup: db.prepare('SELECT * FROM invites WHERE group_id = ? ORDER BY created DESC'),
    countByServer: db.prepare('SELECT COUNT(*) AS n FROM invites WHERE server_id = ?'),
    countByGroup: db.prepare('SELECT COUNT(*) AS n FROM invites WHERE group_id = ?'),
    insert: db.prepare(
      'INSERT INTO invites (code, server_id, group_id, creator, max_uses, uses, expires_at, created) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
    ),
    incrementUses: db.prepare('UPDATE invites SET uses = uses + 1 WHERE code = ?'),
    deleteByCode: db.prepare('DELETE FROM invites WHERE code = ?'),
  };

  const hasTable = (name) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));

  const resolveGroup = (gid) => {
    if (getGroup) return getGroup(gid);
    if (!hasTable('groups')) return null;
    return db.prepare('SELECT * FROM groups WHERE id = ?').get(gid) || null;
  };

  const resolveIsGroupMember = (gid, uid) => {
    if (isGroupMember) return Boolean(isGroupMember(gid, uid));
    if (!hasTable('group_members')) return false;
    return Boolean(db.prepare('SELECT 1 FROM group_members WHERE grp = ? AND uid = ?').get(gid, uid));
  };

  const resolveGroupMemberCount = (gid) => {
    if (!hasTable('group_members')) return 0;
    return db.prepare('SELECT COUNT(*) AS n FROM group_members WHERE grp = ?').get(gid).n;
  };

  const resolveGroupView = (gid) => {
    const g = resolveGroup(gid);
    if (!g) return null;
    if (groupView) return groupView(g);
    const members = hasTable('group_members')
      ? db.prepare('SELECT uid FROM group_members WHERE grp = ? ORDER BY joined, uid').all(gid).map((r) => r.uid)
      : [];
    return { id: g.id, name: g.name, owner: g.owner, memberCount: members.length, members };
  };

  const notifyGroup = (gid, event) => {
    if (pushGroup) {
      pushGroup(gid, event);
      return;
    }
    if (hasTable('group_members')) {
      for (const r of db.prepare('SELECT uid FROM group_members WHERE grp = ?').all(gid)) {
        push(r.uid, event);
      }
    }
  };

  function validateActive(inv) {
    if (!inv) throw [404, 'Приглашение не найдено'];
    if (inv.expires_at != null && Date.now() >= inv.expires_at) throw [410, 'Срок действия приглашения истёк'];
    if (inv.max_uses > 0 && inv.uses >= inv.max_uses) throw [410, 'Лимит использований приглашения исчерпан'];
  }

  function isActive(inv) {
    if (inv.expires_at != null && Date.now() >= inv.expires_at) return false;
    if (inv.max_uses > 0 && inv.uses >= inv.max_uses) return false;
    return true;
  }

  const routes = {
    'POST /api/invites': async (me, b) => {
      const serverId = b?.serverId ? String(b.serverId) : null;
      const groupId = b?.groupId !== undefined && b?.groupId !== null && b?.groupId !== '' ? Number(b.groupId) : null;
      if ((serverId && groupId != null) || (!serverId && groupId == null)) {
        throw [400, 'Выберите один сервер или группу'];
      }

      if (serverId) {
        if (!servers?.isMember(serverId, me.id)) throw [404, 'Сервер не найден'];
        if (roles && !roles.can(serverId, me.id, PERMS.CREATE_INVITE)) {
          throw [403, 'Нет прав на создание приглашений'];
        }
        if (q.countByServer.get(serverId).n >= MAX_INVITES_PER_TARGET) {
          throw [400, `На сервере может быть не больше ${MAX_INVITES_PER_TARGET} приглашений`];
        }
      } else {
        if (!Number.isSafeInteger(groupId) || groupId <= 0) throw [400, 'Выберите группу'];
        if (!resolveGroup(groupId) || !resolveIsGroupMember(groupId, me.id)) throw [404, 'Группа не найдена'];
        if (q.countByGroup.get(groupId).n >= MAX_INVITES_PER_TARGET) {
          throw [400, `В группе может быть не больше ${MAX_INVITES_PER_TARGET} приглашений`];
        }
      }

      let maxUses = 0;
      if (b?.maxUses !== undefined && b?.maxUses !== null && b?.maxUses !== '') {
        maxUses = Number(b.maxUses);
        if (!Number.isInteger(maxUses) || maxUses < 0) throw [400, 'Укажите целое число использований'];
      }

      let expiresAt = null;
      if (b?.expiresInSec !== undefined && b?.expiresInSec !== null && b?.expiresInSec !== '') {
        const sec = Number(b.expiresInSec);
        if (!Number.isFinite(sec) || sec < 0) throw [400, 'Срок действия должен быть неотрицательным числом'];
        if (sec > 0) expiresAt = Date.now() + Math.floor(sec * 1000);
      }

      let code = generateCode(8);
      for (let attempt = 0; attempt < 5 && q.getByCode.get(code); attempt++) {
        code = generateCode(8);
      }
      const now = Date.now();
      q.insert.run(code, serverId, groupId, me.id, maxUses, expiresAt, now);
      const invite = inviteOut(q.getByCode.get(code));
      if (serverId && servers?.recordAudit) {
        servers.recordAudit(serverId, me.id, 'invite_create', code, { maxUses, expiresAt });
      }
      return { invite };
    },

    'GET /api/invites': async (me, _b, url) => {
      const serverId = url?.searchParams?.get('serverId') || null;
      const groupParam = url?.searchParams?.get('groupId');
      const groupId = groupParam ? Number(groupParam) : null;
      if ((serverId && groupId != null) || (!serverId && groupId == null)) {
        throw [400, 'Выберите один сервер или группу'];
      }

      if (serverId) {
        if (!servers?.isMember(serverId, me.id)) throw [404, 'Сервер не найден'];
        if (roles && !roles.can(serverId, me.id, PERMS.CREATE_INVITE) && !roles.can(serverId, me.id, PERMS.MANAGE_SERVER)) {
          throw [403, 'Нет прав на просмотр приглашений'];
        }
        const invites = q.listByServer.all(serverId).filter(isActive).map(inviteOut);
        return { invites };
      }

      if (!Number.isSafeInteger(groupId) || groupId <= 0) throw [400, 'Выберите группу'];
      if (!resolveGroup(groupId) || !resolveIsGroupMember(groupId, me.id)) throw [404, 'Группа не найдена'];
      const invites = q.listByGroup.all(groupId).filter(isActive).map(inviteOut);
      return { invites };
    },

    'GET /api/invites/:code': async (_me, _b, _url, params) => {
      const inv = q.getByCode.get(params.code);
      validateActive(inv);
      if (inv.server_id) {
        const srv = servers?.getServerView(inv.server_id);
        if (!srv) throw [404, 'Сервер не найден'];
        return {
          invite: inviteOut(inv),
          server: {
            id: srv.id,
            name: srv.name,
            icon: srv.icon,
            banner: srv.banner,
            description: srv.description,
            memberCount: srv.memberCount,
          },
        };
      }
      const g = resolveGroup(inv.group_id);
      if (!g) throw [404, 'Группа не найдена'];
      return {
        invite: inviteOut(inv),
        group: {
          id: g.id,
          name: g.name,
          memberCount: resolveGroupMemberCount(g.id),
        },
      };
    },

    'POST /api/invites/:code/join': async (me, _b, _url, params) => {
      const inv = q.getByCode.get(params.code);
      validateActive(inv);

      if (inv.server_id) {
        const { server, alreadyMember } = servers.addMember(inv.server_id, me.id);
        if (!alreadyMember) q.incrementUses.run(inv.code);
        return { ok: true, server };
      }

      const g = resolveGroup(inv.group_id);
      if (!g) throw [404, 'Группа не найдена'];
      if (resolveIsGroupMember(g.id, me.id)) {
        return { ok: true, group: resolveGroupView(g.id) };
      }
      if (resolveGroupMemberCount(g.id) >= maxGroup) {
        throw [400, `В группе уже ${maxGroup} участников`];
      }
      if (addGroupMember) {
        addGroupMember(g.id, me.id);
      } else if (hasTable('group_members')) {
        db.prepare('INSERT OR IGNORE INTO group_members (grp, uid, joined) VALUES (?, ?, ?)').run(g.id, me.id, Date.now());
      }
      q.incrementUses.run(inv.code);
      const group = resolveGroupView(g.id);
      notifyGroup(g.id, { type: 'group', group });
      return { ok: true, group };
    },

    'DELETE /api/invites/:code': async (me, _b, _url, params) => {
      const inv = q.getByCode.get(params.code);
      if (!inv) throw [404, 'Приглашение не найдено'];
      if (inv.server_id) {
        if (!servers?.isMember(inv.server_id, me.id)) throw [404, 'Приглашение не найдено'];
        const canManage = roles ? roles.can(inv.server_id, me.id, PERMS.MANAGE_SERVER) : false;
        if (inv.creator !== me.id && !canManage) throw [403, 'Нет прав на отзыв приглашения'];
        q.deleteByCode.run(inv.code);
        if (servers?.recordAudit) servers.recordAudit(inv.server_id, me.id, 'invite_delete', inv.code, null);
        return { ok: true };
      }
      const g = resolveGroup(inv.group_id);
      if (!g || !resolveIsGroupMember(g.id, me.id)) throw [404, 'Приглашение не найдено'];
      if (inv.creator !== me.id && g.owner !== me.id) throw [403, 'Нет прав на отзыв приглашения'];
      q.deleteByCode.run(inv.code);
      return { ok: true };
    },
  };

  const match = compileRoutes(routes);
  async function handle(method, pathname, me, body, url) {
    const fn = match(method, pathname);
    if (!fn) return { matched: false };
    return { matched: true, result: await fn(me, body, url) };
  }

  return { routes, match, handle };
}
