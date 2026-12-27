import crypto from 'node:crypto';

// Опросы в чате (личные сообщения, группы и каналы серверов).
export function initPolls({
  db,
  isFriend = () => false,
  isMember = () => false,
  canAccessChannel = () => false,
  validateDiscussionPost = () => {},
  push = () => {},
  pushGroup = () => {},
  pushChannel = () => {},
  isBlocked = () => false,
} = {}) {
  const addCol = (table, name, type) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
  };
  addCol('messages', 'channel', 'TEXT');

  db.exec(`
    CREATE TABLE IF NOT EXISTS polls (
      id TEXT PRIMARY KEY,
      message_id INTEGER,
      creator INTEGER NOT NULL,
      question TEXT NOT NULL,
      multi INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER,
      closed INTEGER NOT NULL DEFAULT 0,
      peer INTEGER,
      grp INTEGER,
      channel TEXT,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS polls_msg ON polls(message_id);
    CREATE TABLE IF NOT EXISTS poll_options (
      id TEXT PRIMARY KEY,
      poll_id TEXT NOT NULL,
      text TEXT NOT NULL,
      position INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS poll_options_poll ON poll_options(poll_id, position);
    CREATE TABLE IF NOT EXISTS poll_votes (
      poll_id TEXT NOT NULL,
      option_id TEXT NOT NULL,
      uid INTEGER NOT NULL,
      created INTEGER NOT NULL,
      PRIMARY KEY (poll_id, option_id, uid)
    );
    CREATE INDEX IF NOT EXISTS poll_votes_poll ON poll_votes(poll_id);
  `);

  const insertMsg = db.prepare(
    'INSERT INTO messages (sender, recipient, text, created, file, grp, kind, channel) VALUES (?, ?, ?, ?, NULL, ?, NULL, ?)'
  );
  const insertPoll = db.prepare(
    'INSERT INTO polls (id, message_id, creator, question, multi, expires_at, closed, peer, grp, channel, created) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)'
  );
  const insertOpt = db.prepare('INSERT INTO poll_options (id, poll_id, text, position) VALUES (?, ?, ?, ?)');
  const getPollQ = db.prepare('SELECT * FROM polls WHERE id = ?');
  const getPollByMsgQ = db.prepare('SELECT * FROM polls WHERE message_id = ?');
  const getOptsQ = db.prepare('SELECT * FROM poll_options WHERE poll_id = ? ORDER BY position ASC');
  const getOptQ = db.prepare('SELECT * FROM poll_options WHERE id = ? AND poll_id = ?');
  const getVotesQ = db.prepare(`
    SELECT v.option_id, v.uid, u.username
    FROM poll_votes v
    LEFT JOIN users u ON u.id = v.uid
    WHERE v.poll_id = ?
  `);
  const hasVoteQ = db.prepare('SELECT 1 FROM poll_votes WHERE poll_id = ? AND option_id = ? AND uid = ?');
  const addVoteQ = db.prepare('INSERT INTO poll_votes (poll_id, option_id, uid, created) VALUES (?, ?, ?, ?)');
  const delVoteQ = db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND option_id = ? AND uid = ?');
  const delUserVotesQ = db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND uid = ?');
  const closePollQ = db.prepare('UPDATE polls SET closed = 1 WHERE id = ?');

  function canAccessPoll(me, p) {
    if (!p || !me) return false;
    if (p.channel) return Boolean(canAccessChannel(p.channel, me.id));
    if (p.grp) return Boolean(isMember(p.grp, me.id));
    if (p.peer) return me.id === p.creator || me.id === p.peer;
    return me.id === p.creator;
  }

  function emitPoll(p, event) {
    if (p.channel) {
      pushChannel(p.channel, { ...event, channel: p.channel });
    } else if (p.grp) {
      pushGroup(p.grp, { ...event, grp: p.grp, group: p.grp });
    } else if (p.peer) {
      push(p.creator, { ...event, peer: p.peer });
      if (p.peer !== p.creator) push(p.peer, { ...event, peer: p.creator });
    } else {
      push(p.creator, event);
    }
  }

  function isClosed(p) {
    return Boolean(p.closed) || (p.expires_at != null && Date.now() >= p.expires_at);
  }

  function formatPoll(p, uid = null) {
    if (!p) return null;
    const opts = getOptsQ.all(p.id);
    const votes = getVotesQ.all(p.id);
    const byOpt = new Map();
    const uniqueVoters = new Set();
    const myVotes = [];
    for (const v of votes) {
      uniqueVoters.add(v.uid);
      if (uid != null && v.uid === uid) myVotes.push(v.option_id);
      if (!byOpt.has(v.option_id)) byOpt.set(v.option_id, []);
      byOpt.get(v.option_id).push(v);
    }
    const totalVotes = votes.length;
    return {
      id: p.id,
      messageId: p.message_id || null,
      creator: p.creator,
      question: p.question,
      multi: Boolean(p.multi),
      expiresAt: p.expires_at || null,
      closed: isClosed(p),
      peer: p.peer || null,
      group: p.grp || null,
      grp: p.grp || null,
      channel: p.channel || null,
      created: p.created,
      totalVotes,
      totalVoters: uniqueVoters.size,
      myVotes,
      options: opts.map((o) => {
        const list = byOpt.get(o.id) || [];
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
    };
  }

  function getPollByMessage(messageId, uid = null) {
    const p = getPollByMsgQ.get(messageId);
    return p ? formatPoll(p, uid) : null;
  }

  function getPollsByMessages(messageIds, uid = null) {
    const out = new Map();
    if (!Array.isArray(messageIds) || !messageIds.length) return out;
    const ph = messageIds.map(() => '?').join(',');
    const rows = db.prepare(`SELECT * FROM polls WHERE message_id IN (${ph})`).all(...messageIds);
    for (const p of rows) out.set(p.message_id, formatPoll(p, uid));
    return out;
  }

  function extractId(url, params) {
    if (params?.id) return String(params.id);
    const parts = (url?.pathname || '').split('/');
    return parts[3] || '';
  }

  const routes = {
    'POST /api/polls': async (me, b) => {
      const question = String(b.question ?? '').trim();
      if (!question || question.length > 300) throw [400, 'Укажите вопрос опроса (1–300 символов)'];
      const rawOpts = Array.isArray(b.options) ? b.options : [];
      const options = rawOpts.map((o) => String(o ?? '').trim()).filter(Boolean);
      if (options.length < 2 || options.length > 10) {
        throw [400, 'Опрос должен содержать от 2 до 10 вариантов'];
      }
      if (options.some((o) => o.length > 100)) {
        throw [400, 'Вариант ответа не должен превышать 100 символов'];
      }

      const channel = b.channel ? String(b.channel).trim() : '';
      const group = b.group ? Number(b.group) : 0;
      const peer = b.peer ? Number(b.peer) : 0;
      const targetCount = (channel ? 1 : 0) + (group ? 1 : 0) + (peer ? 1 : 0);
      if (targetCount !== 1) throw [400, 'Укажите ровно одну беседу (peer, group или channel)'];

      if (channel) {
        if (!canAccessChannel(channel, me.id)) throw [404, 'Канал не найден'];
      } else if (group) {
        if (!Number.isSafeInteger(group) || !isMember(group, me.id)) throw [404, 'Группа не найдена'];
      } else if (peer) {
        if (!Number.isSafeInteger(peer) || peer === me.id || !isFriend(me.id, peer)) {
          throw [403, 'Опросы в личке доступны только друзьям'];
        }
        if (isBlocked(me.id, peer)) throw [403, 'Пользователь заблокирован'];
      }

      const now = Date.now();
      const multi = b.multi ? 1 : 0;
      let expiresAt = null;
      if (b.expiresInSec != null && b.expiresInSec !== '') {
        const sec = Number(b.expiresInSec);
        if (!Number.isFinite(sec) || sec <= 0) throw [400, 'Неверный срок действия опроса'];
        expiresAt = now + Math.min(sec, 30 * 86400) * 1000;
      }

      const recordPost = validateDiscussionPost(me, group, channel);
      const pollId = crypto.randomBytes(8).toString('hex');
      const { lastInsertRowid } = insertMsg.run(
        me.id,
        peer || 0,
        question,
        now,
        group || null,
        channel || null
      );
      const messageId = Number(lastInsertRowid);
      insertPoll.run(pollId, messageId, me.id, question, multi, expiresAt, peer || null, group || null, channel || null, now);
      options.forEach((text, idx) => {
        const optId = crypto.randomBytes(6).toString('hex');
        insertOpt.run(optId, pollId, text, idx);
      });

      recordPost?.();
      const row = getPollQ.get(pollId);
      const poll = formatPoll(row, me.id);
      const publicPoll = formatPoll(row, null);
      emitPoll(row, { type: 'poll_created', poll: publicPoll, messageId });
      return { poll };
    },

    'POST /api/polls/:id/vote': async (me, b, url, params) => {
      const id = extractId(url, params);
      const p = getPollQ.get(id);
      if (!canAccessPoll(me, p)) throw [404, 'Опрос не найден'];
      if (isClosed(p)) throw [400, 'Опрос завершён'];
      const optionId = String(b.optionId ?? '').trim();
      if (!optionId || !getOptQ.get(optionId, p.id)) throw [400, 'Вариант ответа не найден'];

      if (hasVoteQ.get(p.id, optionId, me.id)) {
        delVoteQ.run(p.id, optionId, me.id);
      } else {
        if (!p.multi) delUserVotesQ.run(p.id, me.id);
        addVoteQ.run(p.id, optionId, me.id, Date.now());
      }

      const poll = formatPoll(p, me.id);
      emitPoll(p, { type: 'poll_vote', poll: formatPoll(p, null) });
      return { poll };
    },

    'POST /api/polls/:id/close': async (me, _b, url, params) => {
      const id = extractId(url, params);
      const p = getPollQ.get(id);
      if (!canAccessPoll(me, p)) throw [404, 'Опрос не найден'];
      if (p.creator !== me.id) throw [403, 'Закрыть опрос может только автор'];
      closePollQ.run(p.id);
      const updated = getPollQ.get(p.id);
      const poll = formatPoll(updated, me.id);
      emitPoll(updated, { type: 'poll_closed', poll: formatPoll(updated, null) });
      return { poll };
    },

    'GET /api/polls/:id': async (me, _b, url, params) => {
      const id = extractId(url, params);
      const p = getPollQ.get(id);
      if (!canAccessPoll(me, p)) throw [404, 'Опрос не найден'];
      return { poll: formatPoll(p, me.id) };
    },
  };

  function match(method, pathname) {
    const exact = routes[`${method} ${pathname}`];
    if (exact) return { handler: exact, params: {} };
    let m;
    if ((m = /^\/api\/polls\/([^/]+)\/vote$/.exec(pathname)) && method === 'POST') {
      return { handler: routes['POST /api/polls/:id/vote'], params: { id: m[1] } };
    }
    if ((m = /^\/api\/polls\/([^/]+)\/close$/.exec(pathname)) && method === 'POST') {
      return { handler: routes['POST /api/polls/:id/close'], params: { id: m[1] } };
    }
    if ((m = /^\/api\/polls\/([^/]+)$/.exec(pathname)) && method === 'GET') {
      return { handler: routes['GET /api/polls/:id'], params: { id: m[1] } };
    }
    return null;
  }

  return { routes, match, getPollByMessage, getPollsByMessages, formatPoll };
}
