import crypto from 'node:crypto';

// Ветки (threads), привязанные к сообщениям в группах и каналах серверов.
export function initThreads({
  db,
  isMember = () => false,
  canAccessChannel = () => false,
  canInChannel = null,
  validateDiscussionPost = () => {},
  pushGroup = () => {},
  pushChannel = () => {},
} = {}) {
  const addCol = (table, name, type) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
  };
  addCol('messages', 'channel', 'TEXT');

  db.exec(`
    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      message_id INTEGER UNIQUE NOT NULL,
      grp INTEGER,
      channel TEXT,
      title TEXT NOT NULL,
      creator INTEGER NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL,
      updated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS threads_grp ON threads(grp, archived, updated);
    CREATE INDEX IF NOT EXISTS threads_channel ON threads(channel, archived, updated);
    CREATE TABLE IF NOT EXISTS thread_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      thread_id TEXT NOT NULL,
      sender INTEGER NOT NULL,
      text TEXT NOT NULL,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS thread_messages_tid ON thread_messages(thread_id, id);
  `);

  const getMsg = db.prepare('SELECT m.*, u.username AS sname FROM messages m LEFT JOIN users u ON u.id = m.sender WHERE m.id = ?');
  const getGroup = db.prepare('SELECT id, owner FROM groups WHERE id = ?');
  const getThreadById = db.prepare('SELECT * FROM threads WHERE id = ?');
  const getThreadByMsg = db.prepare('SELECT * FROM threads WHERE message_id = ?');
  const insertThread = db.prepare(
    'INSERT INTO threads (id, message_id, grp, channel, title, creator, archived, created, updated) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)'
  );
  const updateThreadArchive = db.prepare('UPDATE threads SET archived = ?, updated = ? WHERE id = ?');
  const touchThread = db.prepare('UPDATE threads SET updated = ? WHERE id = ?');
  const listByGroup = db.prepare('SELECT * FROM threads WHERE grp = ? ORDER BY archived ASC, updated DESC');
  const listByChannel = db.prepare('SELECT * FROM threads WHERE channel = ? ORDER BY archived ASC, updated DESC');
  const countThreadMsgs = db.prepare('SELECT COUNT(*) AS n FROM thread_messages WHERE thread_id = ?');
  const lastThreadMsg = db.prepare(`
    SELECT tm.*, u.username AS sname
    FROM thread_messages tm
    LEFT JOIN users u ON u.id = tm.sender
    WHERE tm.thread_id = ?
    ORDER BY tm.id DESC LIMIT 1
  `);
  const historyThreadMsgs = db.prepare(`
    SELECT tm.*, u.username AS sname, u.display AS sdisplay, u.avatar AS savatar
    FROM thread_messages tm
    LEFT JOIN users u ON u.id = tm.sender
    WHERE tm.thread_id = ? AND tm.id < ?
    ORDER BY tm.id DESC LIMIT ?
  `);
  const insertThreadMsg = db.prepare(
    'INSERT INTO thread_messages (thread_id, sender, text, created) VALUES (?, ?, ?, ?)'
  );

  function canAccessThread(me, t) {
    if (!t || !me) return false;
    if (t.channel) return Boolean(canAccessChannel(t.channel, me.id));
    if (t.grp) return Boolean(isMember(t.grp, me.id));
    return false;
  }

  function emitThread(t, event) {
    if (t.channel) {
      pushChannel(t.channel, { ...event, channel: t.channel });
    } else if (t.grp) {
      pushGroup(t.grp, { ...event, grp: t.grp, group: t.grp });
    }
  }

  function formatMsg(m) {
    return {
      id: m.id,
      threadId: m.thread_id,
      sender: m.sender,
      sname: m.sname || '',
      text: m.text,
      created: m.created,
      ...(m.sdisplay ? { display: m.sdisplay } : {}),
      ...(m.savatar ? { avatar: m.savatar } : {}),
    };
  }

  function formatThread(t) {
    const cnt = countThreadMsgs.get(t.id).n;
    const last = lastThreadMsg.get(t.id);
    const parent = getMsg.get(t.message_id);
    return {
      id: t.id,
      messageId: t.message_id,
      group: t.grp || null,
      grp: t.grp || null,
      channel: t.channel || null,
      title: t.title,
      creator: t.creator,
      archived: Boolean(t.archived),
      created: t.created,
      updated: t.updated,
      messageCount: cnt,
      lastMessage: last ? formatMsg(last) : null,
      parentMessage: parent
        ? { id: parent.id, sender: parent.sender, sname: parent.sname || '', text: parent.text, created: parent.created }
        : null,
    };
  }

  function getThreadMetaByMessages(messageIds) {
    const out = new Map();
    if (!Array.isArray(messageIds) || !messageIds.length) return out;
    const ph = messageIds.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT t.message_id AS mid, t.id AS threadId,
          (SELECT COUNT(*) FROM thread_messages tm WHERE tm.thread_id = t.id) AS cnt
         FROM threads t WHERE t.message_id IN (${ph})`
      )
      .all(...messageIds);
    for (const r of rows) out.set(r.mid, { threadId: r.threadId, threadCount: r.cnt });
    return out;
  }

  function extractId(url, params, idx = 3) {
    if (params?.id) return String(params.id);
    const parts = (url?.pathname || '').split('/');
    return parts[idx] || '';
  }

  const routes = {
    'POST /api/threads': async (me, b) => {
      const messageId = Number(b.messageId);
      if (!Number.isSafeInteger(messageId) || messageId < 1) throw [400, 'Неверный ID сообщения'];
      const m = getMsg.get(messageId);
      if (!m || m.kind) throw [404, 'Сообщение не найдено'];
      if (!m.grp && !m.channel) throw [400, 'Ветки доступны только в группах и каналах'];
      if (m.channel ? !canAccessChannel(m.channel, me.id) : !isMember(m.grp, me.id)) {
        throw [404, 'Сообщение не найдено'];
      }
      validateDiscussionPost(me, m.grp, m.channel);
      const existing = getThreadByMsg.get(m.id);
      if (existing) throw [409, 'Ветка для этого сообщения уже существует'];

      const rawTitle = String(b.title ?? '').trim().slice(0, 100);
      const title = rawTitle || String(m.text || '').trim().slice(0, 60) || 'Ветка';
      const id = crypto.randomBytes(8).toString('hex');
      const now = Date.now();
      insertThread.run(id, m.id, m.grp || null, m.channel || null, title, me.id, now, now);
      const row = getThreadById.get(id);
      const thread = formatThread(row);
      emitThread(row, { type: 'thread_created', thread });
      return { thread };
    },

    'GET /api/threads': async (me, _b, url) => {
      const channel = String(url.searchParams.get('channel') || '').trim();
      const group = Number(url.searchParams.get('group') || 0);
      if (channel) {
        if (!canAccessChannel(channel, me.id)) throw [404, 'Канал не найден'];
        return { threads: listByChannel.all(channel).map(formatThread) };
      }
      if (group) {
        if (!Number.isSafeInteger(group) || !isMember(group, me.id)) throw [404, 'Группа не найдена'];
        return { threads: listByGroup.all(group).map(formatThread) };
      }
      throw [400, 'Укажите group или channel'];
    },

    'GET /api/threads/:id/messages': async (me, _b, url, params) => {
      const id = extractId(url, params);
      const t = getThreadById.get(id);
      if (!canAccessThread(me, t)) throw [404, 'Ветка не найдена'];
      const before = Number(url?.searchParams?.get('before')) || Number.MAX_SAFE_INTEGER;
      const limit = Math.max(1, Math.min(100, Number(url?.searchParams?.get('limit')) || 50));
      const rows = historyThreadMsgs.all(t.id, before, limit).reverse();
      return { thread: formatThread(t), messages: rows.map(formatMsg) };
    },

    'POST /api/threads/:id/messages': async (me, b, url, params) => {
      const id = extractId(url, params);
      const t = getThreadById.get(id);
      if (!canAccessThread(me, t)) throw [404, 'Ветка не найдена'];
      if (t.archived) throw [400, 'Ветка в архиве'];
      const recordPost = validateDiscussionPost(me, t.grp, t.channel);
      const text = String(b.text ?? '').trim();
      if (!text) throw [400, 'Пустое сообщение'];
      if (text.length > 4000) throw [400, 'Сообщение слишком длинное'];
      const now = Date.now();
      const { lastInsertRowid } = insertThreadMsg.run(t.id, me.id, text, now);
      touchThread.run(now, t.id);
      recordPost?.();
      const message = {
        id: Number(lastInsertRowid),
        threadId: t.id,
        sender: me.id,
        sname: me.username || '',
        text,
        created: now,
      };
      const messageCount = countThreadMsgs.get(t.id).n;
      emitThread(t, {
        type: 'thread_message',
        threadId: t.id,
        messageId: t.message_id,
        message,
        messageCount,
      });
      return { message, messageCount };
    },

    'POST /api/threads/:id/archive': async (me, b, url, params) => {
      const id = extractId(url, params);
      const t = getThreadById.get(id);
      if (!canAccessThread(me, t)) throw [404, 'Ветка не найдена'];
      let allowed = t.creator === me.id;
      if (!allowed && t.grp) {
        const g = getGroup.get(t.grp);
        if (g && g.owner === me.id) allowed = true;
      }
      if (!allowed && t.channel && canInChannel) {
        allowed = Boolean(canInChannel(t.channel, me.id, 'MANAGE_THREADS'));
      }
      if (!allowed) throw [403, 'Нет прав на архивацию ветки'];

      const archived = b.archived === undefined ? 1 : b.archived ? 1 : 0;
      const now = Date.now();
      updateThreadArchive.run(archived, now, t.id);
      const updated = getThreadById.get(t.id);
      const thread = formatThread(updated);
      emitThread(updated, { type: 'thread_updated', thread });
      return { ok: true, thread };
    },
  };

  function match(method, pathname) {
    const exact = routes[`${method} ${pathname}`];
    if (exact) return { handler: exact, params: {} };
    let m;
    if ((m = /^\/api\/threads\/([^/]+)\/messages$/.exec(pathname))) {
      const key = `${method} /api/threads/:id/messages`;
      if (routes[key]) return { handler: routes[key], params: { id: m[1] } };
    }
    if ((m = /^\/api\/threads\/([^/]+)\/archive$/.exec(pathname)) && method === 'POST') {
      return { handler: routes['POST /api/threads/:id/archive'], params: { id: m[1] } };
    }
    return null;
  }

  return { routes, match, getThreadMetaByMessages };
}
