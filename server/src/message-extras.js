// Расширения сообщений: редактирование, реакции, закрепление, поиск, пересылка и декорирование.
export function initMessageExtras({
  db,
  isFriend = () => false,
  isMember = () => false,
  push = () => {},
  pushGroup = () => {},
  pushChannel = () => {},
  canAccessChannel = () => false,
  canInChannel = null,
  prepareForwardFile,
  validateDiscussionPost = () => {},
  getAccessibleChannels = null,
  getPollByMessage = null,
  getPollsByMessages = null,
  getThreadMetaByMessages = null,
  isBlocked = () => false,
} = {}) {
  const addCol = (table, name, type) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
  };
  addCol('messages', 'edited', 'INTEGER');
  addCol('messages', 'channel', 'TEXT');
  addCol('messages', 'forwarded_from', 'INTEGER');

  db.exec(`
    CREATE TABLE IF NOT EXISTS message_reactions (
      message_id INTEGER NOT NULL,
      uid INTEGER NOT NULL,
      emoji TEXT NOT NULL,
      created INTEGER NOT NULL,
      PRIMARY KEY (message_id, uid, emoji)
    );
    CREATE INDEX IF NOT EXISTS message_reactions_msg ON message_reactions(message_id);
    CREATE TABLE IF NOT EXISTS pinned_messages (
      conv TEXT NOT NULL,
      message_id INTEGER NOT NULL,
      pinned_by INTEGER NOT NULL,
      pinned_at INTEGER NOT NULL,
      PRIMARY KEY (conv, message_id)
    );
    CREATE INDEX IF NOT EXISTS pinned_messages_msg ON pinned_messages(message_id);
  `);

  const hasTable = (name) =>
    Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));

  const getMsgFull = db.prepare(`
    SELECT m.*, u.username AS sname,
      f.name AS fname, f.size AS fsize, f.type AS ftype, f.w AS fw, f.h AS fh,
      f.gif AS fgif, f.media AS fmedia, f.duration AS fduration
    FROM messages m
    LEFT JOIN users u ON u.id = m.sender
    LEFT JOIN files f ON f.id = m.file
    WHERE m.id = ?
  `);
  const updateMsgEdit = db.prepare('UPDATE messages SET text = ?, edited = ? WHERE id = ?');
  const getEdited = db.prepare('SELECT edited FROM messages WHERE id = ?');
  const hasReaction = db.prepare('SELECT 1 FROM message_reactions WHERE message_id = ? AND uid = ? AND emoji = ?');
  const addReaction = db.prepare('INSERT INTO message_reactions (message_id, uid, emoji, created) VALUES (?, ?, ?, ?)');
  const delReaction = db.prepare('DELETE FROM message_reactions WHERE message_id = ? AND uid = ? AND emoji = ?');
  const countEmojis = db.prepare('SELECT COUNT(DISTINCT emoji) AS n FROM message_reactions WHERE message_id = ?');
  const reactionsForMsg = db.prepare(`
    SELECT r.emoji, r.uid, r.created, u.username
    FROM message_reactions r
    LEFT JOIN users u ON u.id = r.uid
    WHERE r.message_id = ?
    ORDER BY r.created ASC
  `);
  const pinCount = db.prepare('SELECT COUNT(*) AS n FROM pinned_messages WHERE conv = ?');
  const upsertPin = db.prepare(`
    INSERT INTO pinned_messages (conv, message_id, pinned_by, pinned_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(conv, message_id) DO UPDATE SET pinned_by = excluded.pinned_by, pinned_at = excluded.pinned_at
  `);
  const delPin = db.prepare('DELETE FROM pinned_messages WHERE conv = ? AND message_id = ?');
  const isPinnedQ = db.prepare('SELECT 1 FROM pinned_messages WHERE message_id = ?');
  const listPinsQ = db.prepare(`
    SELECT p.pinned_by AS pinnedBy, p.pinned_at AS pinnedAt,
      m.*, u.username AS sname,
      f.name AS fname, f.size AS fsize, f.type AS ftype, f.w AS fw, f.h AS fh,
      f.gif AS fgif, f.media AS fmedia, f.duration AS fduration
    FROM pinned_messages p
    JOIN messages m ON m.id = p.message_id
    LEFT JOIN users u ON u.id = m.sender
    LEFT JOIN files f ON f.id = m.file
    WHERE p.conv = ?
    ORDER BY p.pinned_at DESC
  `);
  const insertForward = db.prepare(`
    INSERT INTO messages (sender, recipient, text, created, file, grp, kind, channel, forwarded_from)
    VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
  `);
  const userByName = db.prepare('SELECT id FROM users WHERE username = ?');
  const userGroups = db.prepare('SELECT grp FROM group_members WHERE uid = ?');

  const MAX_LEN = 4000;
  const MAX_EMOJIS_PER_MSG = 20;
  const MAX_PINS_PER_CONV = 50;

  function canAccessMessage(me, m) {
    if (!m || !me) return false;
    if (m.channel) return Boolean(canAccessChannel(m.channel, me.id));
    if (m.grp) return Boolean(isMember(m.grp, me.id));
    return m.sender === me.id || m.recipient === me.id;
  }

  function convOfMessage(m) {
    if (m.channel) return 'c' + m.channel;
    if (m.grp) return 'g' + m.grp;
    return 'd' + [m.sender, m.recipient].sort((a, b) => a - b).join('-');
  }

  function emitForMessage(m, event) {
    if (m.channel) {
      pushChannel(m.channel, { ...event, channel: m.channel });
    } else if (m.grp) {
      pushGroup(m.grp, { ...event, grp: m.grp, group: m.grp });
    } else {
      push(m.sender, { ...event, peer: m.recipient });
      if (m.recipient && m.recipient !== m.sender) {
        push(m.recipient, { ...event, peer: m.sender });
      }
    }
  }

  function groupReactions(rows) {
    const map = new Map();
    for (const r of rows) {
      let entry = map.get(r.emoji);
      if (!entry) {
        entry = { emoji: r.emoji, count: 0, users: [], userIds: [] };
        map.set(r.emoji, entry);
      }
      entry.count += 1;
      entry.users.push(r.username || String(r.uid));
      entry.userIds.push(r.uid);
    }
    return [...map.values()];
  }

  function getReactions(messageId) {
    return groupReactions(reactionsForMsg.all(messageId));
  }

  function formatRow(m) {
    return {
      id: m.id,
      sender: m.sender,
      recipient: m.recipient,
      text: m.text,
      created: m.created,
      edited: m.edited || null,
      file: m.file
        ? {
            id: m.file,
            name: m.fname,
            size: m.fsize,
            type: m.ftype,
            w: m.fw,
            h: m.fh,
            gif: m.fgif || null,
            media: m.fmedia || null,
            duration: m.fduration || null,
          }
        : null,
      reply: m.reply ?? null,
      ...(m.grp ? { grp: m.grp, kind: m.kind || null, sname: m.sname } : {}),
      ...(m.channel ? { channel: m.channel, sname: m.sname } : {}),
      ...(m.forwarded_from ? { forwardedFrom: m.forwarded_from } : {}),
      ...(m.sname && !m.grp && !m.channel ? { sname: m.sname } : {}),
    };
  }

  function queryThreadMeta(ids) {
    if (getThreadMetaByMessages) return getThreadMetaByMessages(ids);
    const out = new Map();
    if (!ids.length || !hasTable('threads') || !hasTable('thread_messages')) return out;
    const ph = ids.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT t.message_id AS mid, t.id AS threadId,
          (SELECT COUNT(*) FROM thread_messages tm WHERE tm.thread_id = t.id) AS cnt
         FROM threads t WHERE t.message_id IN (${ph})`
      )
      .all(...ids);
    for (const r of rows) out.set(r.mid, { threadId: r.threadId, threadCount: r.cnt });
    return out;
  }

  function queryPolls(ids, uid) {
    if (getPollsByMessages) return getPollsByMessages(ids, uid);
    const out = new Map();
    if (!ids.length) return out;
    if (getPollByMessage) {
      for (const id of ids) {
        const p = getPollByMessage(id, uid);
        if (p) out.set(id, p);
      }
      return out;
    }
    if (!hasTable('polls') || !hasTable('poll_options') || !hasTable('poll_votes')) return out;
    const ph = ids.map(() => '?').join(',');
    const polls = db.prepare(`SELECT * FROM polls WHERE message_id IN (${ph})`).all(...ids);
    for (const p of polls) {
      const opts = db.prepare('SELECT * FROM poll_options WHERE poll_id = ? ORDER BY position ASC').all(p.id);
      const votes = db
        .prepare(
          'SELECT v.option_id, v.uid, u.username FROM poll_votes v LEFT JOIN users u ON u.id = v.uid WHERE v.poll_id = ?'
        )
        .all(p.id);
      const votersByOpt = new Map();
      const uniqueVoters = new Set();
      const myVotes = [];
      for (const v of votes) {
        uniqueVoters.add(v.uid);
        if (uid != null && v.uid === uid) myVotes.push(v.option_id);
        if (!votersByOpt.has(v.option_id)) votersByOpt.set(v.option_id, []);
        votersByOpt.get(v.option_id).push(v);
      }
      const totalVotes = votes.length;
      out.set(p.message_id, {
        id: p.id,
        messageId: p.message_id,
        creator: p.creator,
        question: p.question,
        multi: Boolean(p.multi),
        expiresAt: p.expires_at || null,
        closed: Boolean(p.closed) || (p.expires_at != null && Date.now() >= p.expires_at),
        created: p.created,
        totalVotes,
        totalVoters: uniqueVoters.size,
        myVotes,
        options: opts.map((o) => {
          const list = votersByOpt.get(o.id) || [];
          return {
            id: o.id,
            text: o.text,
            votes: list.length,
            percent: totalVotes ? Math.round((list.length / totalVotes) * 100) : 0,
            voters: list.map((x) => x.username || String(x.uid)),
            voterIds: list.map((x) => x.uid),
            voted: uid != null && list.some((x) => x.uid === uid),
          };
        }),
      });
    }
    return out;
  }

  function decorate(msg, uid = null) {
    if (!msg) return msg;
    const edited = msg.edited !== undefined ? msg.edited || null : getEdited.get(msg.id)?.edited || null;
    const reactions = getReactions(msg.id);
    const pinned = Boolean(isPinnedQ.get(msg.id));
    const tmeta = queryThreadMeta([msg.id]).get(msg.id);
    const poll = queryPolls([msg.id], uid).get(msg.id) || null;
    return {
      ...msg,
      edited,
      reactions,
      pinned,
      threadCount: tmeta ? tmeta.threadCount : 0,
      ...(tmeta ? { threadId: tmeta.threadId } : {}),
      poll,
    };
  }

  function decorateMany(msgs, uid = null) {
    if (!Array.isArray(msgs) || !msgs.length) return [];
    const ids = msgs.map((m) => m.id).filter((id) => Number.isSafeInteger(id));
    if (!ids.length) return msgs.map((m) => decorate(m, uid));
    const ph = ids.map(() => '?').join(',');

    const editedMap = new Map();
    const missingEdited = msgs.filter((m) => m.edited === undefined).map((m) => m.id);
    if (missingEdited.length) {
      const eph = missingEdited.map(() => '?').join(',');
      for (const r of db.prepare(`SELECT id, edited FROM messages WHERE id IN (${eph})`).all(...missingEdited)) {
        editedMap.set(r.id, r.edited || null);
      }
    }

    const reactRows = db
      .prepare(
        `SELECT r.message_id, r.emoji, r.uid, r.created, u.username
         FROM message_reactions r
         LEFT JOIN users u ON u.id = r.uid
         WHERE r.message_id IN (${ph})
         ORDER BY r.created ASC`
      )
      .all(...ids);
    const reactByMsg = new Map();
    for (const r of reactRows) {
      if (!reactByMsg.has(r.message_id)) reactByMsg.set(r.message_id, []);
      reactByMsg.get(r.message_id).push(r);
    }

    const pinnedSet = new Set(
      db
        .prepare(`SELECT message_id FROM pinned_messages WHERE message_id IN (${ph})`)
        .all(...ids)
        .map((r) => r.message_id)
    );

    const threadMap = queryThreadMeta(ids);
    const pollMap = queryPolls(ids, uid);

    return msgs.map((m) => {
      const edited = m.edited !== undefined ? m.edited || null : editedMap.get(m.id) ?? null;
      const tmeta = threadMap.get(m.id);
      return {
        ...m,
        edited,
        reactions: groupReactions(reactByMsg.get(m.id) || []),
        pinned: pinnedSet.has(m.id),
        threadCount: tmeta ? tmeta.threadCount : 0,
        ...(tmeta ? { threadId: tmeta.threadId } : {}),
        poll: pollMap.get(m.id) || null,
      };
    });
  }

  function resolveConvParam(me, params) {
    const channel = params.channel ? String(params.channel).trim() : '';
    const group = params.group ? Number(params.group) : 0;
    const peer = params.peer ? Number(params.peer) : 0;
    if (channel) {
      if (!canAccessChannel(channel, me.id)) throw [404, 'Канал не найден'];
      return { conv: 'c' + channel, channel, group: 0, peer: 0 };
    }
    if (group) {
      if (!Number.isSafeInteger(group) || group < 1 || !isMember(group, me.id)) throw [404, 'Группа не найдена'];
      return { conv: 'g' + group, channel: '', group, peer: 0 };
    }
    if (peer) {
      if (!Number.isSafeInteger(peer) || peer < 1 || peer === me.id || !isFriend(me.id, peer)) {
        throw [404, 'Беседа не найдена'];
      }
      return { conv: 'd' + [me.id, peer].sort((a, b) => a - b).join('-'), channel: '', group: 0, peer };
    }
    throw [400, 'Укажите беседу'];
  }

  function accessibleChannelIds(uid) {
    if (getAccessibleChannels) return getAccessibleChannels(uid);
    if (!hasTable('server_channels') || !hasTable('server_members')) return [];
    return db
      .prepare(
        `SELECT c.id FROM server_channels c
         JOIN server_members sm ON sm.server_id = c.server_id
         WHERE sm.uid = ?`
      )
      .all(uid)
      .map((r) => r.id);
  }

  const routes = {
    'POST /api/messages/edit': async (me, b) => {
      const id = Number(b.id);
      if (!Number.isSafeInteger(id) || id < 1) throw [400, 'Неверный ID сообщения'];
      const m = getMsgFull.get(id);
      if (!m || m.kind || !canAccessMessage(me, m)) throw [404, 'Сообщение не найдено'];
      if (m.sender !== me.id) throw [403, 'Редактировать можно только свои сообщения'];
      if (hasTable('polls') && db.prepare('SELECT 1 FROM polls WHERE message_id = ?').get(m.id)) {
        throw [400, 'Опубликованный опрос нельзя редактировать'];
      }
      const text = String(b.text ?? '').trim();
      if (!text) throw [400, 'Сообщение не может быть пустым'];
      if (text.length > MAX_LEN) throw [400, `Сообщение не должно превышать ${MAX_LEN} символов`];
      const edited = Date.now();
      updateMsgEdit.run(text, edited, m.id);
      emitForMessage(m, { type: 'message_edited', id: m.id, text, edited });
      return { ok: true, id: m.id, text, edited };
    },

    'POST /api/messages/react': async (me, b) => {
      const id = Number(b.id);
      if (!Number.isSafeInteger(id) || id < 1) throw [400, 'Неверный ID сообщения'];
      const m = getMsgFull.get(id);
      if (!m || m.kind || !canAccessMessage(me, m)) throw [404, 'Сообщение не найдено'];
      const emoji = String(b.emoji ?? '').trim();
      if (!emoji || emoji.length > 32) throw [400, 'Неверный эмодзи'];
      if (hasReaction.get(m.id, me.id, emoji)) {
        delReaction.run(m.id, me.id, emoji);
      } else {
        const distinct = countEmojis.get(m.id).n;
        const alreadyHasEmoji = db
          .prepare('SELECT 1 FROM message_reactions WHERE message_id = ? AND emoji = ?')
          .get(m.id, emoji);
        if (!alreadyHasEmoji && distinct >= MAX_EMOJIS_PER_MSG) {
          throw [400, `Максимум ${MAX_EMOJIS_PER_MSG} разных реакций на сообщение`];
        }
        addReaction.run(m.id, me.id, emoji, Date.now());
      }
      const reactions = getReactions(m.id);
      emitForMessage(m, { type: 'reaction_update', id: m.id, reactions });
      return { ok: true, id: m.id, reactions };
    },

    'POST /api/messages/pin': async (me, b) => {
      const id = Number(b.id);
      if (!Number.isSafeInteger(id) || id < 1) throw [400, 'Неверный ID сообщения'];
      const m = getMsgFull.get(id);
      if (!m || m.kind || !canAccessMessage(me, m)) throw [404, 'Сообщение не найдено'];
      if (m.channel && canInChannel && !canInChannel(m.channel, me.id, 'PIN_MESSAGES')) {
        throw [403, 'Нет прав на закрепление сообщений'];
      }
      const conv = convOfMessage(m);
      const pinned = Boolean(b.pinned);
      if (pinned) {
        const already = db
          .prepare('SELECT 1 FROM pinned_messages WHERE conv = ? AND message_id = ?')
          .get(conv, m.id);
        if (!already && pinCount.get(conv).n >= MAX_PINS_PER_CONV) {
          throw [400, `В беседе не больше ${MAX_PINS_PER_CONV} закреплённых сообщений`];
        }
        upsertPin.run(conv, m.id, me.id, Date.now());
      } else {
        delPin.run(conv, m.id);
      }
      emitForMessage(m, { type: 'pin_update', id: m.id, pinned, conv });
      return { ok: true, id: m.id, pinned };
    },

    'GET /api/messages/pins': async (me, _b, url) => {
      const t = resolveConvParam(me, Object.fromEntries(url.searchParams));
      const rows = listPinsQ.all(t.conv);
      const formatted = decorateMany(rows.map(formatRow), me.id);
      const pins = formatted.map((msg, i) => ({
        ...msg,
        pinnedBy: rows[i].pinnedBy,
        pinnedAt: rows[i].pinnedAt,
      }));
      return { pins };
    },

    'GET /api/messages/search': async (me, _b, url) => {
      const sp = url.searchParams;
      const qStr = String(sp.get('q') || '').trim();
      const channel = String(sp.get('channel') || '').trim();
      const group = Number(sp.get('group') || 0);
      const peer = Number(sp.get('peer') || 0);
      const fromParam = String(sp.get('from') || '').trim();
      const has = String(sp.get('has') || '').trim().toLowerCase();
      const before = Number(sp.get('before') || 0);
      const limit = Math.max(1, Math.min(50, Number(sp.get('limit')) || 25));

      const where = ['m.kind IS NULL'];
      const args = [];

      if (channel) {
        if (!canAccessChannel(channel, me.id)) throw [404, 'Канал не найден'];
        where.push('m.channel = ?');
        args.push(channel);
      } else if (group) {
        if (!Number.isSafeInteger(group) || !isMember(group, me.id)) throw [404, 'Группа не найдена'];
        where.push('m.grp = ?');
        args.push(group);
      } else if (peer) {
        if (!Number.isSafeInteger(peer) || peer === me.id || !isFriend(me.id, peer)) {
          throw [404, 'Беседа не найдена'];
        }
        where.push('m.grp IS NULL AND m.channel IS NULL AND ((m.sender = ? AND m.recipient = ?) OR (m.sender = ? AND m.recipient = ?))');
        args.push(me.id, peer, peer, me.id);
      } else {
        // Глобальный поиск только по доступным пользователю беседам
        const scopes = ['(m.grp IS NULL AND m.channel IS NULL AND (m.sender = ? OR m.recipient = ?))'];
        args.push(me.id, me.id);
        const gids = userGroups.all(me.id).map((r) => r.grp);
        if (gids.length) {
          scopes.push(`m.grp IN (${gids.map(() => '?').join(',')})`);
          args.push(...gids);
        }
        const cids = accessibleChannelIds(me.id);
        if (cids.length) {
          scopes.push(`m.channel IN (${cids.map(() => '?').join(',')})`);
          args.push(...cids);
        }
        where.push(`(${scopes.join(' OR ')})`);
      }

      if (fromParam) {
        let fromId = Number(fromParam);
        if (!Number.isSafeInteger(fromId) || fromId < 1) {
          fromId = userByName.get(fromParam)?.id || -1;
        }
        where.push('m.sender = ?');
        args.push(fromId);
      }

      if (has) {
        if (has === 'file') {
          where.push('m.file IS NOT NULL');
        } else if (has === 'image') {
          where.push("f.type LIKE 'image/%'");
        } else if (has === 'voice') {
          where.push("f.media = 'voice'");
        } else if (has === 'link') {
          where.push("(m.text LIKE '%http://%' OR m.text LIKE '%https://%')");
        } else {
          throw [400, 'Неизвестный фильтр has (допустимо: file, image, voice, link)'];
        }
      }

      if (before > 0 && Number.isSafeInteger(before)) {
        where.push('m.id < ?');
        args.push(before);
      }

      const asciiOnly = /^[\x00-\x7f]*$/.test(qStr);
      if (qStr && asciiOnly) {
        const escaped = qStr.replace(/[\\%_]/g, '\\$&');
        where.push("(m.text LIKE ? ESCAPE '\\' OR f.name LIKE ? ESCAPE '\\')");
        args.push(`%${escaped}%`, `%${escaped}%`);
      }

      const baseSql = `
        FROM messages m
        LEFT JOIN users u ON u.id = m.sender
        LEFT JOIN files f ON f.id = m.file
        WHERE ${where.join(' AND ')}
      `;

      let rows;
      let total;
      if (qStr && !asciiOnly) {
        const needle = qStr.toLowerCase();
        const all = db
          .prepare(
            `SELECT m.*, u.username AS sname,
              f.name AS fname, f.size AS fsize, f.type AS ftype, f.w AS fw, f.h AS fh,
              f.gif AS fgif, f.media AS fmedia, f.duration AS fduration
             ${baseSql}
             ORDER BY m.id DESC`
          )
          .all(...args)
          .filter(
            (r) =>
              String(r.text || '').toLowerCase().includes(needle) ||
              String(r.fname || '').toLowerCase().includes(needle)
          );
        total = all.length;
        rows = all.slice(0, limit);
      } else {
        total = db.prepare(`SELECT COUNT(*) AS n ${baseSql}`).get(...args).n;
        rows = db
          .prepare(
            `SELECT m.*, u.username AS sname,
              f.name AS fname, f.size AS fsize, f.type AS ftype, f.w AS fw, f.h AS fh,
              f.gif AS fgif, f.media AS fmedia, f.duration AS fduration
             ${baseSql}
             ORDER BY m.id DESC LIMIT ?`
          )
          .all(...args, limit);
      }

      return { messages: decorateMany(rows.map(formatRow), me.id), total };
    },

    'POST /api/messages/forward': async (me, b) => {
      const id = Number(b.id);
      if (!Number.isSafeInteger(id) || id < 1) throw [400, 'Неверный ID сообщения'];
      const src = getMsgFull.get(id);
      if (!src || src.kind || !canAccessMessage(me, src)) throw [404, 'Сообщение не найдено'];

      const toPeer = b.toPeer ? Number(b.toPeer) : 0;
      const toGroup = b.toGroup ? Number(b.toGroup) : 0;
      const toChannel = b.toChannel ? String(b.toChannel).trim() : '';
      const destCount = (toPeer ? 1 : 0) + (toGroup ? 1 : 0) + (toChannel ? 1 : 0);
      if (destCount !== 1) throw [400, 'Укажите ровно одного получателя (toPeer, toGroup или toChannel)'];

      if (toPeer) {
        if (!Number.isSafeInteger(toPeer) || toPeer === me.id || !isFriend(me.id, toPeer)) {
          throw [403, 'Пересылать в личку можно только друзьям'];
        }
        if (isBlocked(me.id, toPeer)) throw [403, 'Пользователь заблокирован'];
      } else if (toGroup) {
        if (!Number.isSafeInteger(toGroup) || !isMember(toGroup, me.id)) {
          throw [404, 'Группа не найдена'];
        }
      } else if (toChannel) {
        if (!canAccessChannel(toChannel, me.id)) throw [404, 'Канал не найден'];
        if (canInChannel && !canInChannel(toChannel, me.id, 'SEND_MESSAGES')) {
          throw [403, 'Нет прав на отправку сообщений в канал'];
        }
      }

      if (src.file && !prepareForwardFile) throw [400, 'Пересылка вложений недоступна'];
      if (!src.file && !src.text) throw [400, 'Нечего пересылать'];
      const file = src.file ? await prepareForwardFile(me, src.file, toPeer, toGroup, toChannel) : null;
      let newId;
      try {
        const recordPost = validateDiscussionPost(me, toGroup, toChannel);
        const created = Date.now();
        db.exec('BEGIN');
        try {
          file?.save(created);
          const row = insertForward.run(me.id, toPeer || 0, src.text || '', created, file?.id ?? null,
            toGroup || null, toChannel || null, src.id);
          newId = Number(row.lastInsertRowid);
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
        recordPost?.();
      } catch (err) {
        file?.discard();
        throw err;
      }
      const inserted = getMsgFull.get(newId);
      const message = decorate(formatRow(inserted), me.id);

      if (toChannel) {
        pushChannel(toChannel, { type: 'channel_message', channel: toChannel, msg: message, message });
      } else if (toGroup) {
        pushGroup(toGroup, { type: 'message', msg: message });
      } else {
        push(toPeer, { type: 'message', msg: message });
        push(me.id, { type: 'message', msg: message });
      }
      return { ok: true, message };
    },
  };

  function match(method, pathname) {
    const handler = routes[`${method} ${pathname}`];
    return handler ? { handler, params: {} } : null;
  }

  return { routes, match, decorate, decorateMany, getReactions };
}
