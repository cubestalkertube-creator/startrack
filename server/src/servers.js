import crypto from 'node:crypto';
import { PERMS, initRoles } from './roles.js';

const MAX_SERVERS_PER_USER = 100;
const MAX_CATEGORIES = 50;
const MAX_CHANNELS = 200;
const MAX_SLOWMODE = 21600; // 6 hours, matching Discord
const MAX_MSG_LEN = 4000;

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

function defaultPub(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    display: u.display || '',
    bio: u.bio || '',
    pronouns: u.pronouns || '',
    custom: u.custom || '',
    avatar: u.avatar || '',
    banner: u.banner || '',
    bcolor: u.bcolor || '',
    created: u.created,
    status: u.status || 'offline',
    online: Boolean(u.online),
  };
}

function catOut(row) {
  if (!row) return null;
  return {
    id: row.id,
    serverId: row.server_id,
    name: row.name,
    position: Number(row.position) || 0,
    created: row.created,
  };
}

function chanOut(row) {
  if (!row) return null;
  return {
    id: row.id,
    serverId: row.server_id,
    categoryId: row.category_id || null,
    name: row.name,
    type: row.type,
    topic: row.topic || '',
    position: Number(row.position) || 0,
    slowmode: Number(row.slowmode) || 0,
    room: row.type === 'voice' ? `ch_${row.id}` : null,
    created: row.created,
  };
}

export function initServers({ db, push = () => {}, pub = defaultPub, roles: rolesOpt, decorateMsg, decorateMany, findSent, onKickVoice, onDeleteFiles } = {}) {
  const addColumn = (table, col, type) => {
    const info = db.prepare(`PRAGMA table_info(${table})`).all();
    if (info.length && !info.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
    }
  };

  db.exec(`
    CREATE TABLE IF NOT EXISTS servers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '',
      banner TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      owner INTEGER NOT NULL,
      created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS server_images (
      server_id TEXT NOT NULL,
      slot TEXT NOT NULL,
      id TEXT UNIQUE NOT NULL,
      mime TEXT NOT NULL,
      data BLOB NOT NULL,
      PRIMARY KEY (server_id, slot)
    );
    CREATE TABLE IF NOT EXISTS server_members (
      server_id TEXT NOT NULL,
      uid INTEGER NOT NULL,
      nickname TEXT NOT NULL DEFAULT '',
      joined INTEGER NOT NULL,
      PRIMARY KEY (server_id, uid)
    );
    CREATE INDEX IF NOT EXISTS server_members_uid ON server_members (uid);
    CREATE TABLE IF NOT EXISTS server_categories (
      id TEXT PRIMARY KEY,
      server_id TEXT NOT NULL,
      name TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS server_categories_server ON server_categories (server_id, position);
    CREATE TABLE IF NOT EXISTS server_channels (
      id TEXT PRIMARY KEY,
      server_id TEXT NOT NULL,
      category_id TEXT,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'text',
      topic TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      slowmode INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS server_channels_server ON server_channels (server_id, position);
    CREATE TABLE IF NOT EXISTS server_bans (
      server_id TEXT NOT NULL,
      uid INTEGER NOT NULL,
      by_uid INTEGER NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      created INTEGER NOT NULL,
      PRIMARY KEY (server_id, uid)
    );
    CREATE TABLE IF NOT EXISTS server_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id TEXT NOT NULL,
      actor INTEGER NOT NULL,
      action TEXT NOT NULL,
      target TEXT,
      details TEXT,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS server_audit_server ON server_audit_log (server_id, id);
  `);

  // Guarded additive columns on existing messages/files tables
  addColumn('messages', 'channel', 'TEXT');
  addColumn('messages', 'reply', 'INTEGER');
  addColumn('messages', 'poll_id', 'TEXT');
  addColumn('messages', 'client_id', 'TEXT');
  addColumn('messages', 'album', 'TEXT');
  addColumn('files', 'channel', 'TEXT');

  const hasTable = (name) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
  if (hasTable('messages')) {
    db.exec('CREATE INDEX IF NOT EXISTS messages_channel ON messages (channel, id)');
  }

  const q = {
    getServer: db.prepare('SELECT * FROM servers WHERE id = ?'),
    serversOf: db.prepare(`
      SELECT s.* FROM servers s
      JOIN server_members m ON m.server_id = s.id
      WHERE m.uid = ?
      ORDER BY m.joined ASC, s.created ASC
    `),
    countUserServers: db.prepare('SELECT COUNT(*) AS n FROM server_members WHERE uid = ?'),
    insertServer: db.prepare('INSERT INTO servers (id, name, icon, banner, description, owner, created) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    updateServer: db.prepare('UPDATE servers SET name = ?, icon = ?, banner = ?, description = ? WHERE id = ?'),
    deleteServer: db.prepare('DELETE FROM servers WHERE id = ?'),

    isMember: db.prepare('SELECT 1 FROM server_members WHERE server_id = ? AND uid = ?'),
    memberIds: db.prepare('SELECT uid FROM server_members WHERE server_id = ?'),
    memberCount: db.prepare('SELECT COUNT(*) AS n FROM server_members WHERE server_id = ?'),
    insertMember: db.prepare('INSERT OR IGNORE INTO server_members (server_id, uid, nickname, joined) VALUES (?, ?, ?, ?)'),
    deleteMember: db.prepare('DELETE FROM server_members WHERE server_id = ? AND uid = ?'),
    deleteAllMembers: db.prepare('DELETE FROM server_members WHERE server_id = ?'),

    categoriesOf: db.prepare('SELECT * FROM server_categories WHERE server_id = ? ORDER BY position ASC, created ASC'),
    getCategory: db.prepare('SELECT * FROM server_categories WHERE id = ?'),
    countCategories: db.prepare('SELECT COUNT(*) AS n FROM server_categories WHERE server_id = ?'),
    maxCatPos: db.prepare('SELECT COALESCE(MAX(position), -1) AS p FROM server_categories WHERE server_id = ?'),
    insertCategory: db.prepare('INSERT INTO server_categories (id, server_id, name, position, created) VALUES (?, ?, ?, ?, ?)'),
    updateCategory: db.prepare('UPDATE server_categories SET name = ?, position = ? WHERE id = ?'),
    deleteCategory: db.prepare('DELETE FROM server_categories WHERE id = ?'),
    deleteServerCategories: db.prepare('DELETE FROM server_categories WHERE server_id = ?'),
    clearChannelCategory: db.prepare('UPDATE server_channels SET category_id = NULL WHERE category_id = ?'),

    channelsOf: db.prepare('SELECT * FROM server_channels WHERE server_id = ? ORDER BY position ASC, created ASC'),
    getChannel: db.prepare('SELECT * FROM server_channels WHERE id = ?'),
    countChannels: db.prepare('SELECT COUNT(*) AS n FROM server_channels WHERE server_id = ?'),
    maxChanPos: db.prepare('SELECT COALESCE(MAX(position), -1) AS p FROM server_channels WHERE server_id = ?'),
    insertChannel: db.prepare(
      'INSERT INTO server_channels (id, server_id, category_id, name, type, topic, position, slowmode, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ),
    updateChannel: db.prepare(
      'UPDATE server_channels SET name = ?, topic = ?, category_id = ?, position = ?, slowmode = ? WHERE id = ?'
    ),
    deleteChannel: db.prepare('DELETE FROM server_channels WHERE id = ?'),
    deleteServerChannels: db.prepare('DELETE FROM server_channels WHERE server_id = ?'),

    isBanned: db.prepare('SELECT * FROM server_bans WHERE server_id = ? AND uid = ?'),
    listBans: db.prepare('SELECT * FROM server_bans WHERE server_id = ? ORDER BY created DESC'),
    upsertBan: db.prepare(
      'INSERT INTO server_bans (server_id, uid, by_uid, reason, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT(server_id, uid) DO UPDATE SET by_uid = excluded.by_uid, reason = excluded.reason, created = excluded.created'
    ),
    deleteBan: db.prepare('DELETE FROM server_bans WHERE server_id = ? AND uid = ?'),
    deleteServerBans: db.prepare('DELETE FROM server_bans WHERE server_id = ?'),

    insertAudit: db.prepare('INSERT INTO server_audit_log (server_id, actor, action, target, details, created) VALUES (?, ?, ?, ?, ?, ?)'),
    listAudit: db.prepare('SELECT * FROM server_audit_log WHERE server_id = ? ORDER BY id DESC LIMIT 100'),
    deleteServerAudit: db.prepare('DELETE FROM server_audit_log WHERE server_id = ?'),
  };

  // Voice channel presence: channelId -> Map<uid, state>
  const voiceStates = new Map();
  // Slowmode tracker: `${channelId}:${uid}` -> lastSentMs
  const slowmodeLast = new Map();
  const readImage = db.prepare('SELECT mime, data FROM server_images WHERE id = ?');
  const dropImage = db.prepare('DELETE FROM server_images WHERE server_id = ? AND slot = ?');
  const putImage = db.prepare('INSERT INTO server_images(server_id, slot, id, mime, data) VALUES (?, ?, ?, ?, ?)');

  // Keep images out of directory snapshots and WS events. Called inside the
  // same transaction as the server row so a failed change keeps both images.
  function saveImage(serverId, slot, raw, previous = '') {
    if (raw === undefined || raw === previous) return previous;
    const value = String(raw ?? '').trim();
    dropImage.run(serverId, slot);
    if (!value) return '';
    if (!value.startsWith('data:')) {
      // Older servers also accepted bare avatar filenames.
      if (value.length <= 256 && /^[\w.-]+\.(?:jpg|jpeg|png|gif|webp)$/i.test(value)) return value;
      throw [400, 'Загрузите изображение с устройства'];
    }
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/]+=*)$/i.exec(value);
    if (!match) throw [415, 'Поддерживаются изображения PNG, JPEG и WebP'];
    const mime = match[1].toLowerCase();
    const data = Buffer.from(match[2], 'base64');
    if (data.length > (slot === 'icon' ? 100_000 : 500_000)) throw [413, 'Изображение слишком большое'];
    const magic = { 'image/png': /^\x89PNG\r\n\x1a\n/, 'image/jpeg': /^\xff\xd8\xff/, 'image/webp': /^RIFF....WEBP/s };
    if (!magic[mime].test(data.subarray(0, 12).toString('latin1'))) throw [415, 'Не удалось прочитать изображение'];
    const imageId = crypto.randomBytes(16).toString('hex');
    putImage.run(serverId, slot, imageId, mime, data);
    return '/api/server-images/' + imageId;
  }

  function getServer(serverId) {
    return q.getServer.get(String(serverId || '')) || null;
  }

  function isMember(serverId, uid) {
    return Boolean(q.isMember.get(String(serverId || ''), uid));
  }

  function isBanned(serverId, uid) {
    return Boolean(q.isBanned.get(String(serverId || ''), uid));
  }

  function pushServer(serverId, payload) {
    for (const row of q.memberIds.all(serverId)) {
      push(row.uid, payload);
    }
  }

  function recordAudit(serverId, actor, action, target = null, details = null) {
    const serialized = details != null ? JSON.stringify(details) : null;
    q.insertAudit.run(serverId, actor, action, target != null ? String(target) : null, serialized, Date.now());
  }

  const roles = rolesOpt || initRoles({ db, pushServer, isMember, getServer, audit: recordAudit });

  function getVoiceStates(serverId) {
    const out = {};
    for (const ch of q.channelsOf.all(serverId)) {
      if (ch.type !== 'voice') continue;
      const map = voiceStates.get(ch.id);
      if (map && map.size > 0) {
        out[ch.id] = [...map.values()];
      }
    }
    return out;
  }

  function removeFromVoiceChannel(channelId, uid) {
    const map = voiceStates.get(channelId);
    if (!map || !map.has(uid)) return false;
    map.delete(uid);
    if (map.size === 0) voiceStates.delete(channelId);
    const ch = q.getChannel.get(channelId);
    if (ch) {
      pushServer(ch.server_id, {
        type: 'voice_channel_state',
        serverId: ch.server_id,
        channelId,
        room: `ch_${channelId}`,
        users: map.size ? [...map.values()] : [],
      });
    }
    return true;
  }

  function dropVoiceUser(uid, onlyServerId = null) {
    for (const [cid, map] of [...voiceStates.entries()]) {
      if (!map.has(uid)) continue;
      if (onlyServerId) {
        const ch = q.getChannel.get(cid);
        if (!ch || ch.server_id !== onlyServerId) continue;
      }
      removeFromVoiceChannel(cid, uid);
      if (onKickVoice) onKickVoice(`ch_${cid}`, uid);
    }
  }

  function setVoiceState(channelId, uid, state) {
    if (!state) {
      if (channelId) {
        removeFromVoiceChannel(String(channelId), uid);
      } else {
        dropVoiceUser(uid);
      }
      return [];
    }
    const ch = q.getChannel.get(String(channelId || ''));
    if (!ch || ch.type !== 'voice') throw [404, 'Голосовой канал не найден'];
    if (!isMember(ch.server_id, uid)) throw [403, 'Вы не состоите на этом сервере'];

    // Leave any other voice channel first
    for (const [cid, map] of [...voiceStates.entries()]) {
      if (cid !== ch.id && map.has(uid)) removeFromVoiceChannel(cid, uid);
    }

    if (!voiceStates.has(ch.id)) voiceStates.set(ch.id, new Map());
    const map = voiceStates.get(ch.id);
    const prev = map.get(uid);
    const entry = {
      userId: uid,
      channelId: ch.id,
      room: `ch_${ch.id}`,
      muted: Boolean(state.muted),
      deafened: Boolean(state.deafened),
      video: Boolean(state.video),
      screen: Boolean(state.screen),
      joined: prev?.joined || state.joined || Date.now(),
    };
    map.set(uid, entry);
    const users = [...map.values()];
    pushServer(ch.server_id, {
      type: 'voice_channel_state',
      serverId: ch.server_id,
      channelId: ch.id,
      room: `ch_${ch.id}`,
      users,
    });
    return users;
  }

  function canAccessChannel(channelId, uid, type) {
    const ch = q.getChannel.get(String(channelId || ''));
    if (!ch || (type && ch.type !== type)) return false;
    return isMember(ch.server_id, uid);
  }

  function getServerView(serverId) {
    const srv = getServer(serverId);
    if (!srv) return null;
    return {
      id: srv.id,
      name: srv.name,
      icon: srv.icon || '',
      banner: srv.banner || '',
      description: srv.description || '',
      owner: srv.owner,
      created: srv.created,
      categories: q.categoriesOf.all(srv.id).map(catOut),
      channels: q.channelsOf.all(srv.id).map(chanOut),
      roles: roles.listRoles(srv.id),
      memberCount: q.memberCount.get(srv.id).n,
      voiceStates: getVoiceStates(srv.id),
    };
  }

  function getUserRow(uid) {
    if (!hasTable('users')) return { id: uid, username: `user${uid}`, created: 0 };
    return db.prepare('SELECT * FROM users WHERE id = ?').get(uid) || { id: uid, username: `user${uid}`, created: 0 };
  }

  function memberView(serverId, row) {
    const u = getUserRow(row.uid);
    return {
      ...pub(u),
      nickname: row.nickname || '',
      joined: row.joined,
      roleIds: roles.getMemberRoleIds(serverId, row.uid),
    };
  }

  function addMember(serverId, uid) {
    const srv = getServer(serverId);
    if (!srv) throw [404, 'Сервер не найден'];
    if (isBanned(serverId, uid)) throw [403, 'Вы заблокированы на этом сервере'];
    if (isMember(serverId, uid)) return { server: getServerView(serverId), alreadyMember: true };
    if (q.countUserServers.get(uid).n >= MAX_SERVERS_PER_USER) throw [400, `Можно состоять не более чем на ${MAX_SERVERS_PER_USER} серверах`];
    const joined = Date.now();
    q.insertMember.run(serverId, uid, '', joined);
    const member = memberView(serverId, { uid, nickname: '', joined });
    const server = getServerView(serverId);
    pushServer(serverId, { type: 'server_member_join', serverId, member, memberCount: server.memberCount });
    return { server, alreadyMember: false };
  }

  function requireServerMember(serverId, uid) {
    const srv = getServer(serverId);
    if (!srv || !isMember(srv.id, uid)) throw [404, 'Сервер не найден'];
    return srv;
  }

  function requirePerm(serverId, uid, perm, name) {
    const srv = requireServerMember(serverId, uid);
    if (!roles.can(srv.id, uid, perm)) throw [403, `Недостаточно прав для этого действия`];
    return srv;
  }

  function formatMsgRow(m) {
    const base = {
      id: m.id,
      sender: m.sender,
      recipient: m.recipient || 0,
      channel: m.channel,
      text: m.text,
      created: m.created,
      reply: m.reply || null,
      album: m.album || null,
      edited: m.edited || null,
      ...(m.client_id ? { clientId: m.client_id } : {}),
      ...(m.forwarded_from ? { forwardedFrom: m.forwarded_from } : {}),
      pollId: m.poll_id || null,
      sname: m.sname || '',
      file: m.file
        ? {
            id: m.file,
            name: m.fname || '',
            size: m.fsize || 0,
            type: m.ftype || '',
            w: m.fw || null,
            h: m.fh || null,
            gif: m.fgif || null,
            media: m.fmedia || null,
            duration: m.fduration || null,
          }
        : null,
    };
    return base;
  }

  // Text, uploads and stickers must obey the same membership, role, slowmode and reply checks.
  function validatePost(me, channelId, reply, retry, file) {
    const ch = q.getChannel.get(channelId);
    if (!ch || !isMember(ch.server_id, me.id)) throw [404, 'Канал не найден'];
    if (ch.type !== 'text') throw [400, 'Это голосовой канал'];
    if (!roles.can(ch.server_id, me.id, PERMS.SEND_MESSAGES)) throw [403, 'Нет прав на отправку сообщений в канал'];
    const previous = retry && findSent?.(me, retry, { channel: ch.id, file });
    if (previous) return { previous };
    if (ch.slowmode > 0 && !roles.can(ch.server_id, me.id, PERMS.MANAGE_MESSAGES)) {
      const last = slowmodeLast.get(ch.id + ':' + me.id) || 0;
      const wait = ch.slowmode * 1000 - (Date.now() - last);
      if (wait > 0) throw [429, 'Медленный режим. Подождите ' + Math.ceil(wait / 1000) + ' с.'];
    }
    let replyId = null;
    if (reply != null && reply !== '') {
      replyId = Number(reply);
      if (!Number.isSafeInteger(replyId) || replyId < 1 ||
          !db.prepare('SELECT id FROM messages WHERE id = ? AND channel = ?').get(replyId, ch.id)) {
        throw [400, 'Сообщение для ответа в этом канале не найдено'];
      }
    }
    return { ch, replyId };
  }

  function recordPost(ch, uid, now = Date.now()) {
    if (ch.slowmode > 0) slowmodeLast.set(ch.id + ':' + uid, now);
  }

  function sendChannelMessage(me, channelId, body, file = null, album = null) {
    const text = String(body.text ?? '').trim();
    const pollId = body.pollId ? String(body.pollId) : null;
    if (text.length > MAX_MSG_LEN) throw [400, 'Слишком длинное сообщение'];
    const { ch, replyId, previous } = validatePost(me, channelId, body.reply, body, file);
    if (previous) return previous;
    if (!text && !file && !pollId) throw [400, 'Пустое сообщение'];
    const now = Date.now();
    const { lastInsertRowid } = db.prepare(
      'INSERT INTO messages (sender, recipient, text, created, file, grp, kind, reply, channel, poll_id, album, client_id) VALUES (?, 0, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?)'
    ).run(me.id, text, now, file?.id ?? null, replyId, ch.id, pollId, album, body.clientId ?? null);
    recordPost(ch, me.id, now);
    const base = {
      id: Number(lastInsertRowid), sender: me.id, recipient: 0, channel: ch.id, text, created: now,
      reply: replyId, pollId, sname: getUserRow(me.id).username, file, album,
      ...(body.clientId ? { clientId: body.clientId } : {}),
    };
    const message = decorateMsg ? decorateMsg(base) : base;
    pushServer(ch.server_id, { type: 'channel_message', serverId: ch.server_id, channelId: ch.id, msg: message });
    return message;
  }

  const routes = {
    'GET /api/servers': async (me) => {
      const list = q.serversOf.all(me.id).map((s) => getServerView(s.id));
      return { servers: list };
    },

    'POST /api/servers': async (me, b) => {
      const name = String(b?.name ?? '').trim().slice(0, 100);
      if (!name) throw [400, 'Введите название сервера'];
      if (q.countUserServers.get(me.id).n >= MAX_SERVERS_PER_USER) {
        throw [400, `Можно состоять не более чем на ${MAX_SERVERS_PER_USER} серверах`];
      }
      const russian = b?.language === 'ru';
      const description = String(b?.description ?? '').trim().slice(0, 500);
      const id = crypto.randomBytes(8).toString('hex');
      const now = Date.now();
      const textCatId = crypto.randomBytes(8).toString('hex');
      const voiceCatId = crypto.randomBytes(8).toString('hex');
      const genTextId = crypto.randomBytes(8).toString('hex');
      const genVoiceId = crypto.randomBytes(8).toString('hex');

      db.exec('BEGIN');
      try {
        const icon = saveImage(id, 'icon', b?.icon);
        const banner = saveImage(id, 'banner', b?.banner);
        q.insertServer.run(id, name, icon, banner, description, me.id, now);
        q.insertMember.run(id, me.id, '', now);
        q.insertCategory.run(textCatId, id, russian ? 'Текстовые каналы' : 'Text Channels', 0, now);
        q.insertCategory.run(voiceCatId, id, russian ? 'Голосовые каналы' : 'Voice Channels', 1, now);
        q.insertChannel.run(genTextId, id, textCatId, russian ? 'общий' : 'general', 'text', '', 0, 0, now);
        q.insertChannel.run(genVoiceId, id, voiceCatId, russian ? 'Лобби' : 'General', 'voice', '', 0, 0, now);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      roles.ensureDefaultRole(id);
      const server = getServerView(id);
      push(me.id, { type: 'server_created', server });
      return { server };
    },

    'PATCH /api/servers/:id': async (me, b, _url, params) => {
      const srv = requirePerm(params.id, me.id, PERMS.MANAGE_SERVER, 'MANAGE_SERVER');
      const name = b?.name !== undefined ? String(b.name).trim().slice(0, 100) : srv.name;
      if (!name) throw [400, 'Введите название сервера'];
      const description = b?.description !== undefined ? String(b.description ?? '').trim().slice(0, 500) : srv.description;
      db.exec('BEGIN');
      try {
        const icon = saveImage(srv.id, 'icon', b?.icon, srv.icon);
        const banner = saveImage(srv.id, 'banner', b?.banner, srv.banner);
        q.updateServer.run(name, icon, banner, description, srv.id);
        recordAudit(srv.id, me.id, 'server_update', srv.id, { name, description });
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      const server = getServerView(srv.id);
      pushServer(srv.id, { type: 'server_updated', server });
      return { server };
    },

    'DELETE /api/servers/:id': async (me, _b, _url, params) => {
      const srv = requireServerMember(params.id, me.id);
      if (srv.owner !== me.id) throw [403, 'Удалить сервер может только владелец'];
      const members = q.memberIds.all(srv.id).map((r) => r.uid);
      const channels = q.channelsOf.all(srv.id);

      for (const ch of channels) {
        const map = voiceStates.get(ch.id);
        if (map) {
          if (onKickVoice) {
            for (const uid of map.keys()) onKickVoice(`ch_${ch.id}`, uid);
          }
          voiceStates.delete(ch.id);
        }
      }

      db.exec('BEGIN');
      try {
        if (hasTable('messages')) {
          const delChMsgs = db.prepare('DELETE FROM messages WHERE channel = ?');
          for (const ch of channels) delChMsgs.run(ch.id);
        }
        if (hasTable('invites')) {
          db.prepare('DELETE FROM invites WHERE server_id = ?').run(srv.id);
        }
        roles.deleteServerRoles(srv.id);
        q.deleteServerChannels.run(srv.id);
        q.deleteServerCategories.run(srv.id);
        q.deleteServerBans.run(srv.id);
        q.deleteServerAudit.run(srv.id);
        q.deleteAllMembers.run(srv.id);
        db.prepare('DELETE FROM server_images WHERE server_id = ?').run(srv.id);
        q.deleteServer.run(srv.id);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      for (const ch of channels) onDeleteFiles?.(ch.id);
      for (const uid of members) push(uid, { type: 'server_deleted', serverId: srv.id });
      return { ok: true };
    },

    'POST /api/servers/:id/leave': async (me, _b, _url, params) => {
      const srv = requireServerMember(params.id, me.id);
      if (srv.owner === me.id) throw [400, 'Владелец не может покинуть свой сервер'];
      dropVoiceUser(me.id, srv.id);
      roles.removeMemberRoles(srv.id, me.id);
      q.deleteMember.run(srv.id, me.id);
      const event = { type: 'server_member_leave', serverId: srv.id, userId: me.id, reason: 'leave' };
      pushServer(srv.id, event);
      push(me.id, event);
      return { ok: true };
    },

    'GET /api/servers/:id/members': async (me, _b, _url, params) => {
      const srv = requireServerMember(params.id, me.id);
      const rows = db.prepare('SELECT uid, nickname, joined FROM server_members WHERE server_id = ? ORDER BY joined ASC, uid ASC').all(srv.id);
      return {
        members: rows.map((row) => memberView(srv.id, row)),
        roles: roles.listRoles(srv.id),
      };
    },

    'POST /api/servers/:id/kick': async (me, b, _url, params) => {
      const srv = requirePerm(params.id, me.id, PERMS.KICK_MEMBERS, 'KICK_MEMBERS');
      const targetUid = Number(b?.user);
      if (!Number.isSafeInteger(targetUid) || targetUid <= 0) throw [400, 'Пользователь не найден'];
      if (targetUid === me.id) throw [400, 'Нельзя исключить себя'];
      if (targetUid === srv.owner) throw [403, 'Нельзя исключить владельца сервера'];
      if (!isMember(srv.id, targetUid)) throw [404, 'Участник не найден'];
      dropVoiceUser(targetUid, srv.id);
      roles.removeMemberRoles(srv.id, targetUid);
      q.deleteMember.run(srv.id, targetUid);
      recordAudit(srv.id, me.id, 'member_kick', targetUid, null);
      const event = { type: 'server_member_leave', serverId: srv.id, userId: targetUid, reason: 'kick' };
      pushServer(srv.id, event);
      push(targetUid, event);
      return { ok: true };
    },

    'POST /api/servers/:id/ban': async (me, b, _url, params) => {
      const srv = requirePerm(params.id, me.id, PERMS.BAN_MEMBERS, 'BAN_MEMBERS');
      const targetUid = Number(b?.user);
      if (!Number.isSafeInteger(targetUid) || targetUid <= 0) throw [400, 'Пользователь не найден'];
      if (targetUid === me.id) throw [400, 'Нельзя заблокировать себя'];
      if (targetUid === srv.owner) throw [403, 'Нельзя заблокировать владельца сервера'];
      const reason = String(b?.reason ?? '').trim().slice(0, 500);
      const wasMember = isMember(srv.id, targetUid);
      q.upsertBan.run(srv.id, targetUid, me.id, reason, Date.now());
      if (wasMember) {
        dropVoiceUser(targetUid, srv.id);
        roles.removeMemberRoles(srv.id, targetUid);
        q.deleteMember.run(srv.id, targetUid);
      }
      recordAudit(srv.id, me.id, 'member_ban', targetUid, reason ? { reason } : null);
      if (wasMember) {
        const event = { type: 'server_member_leave', serverId: srv.id, userId: targetUid, reason: 'ban' };
        pushServer(srv.id, event);
        push(targetUid, event);
      }
      return { ok: true };
    },

    'DELETE /api/servers/:id/ban/:user': async (me, _b, _url, params) => {
      const srv = requirePerm(params.id, me.id, PERMS.BAN_MEMBERS, 'BAN_MEMBERS');
      const targetUid = Number(params.user);
      if (!Number.isSafeInteger(targetUid) || targetUid <= 0) throw [400, 'Пользователь не найден'];
      if (!isBanned(srv.id, targetUid)) throw [404, 'Блокировка не найдена'];
      q.deleteBan.run(srv.id, targetUid);
      recordAudit(srv.id, me.id, 'member_unban', targetUid, null);
      return { ok: true };
    },

    'GET /api/servers/:id/bans': async (me, _b, _url, params) => {
      const srv = requirePerm(params.id, me.id, PERMS.BAN_MEMBERS, 'BAN_MEMBERS');
      const bans = q.listBans.all(srv.id).map((b) => {
        const u = getUserRow(b.uid);
        return {
          userId: b.uid,
          username: u.username,
          display: u.display || '',
          avatar: u.avatar || '',
          by: b.by_uid,
          reason: b.reason || '',
          created: b.created,
        };
      });
      return { bans };
    },

    'GET /api/servers/:id/audit': async (me, _b, _url, params) => {
      const srv = requirePerm(params.id, me.id, PERMS.MANAGE_SERVER, 'MANAGE_SERVER');
      const logs = q.listAudit.all(srv.id).map((row) => {
        const u = getUserRow(row.actor);
        let details = null;
        if (row.details) {
          try { details = JSON.parse(row.details); } catch { details = row.details; }
        }
        return {
          id: row.id,
          serverId: row.server_id,
          actor: row.actor,
          actorName: u.username,
          action: row.action,
          target: row.target,
          details,
          created: row.created,
        };
      });
      return { logs };
    },

    'POST /api/servers/:id/categories': async (me, b, _url, params) => {
      const srv = requirePerm(params.id, me.id, PERMS.MANAGE_CHANNELS, 'MANAGE_CHANNELS');
      const name = String(b?.name ?? '').trim().slice(0, 64);
      if (!name) throw [400, 'Введите название категории'];
      if (q.countCategories.get(srv.id).n >= MAX_CATEGORIES) throw [400, `На сервере может быть не больше ${MAX_CATEGORIES} категорий`];
      const defaultPos = (q.maxCatPos.get(srv.id).p ?? -1) + 1;
      const position = b?.position !== undefined && Number.isInteger(Number(b.position)) ? Math.max(0, Number(b.position)) : defaultPos;
      const id = crypto.randomBytes(8).toString('hex');
      q.insertCategory.run(id, srv.id, name, position, Date.now());
      const category = catOut(q.getCategory.get(id));
      recordAudit(srv.id, me.id, 'category_create', id, { name });
      pushServer(srv.id, { type: 'server_updated', server: getServerView(srv.id) });
      return { category };
    },

    'PATCH /api/categories/:id': async (me, b, _url, params) => {
      const cat = q.getCategory.get(params.id);
      if (!cat) throw [404, 'Категория не найдена'];
      requirePerm(cat.server_id, me.id, PERMS.MANAGE_CHANNELS, 'MANAGE_CHANNELS');
      const name = b?.name !== undefined ? String(b.name).trim().slice(0, 64) : cat.name;
      if (!name) throw [400, 'Введите название категории'];
      const position = b?.position !== undefined && Number.isInteger(Number(b.position)) ? Math.max(0, Number(b.position)) : cat.position;
      q.updateCategory.run(name, position, cat.id);
      const category = catOut(q.getCategory.get(cat.id));
      recordAudit(cat.server_id, me.id, 'category_update', cat.id, { name, position });
      pushServer(cat.server_id, { type: 'server_updated', server: getServerView(cat.server_id) });
      return { category };
    },

    'DELETE /api/categories/:id': async (me, _b, _url, params) => {
      const cat = q.getCategory.get(params.id);
      if (!cat) throw [404, 'Категория не найдена'];
      requirePerm(cat.server_id, me.id, PERMS.MANAGE_CHANNELS, 'MANAGE_CHANNELS');
      q.clearChannelCategory.run(cat.id);
      q.deleteCategory.run(cat.id);
      recordAudit(cat.server_id, me.id, 'category_delete', cat.id, { name: cat.name });
      pushServer(cat.server_id, { type: 'server_updated', server: getServerView(cat.server_id) });
      return { ok: true };
    },

    'POST /api/servers/:id/channels': async (me, b, _url, params) => {
      const srv = requirePerm(params.id, me.id, PERMS.MANAGE_CHANNELS, 'MANAGE_CHANNELS');
      const name = String(b?.name ?? '').trim().slice(0, 64);
      if (!name) throw [400, 'Введите название канала'];
      const type = b?.type === 'voice' ? 'voice' : b?.type === undefined || b?.type === 'text' ? 'text' : null;
      if (!type) throw [400, "Выберите текстовый или голосовой канал"];
      if (q.countChannels.get(srv.id).n >= MAX_CHANNELS) throw [400, `На сервере может быть не больше ${MAX_CHANNELS} каналов`];
      let categoryId = null;
      if (b?.categoryId) {
        const cat = q.getCategory.get(String(b.categoryId));
        if (!cat || cat.server_id !== srv.id) throw [400, 'Выберите категорию'];
        categoryId = cat.id;
      }
      const topic = String(b?.topic ?? '').trim().slice(0, 500);
      const slowmode = b?.slowmode !== undefined ? Math.max(0, Math.min(MAX_SLOWMODE, Math.floor(Number(b.slowmode) || 0))) : 0;
      const position = (q.maxChanPos.get(srv.id).p ?? -1) + 1;
      const id = crypto.randomBytes(8).toString('hex');
      q.insertChannel.run(id, srv.id, categoryId, name, type, topic, position, slowmode, Date.now());
      const channel = chanOut(q.getChannel.get(id));
      recordAudit(srv.id, me.id, 'channel_create', id, { name, type });
      pushServer(srv.id, { type: 'channel_created', serverId: srv.id, channel });
      return { channel };
    },

    'PATCH /api/channels/:id': async (me, b, _url, params) => {
      const ch = q.getChannel.get(params.id);
      if (!ch) throw [404, 'Канал не найден'];
      requirePerm(ch.server_id, me.id, PERMS.MANAGE_CHANNELS, 'MANAGE_CHANNELS');
      const name = b?.name !== undefined ? String(b.name).trim().slice(0, 64) : ch.name;
      if (!name) throw [400, 'Введите название канала'];
      const topic = b?.topic !== undefined ? String(b.topic ?? '').trim().slice(0, 500) : ch.topic;
      let categoryId = ch.category_id;
      if (b?.categoryId !== undefined) {
        if (b.categoryId === null || b.categoryId === '') {
          categoryId = null;
        } else {
          const cat = q.getCategory.get(String(b.categoryId));
          if (!cat || cat.server_id !== ch.server_id) throw [400, 'Выберите категорию'];
          categoryId = cat.id;
        }
      }
      const position = b?.position !== undefined && Number.isInteger(Number(b.position)) ? Math.max(0, Number(b.position)) : ch.position;
      const slowmode = b?.slowmode !== undefined
        ? Math.max(0, Math.min(MAX_SLOWMODE, Math.floor(Number(b.slowmode) || 0)))
        : ch.slowmode;
      q.updateChannel.run(name, topic, categoryId, position, slowmode, ch.id);
      const channel = chanOut(q.getChannel.get(ch.id));
      recordAudit(ch.server_id, me.id, 'channel_update', ch.id, { name, topic, slowmode });
      pushServer(ch.server_id, { type: 'channel_updated', serverId: ch.server_id, channel });
      return { channel };
    },

    'DELETE /api/channels/:id': async (me, _b, _url, params) => {
      const ch = q.getChannel.get(params.id);
      if (!ch) throw [404, 'Канал не найден'];
      requirePerm(ch.server_id, me.id, PERMS.MANAGE_CHANNELS, 'MANAGE_CHANNELS');
      const map = voiceStates.get(ch.id);
      if (map) {
        if (onKickVoice) {
          for (const uid of map.keys()) onKickVoice(`ch_${ch.id}`, uid);
        }
        voiceStates.delete(ch.id);
      }
      if (hasTable('messages')) {
        db.prepare('DELETE FROM messages WHERE channel = ?').run(ch.id);
      }
      q.deleteChannel.run(ch.id);
      onDeleteFiles?.(ch.id);
      recordAudit(ch.server_id, me.id, 'channel_delete', ch.id, { name: ch.name });
      pushServer(ch.server_id, { type: 'channel_deleted', serverId: ch.server_id, channelId: ch.id });
      return { ok: true };
    },

    'GET /api/channels/:id/messages': async (me, _b, url, params) => {
      const ch = q.getChannel.get(params.id);
      if (!ch || !isMember(ch.server_id, me.id)) throw [404, 'Канал не найден'];
      if (!hasTable('messages')) return { messages: [] };
      const beforeParam = url?.searchParams?.get('before');
      const before = beforeParam ? Number(beforeParam) : Number.MAX_SAFE_INTEGER;
      const limit = Math.max(1, Math.min(100, Number(url?.searchParams?.get('limit')) || 50));
      const hasFiles = hasTable('files');
      const hasUsers = hasTable('users');
      const sql = `
        SELECT m.*
          ${hasUsers ? ', u.username AS sname' : ''}
          ${hasFiles ? ', f.name AS fname, f.size AS fsize, f.type AS ftype, f.w AS fw, f.h AS fh, f.gif AS fgif, f.media AS fmedia, f.duration AS fduration' : ''}
        FROM messages m
        ${hasUsers ? 'LEFT JOIN users u ON u.id = m.sender' : ''}
        ${hasFiles ? 'LEFT JOIN files f ON f.id = m.file' : ''}
        WHERE m.channel = ? AND m.id < ?
        ORDER BY m.id DESC
        LIMIT ?
      `;
      const rows = db.prepare(sql).all(ch.id, Number.isFinite(before) ? before : Number.MAX_SAFE_INTEGER, limit).reverse();
      const messages = rows.map(formatMsgRow);
      return { messages: decorateMany ? decorateMany(messages, me.id) : decorateMsg ? messages.map(m => decorateMsg(m)) : messages };
    },

    'POST /api/channels/:id/messages': async (me, b, _url, params) => {
      // Only the authenticated binary upload path can attach a file.
      if (b.file) throw [400, 'Отправьте файл через загрузку вложений'];
      return { message: sendChannelMessage(me, params.id, b) };
    },
  };

  const match = compileRoutes(routes);
  async function handle(method, pathname, me, body, url) {
    const fn = match(method, pathname);
    if (!fn) return { matched: false };
    return { matched: true, result: await fn(me, body, url) };
  }

  return {
    routes,
    match,
    handle,
    roles,
    pushServer,
    isMember,
    isBanned,
    canAccessChannel,
    validatePost,
    recordPost,
    sendChannelMessage,
    setVoiceState,
    getVoiceStates,
    dropVoiceUser,
    addMember,
    getServer,
    getServerView,
    getImage: id => readImage.get(id),
    recordAudit,
  };
}
