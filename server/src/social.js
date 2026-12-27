// Социальные функции: блокировки пользователей, настройки уведомлений/мута бесед, заметки, закладки, метаданные групп.
export function initSocial({
  db,
  isMember = () => false,
  canAccessChannel = () => false,
  pushGroup = () => {},
} = {}) {
  const addCol = (table, name, type) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
  };
  addCol('groups', 'topic', 'TEXT');
  addCol('groups', 'icon', 'TEXT');
  addCol('messages', 'channel', 'TEXT');

  db.exec(`
    CREATE TABLE IF NOT EXISTS user_blocks (
      blocker INTEGER NOT NULL,
      blocked INTEGER NOT NULL,
      created INTEGER NOT NULL,
      PRIMARY KEY (blocker, blocked)
    );
    CREATE INDEX IF NOT EXISTS user_blocks_blocked ON user_blocks(blocked);

    CREATE TABLE IF NOT EXISTS conversation_settings (
      uid INTEGER NOT NULL,
      conv_key TEXT NOT NULL,
      muted INTEGER NOT NULL DEFAULT 0,
      level TEXT NOT NULL DEFAULT 'all',
      updated INTEGER NOT NULL,
      PRIMARY KEY (uid, conv_key)
    );

    CREATE TABLE IF NOT EXISTS user_notes (
      uid INTEGER NOT NULL,
      target_uid INTEGER NOT NULL,
      note TEXT NOT NULL,
      updated INTEGER NOT NULL,
      PRIMARY KEY (uid, target_uid)
    );

    CREATE TABLE IF NOT EXISTS bookmarks (
      uid INTEGER NOT NULL,
      message_id INTEGER NOT NULL,
      created INTEGER NOT NULL,
      PRIMARY KEY (uid, message_id)
    );
    CREATE INDEX IF NOT EXISTS bookmarks_uid ON bookmarks(uid, created DESC);
  `);

  const userById = db.prepare('SELECT id, username, display, avatar FROM users WHERE id = ?');
  const userByName = db.prepare('SELECT id, username, display, avatar FROM users WHERE username = ?');
  const checkBlocked = db.prepare(
    'SELECT 1 FROM user_blocks WHERE (blocker = ? AND blocked = ?) OR (blocker = ? AND blocked = ?)'
  );
  const addBlock = db.prepare('INSERT OR IGNORE INTO user_blocks (blocker, blocked, created) VALUES (?, ?, ?)');
  const delBlock = db.prepare('DELETE FROM user_blocks WHERE blocker = ? AND blocked = ?');
  const listBlockedQ = db.prepare(`
    SELECT u.id, u.username, u.display, u.avatar, b.created
    FROM user_blocks b
    JOIN users u ON u.id = b.blocked
    WHERE b.blocker = ?
    ORDER BY b.created DESC
  `);

  const upsertConvSetting = db.prepare(`
    INSERT INTO conversation_settings (uid, conv_key, muted, level, updated)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(uid, conv_key) DO UPDATE SET muted = excluded.muted, level = excluded.level, updated = excluded.updated
  `);
  const listConvSettings = db.prepare(
    'SELECT conv_key, muted, level, updated FROM conversation_settings WHERE uid = ?'
  );

  const upsertNote = db.prepare(`
    INSERT INTO user_notes (uid, target_uid, note, updated)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(uid, target_uid) DO UPDATE SET note = excluded.note, updated = excluded.updated
  `);
  const delNote = db.prepare('DELETE FROM user_notes WHERE uid = ? AND target_uid = ?');
  const listNotes = db.prepare('SELECT target_uid, note FROM user_notes WHERE uid = ?');

  const getMsg = db.prepare(`
    SELECT m.*, u.username AS sname,
      f.name AS fname, f.size AS fsize, f.type AS ftype, f.media AS fmedia
    FROM messages m
    LEFT JOIN users u ON u.id = m.sender
    LEFT JOIN files f ON f.id = m.file
    WHERE m.id = ?
  `);
  const addBookmark = db.prepare('INSERT OR IGNORE INTO bookmarks (uid, message_id, created) VALUES (?, ?, ?)');
  const delBookmark = db.prepare('DELETE FROM bookmarks WHERE uid = ? AND message_id = ?');
  const bookmarkIdsQ = db.prepare(`SELECT b.message_id AS messageId, m.sender, m.recipient, m.grp, m.channel
    FROM bookmarks b JOIN messages m ON m.id = b.message_id WHERE b.uid = ?`);
  // Only messages containing @ are candidates. Check membership in the query,
  // then compare complete Unicode names in JS (SQLite lower() is ASCII only).
  db.exec(`CREATE INDEX IF NOT EXISTS messages_mentions ON messages(id DESC)
    WHERE kind IS NULL AND instr(text, '@') > 0`);
  const listBookmarksQ = db.prepare(`
    SELECT b.message_id AS messageId, b.created AS savedAt,
      m.id, m.sender, m.recipient, m.text, m.created, m.grp, m.channel, m.file,
      u.username AS sname,
      f.name AS fname, f.size AS fsize, f.type AS ftype, f.media AS fmedia
    FROM bookmarks b
    JOIN messages m ON m.id = b.message_id
    LEFT JOIN users u ON u.id = m.sender
    LEFT JOIN files f ON f.id = m.file
    WHERE b.uid = ?
    ORDER BY b.created DESC
  `);

  const getGroup = db.prepare('SELECT * FROM groups WHERE id = ?');
  const setGroupTopic = db.prepare('UPDATE groups SET topic = ? WHERE id = ?');
  const setGroupIcon = db.prepare('UPDATE groups SET icon = ? WHERE id = ?');
  const setGroupOwner = db.prepare('UPDATE groups SET owner = ? WHERE id = ?');

  const LEVELS = new Set(['all', 'mentions', 'none']);

  function isBlocked(a, b) {
    if (!a || !b) return false;
    return Boolean(checkBlocked.get(Number(a), Number(b), Number(b), Number(a)));
  }

  function resolveUser(raw) {
    if (raw == null || raw === '') return null;
    const asNum = Number(raw);
    if (Number.isSafeInteger(asNum) && asNum > 0) return userById.get(asNum) || null;
    return userByName.get(String(raw).trim()) || null;
  }

  function canAccessMsg(me, m) {
    if (!m || !me) return false;
    if (m.channel) return Boolean(canAccessChannel(m.channel, me.id));
    if (m.grp) return Boolean(isMember(m.grp, me.id));
    return m.sender === me.id || m.recipient === me.id;
  }

  function listBlocked(uid) {
    return listBlockedQ.all(uid).map((r) => ({
      id: r.id,
      username: r.username,
      display: r.display || '',
      avatar: r.avatar || '',
      created: r.created,
    }));
  }

  function extractParam(url, params, key, idx) {
    if (params?.[key] !== undefined) return String(params[key]);
    const parts = (url?.pathname || '').split('/');
    return decodeURIComponent(parts[idx] || '');
  }

  const routes = {
    'POST /api/users/block': async (me, b) => {
      const target = resolveUser(b.user);
      if (!target) throw [404, 'Пользователь не найден'];
      if (target.id === me.id) throw [400, 'Нельзя заблокировать самого себя'];
      addBlock.run(me.id, target.id, Date.now());
      return { ok: true, blocked: listBlocked(me.id) };
    },

    'DELETE /api/users/block/:user': async (me, _b, url, params) => {
      const raw = extractParam(url, params, 'user', 4);
      const target = resolveUser(raw);
      if (!target) {
        const asNum = Number(raw);
        if (Number.isSafeInteger(asNum) && asNum > 0) delBlock.run(me.id, asNum);
        return { ok: true, blocked: listBlocked(me.id) };
      }
      delBlock.run(me.id, target.id);
      return { ok: true, blocked: listBlocked(me.id) };
    },

    'GET /api/users/blocked': async (me) => ({ blocked: listBlocked(me.id) }),

    'POST /api/conversations/mute': async (me, b) => {
      const key = String(b.key ?? '').trim();
      if (!key || key.length > 64) throw [400, 'Неверный ключ беседы'];
      let level = b.level !== undefined ? String(b.level).trim().toLowerCase() : undefined;
      if (level !== undefined && !LEVELS.has(level)) {
        throw [400, 'Допустимые уровни уведомлений: all, mentions, none'];
      }
      const muted = b.muted !== undefined ? Boolean(b.muted) : level === 'none';
      if (!level) level = muted ? 'none' : 'all';
      const updated = Date.now();
      upsertConvSetting.run(me.id, key, muted ? 1 : 0, level, updated);
      return { ok: true, setting: { key, muted, level, updated } };
    },

    'GET /api/conversations/settings': async (me) => {
      const settings = {};
      for (const r of listConvSettings.all(me.id)) {
        settings[r.conv_key] = { muted: Boolean(r.muted), level: r.level, updated: r.updated };
      }
      return { settings };
    },

    'POST /api/users/note': async (me, b) => {
      const target = resolveUser(b.user);
      if (!target) throw [404, 'Пользователь не найден'];
      const note = String(b.note ?? '').trim().slice(0, 500);
      if (!note) {
        delNote.run(me.id, target.id);
      } else {
        upsertNote.run(me.id, target.id, note, Date.now());
      }
      return { ok: true, user: target.id, note };
    },

    'GET /api/users/notes': async (me) => {
      const notes = {};
      for (const r of listNotes.all(me.id)) notes[r.target_uid] = r.note;
      return { notes };
    },

    'POST /api/bookmarks': async (me, b) => {
      const messageId = Number(b.messageId);
      if (!Number.isSafeInteger(messageId) || messageId < 1) throw [400, 'Неверный ID сообщения'];
      const m = getMsg.get(messageId);
      if (!canAccessMsg(me, m)) throw [404, 'Сообщение не найдено'];
      const created = Date.now();
      addBookmark.run(me.id, m.id, created);
      return { ok: true, bookmark: { messageId: m.id, savedAt: created } };
    },

    'DELETE /api/bookmarks/:messageId': async (me, _b, url, params) => {
      const messageId = Number(extractParam(url, params, 'messageId', 3));
      if (!Number.isSafeInteger(messageId) || messageId < 1) throw [400, 'Неверный ID сообщения'];
      delBookmark.run(me.id, messageId);
      return { ok: true };
    },

    'GET /api/mentions': async (me) => {
      const rows = db.prepare(`SELECT m.id, m.sender, m.recipient, m.grp, m.channel,
          substr(m.text, 1, 4000) AS text, m.created, u.username AS sname
        FROM messages m LEFT JOIN users u ON u.id = m.sender
        WHERE m.kind IS NULL AND instr(m.text, '@') > 0 AND m.sender != ?
          AND ((m.grp IS NULL AND m.channel IS NULL AND m.recipient = ?)
            OR m.grp IN (SELECT grp FROM group_members WHERE uid = ?)
            OR m.channel IN (SELECT c.id FROM server_channels c
              JOIN server_members sm ON sm.server_id = c.server_id WHERE sm.uid = ?))
        ORDER BY m.id DESC`).iterate(me.id, me.id, me.id, me.id);
      const username = me.username.toLowerCase();
      const mentions = [];
      for (const m of rows) {
        const names = m.text.toLowerCase().match(/(?<![\p{L}\d_.-])@[\p{L}\d_.-]+/gu);
        if (!names?.some(n => n === '@' + username || [username, 'everyone', 'here'].includes(n.slice(1).replace(/\.+$/, '')))) continue;
        if (canAccessMsg(me, m) && !isBlocked(me.id, m.sender)) mentions.push(m);
        if (mentions.length >= 50) break;
      }
      return { mentions };
    },

    'GET /api/bookmarks': async (me, _b, url) => {
      if (url?.searchParams.get('ids') === '1') {
        const ids = bookmarkIdsQ.all(me.id).filter(m => canAccessMsg(me, m)).map(m => m.messageId);
        return { ids };
      }
      const rows = listBookmarksQ.all(me.id).filter((r) => canAccessMsg(me, r));
      const bookmarks = rows.map((r) => ({
        messageId: r.messageId,
        savedAt: r.savedAt,
        message: {
          id: r.id,
          sender: r.sender,
          sname: r.sname || '',
          recipient: r.recipient,
          grp: r.grp || null,
          channel: r.channel || null,
          text: r.text,
          created: r.created,
          file: r.file
            ? { id: r.file, name: r.fname, size: r.fsize, type: r.ftype, media: r.fmedia || null }
            : null,
        },
      }));
      return { bookmarks };
    },

    'POST /api/groups/:id/meta': async (me, b, url, params) => {
      const gid = Number(extractParam(url, params, 'id', 3));
      if (!Number.isSafeInteger(gid) || gid < 1) throw [400, 'Неверный ID группы'];
      const g = getGroup.get(gid);
      if (!g || !isMember(g.id, me.id)) throw [404, 'Группа не найдена'];

      if (b.owner !== undefined) {
        if (g.owner !== me.id) throw [403, 'Передать права владельца может только текущий владелец'];
        const newOwner = Number(b.owner);
        if (!Number.isSafeInteger(newOwner) || !isMember(g.id, newOwner)) {
          throw [400, 'Новый владелец должен быть участником группы'];
        }
        setGroupOwner.run(newOwner, g.id);
      }
      if (b.topic !== undefined) {
        const topic = b.topic === null ? null : String(b.topic).trim().slice(0, 256);
        setGroupTopic.run(topic, g.id);
      }
      if (b.icon !== undefined) {
        const icon = b.icon === null ? null : String(b.icon).trim().slice(0, 256);
        setGroupIcon.run(icon, g.id);
      }

      const updated = getGroup.get(g.id);
      const group = {
        id: updated.id,
        name: updated.name,
        owner: updated.owner,
        topic: updated.topic || '',
        icon: updated.icon || '',
        created: updated.created,
      };
      pushGroup(g.id, { type: 'group_updated', group });
      pushGroup(g.id, { type: 'groups' });
      return { ok: true, group };
    },
  };

  function match(method, pathname) {
    const exact = routes[`${method} ${pathname}`];
    if (exact) return { handler: exact, params: {} };
    let m;
    if ((m = /^\/api\/users\/block\/([^/]+)$/.exec(pathname)) && method === 'DELETE') {
      return { handler: routes['DELETE /api/users/block/:user'], params: { user: decodeURIComponent(m[1]) } };
    }
    if ((m = /^\/api\/bookmarks\/([^/]+)$/.exec(pathname)) && method === 'DELETE') {
      return { handler: routes['DELETE /api/bookmarks/:messageId'], params: { messageId: decodeURIComponent(m[1]) } };
    }
    if ((m = /^\/api\/groups\/([^/]+)\/meta$/.exec(pathname)) && method === 'POST') {
      return { handler: routes['POST /api/groups/:id/meta'], params: { id: decodeURIComponent(m[1]) } };
    }
    return null;
  }

  return { routes, match, isBlocked };
}
