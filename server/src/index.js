// Startrack API: аккаунты, друзья, личные сообщения, группы и файлы, сигналинг звонков.
// Медиа звонков идёт через LiveKit SFU. Диагностический показ экрана использует API отдельно.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';
import { WebSocketServer } from 'ws';
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { initVerity } from './verity.js';
import { initApps } from './apps.js';
import { createDirectCalls } from './direct-calls.js';
import { createTyping } from './typing.js';
import { createSupportScreens } from './support-screens.js';
import { initChatFeatures, prepareDmHistory } from './chat-features.js';
import { serveWeb } from './web.js';
import { createYoutubeRelay } from './youtube-relay.js';
import { PERMS } from './roles.js';
import { initServers } from './servers.js';
import { initInvites } from './invites.js';
import { initSocial } from './social.js';
import { initThreads } from './threads.js';
import { initPolls } from './polls.js';
import { initMessageExtras } from './message-extras.js';

const PORT = Number(process.env.PORT || 8080);
const DATA_DIR = process.env.DATA_DIR || './data';
const SECRET = process.env.APP_SECRET || 'dev-secret-change-me';
const LK_URL = process.env.LIVEKIT_URL || 'ws://localhost:7880';
const LK_KEY = process.env.LIVEKIT_API_KEY || 'devkey';
const LK_SECRET = process.env.LIVEKIT_API_SECRET || 'secret';
// API LiveKit с этой же машины (LIVEKIT_URL — публичный адрес для клиентов)
const lk = new RoomServiceClient(process.env.LIVEKIT_API_HOST || 'http://127.0.0.1:7880', LK_KEY, LK_SECRET);
const MAX_GROUP = 50; // участников в группе, как в Discord

const FILES_DIR = path.join(DATA_DIR, 'files');
const MAX_FILE = 500 * 1024 * 1024;
const MIN_FREE = 1024 * 1024 * 1024; // сколько места оставляем на диске сервера

fs.mkdirSync(FILES_DIR, { recursive: true });
const RINGTONE = path.join(DATA_DIR, 'ringtone.mp3');
const db = new DatabaseSync(path.join(DATA_DIR, 'startrack.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    pass TEXT NOT NULL,
    created INTEGER NOT NULL
  );
  -- status: 'pending' (a -> b заявка) или 'accepted'
  CREATE TABLE IF NOT EXISTS friends (
    a INTEGER NOT NULL, b INTEGER NOT NULL, status TEXT NOT NULL,
    PRIMARY KEY (a, b)
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender INTEGER NOT NULL, recipient INTEGER NOT NULL,
    text TEXT NOT NULL, created INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS messages_pair ON messages (sender, recipient, id);
  -- вложения: сам файл лежит в DATA_DIR/files/<id>; w/h — размер картинки/видео для превью
  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY, sender INTEGER NOT NULL, recipient INTEGER NOT NULL,
    name TEXT NOT NULL, size INTEGER NOT NULL, type TEXT NOT NULL, w INTEGER, h INTEGER, created INTEGER NOT NULL
  );
  -- групповые чаты; name пустое — клиент показывает ники участников
  CREATE TABLE IF NOT EXISTS groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, owner INTEGER NOT NULL, created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS group_members (
    grp INTEGER NOT NULL, uid INTEGER NOT NULL, joined INTEGER NOT NULL,
    PRIMARY KEY (grp, uid)
  );
  CREATE INDEX IF NOT EXISTS group_members_uid ON group_members (uid);
`);
const addColumn = (table, col, type) => {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col))
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
};
addColumn('messages', 'file', 'TEXT');
// сообщения группы: recipient = 0, grp = id группы; kind — системное сообщение (create/add/leave/kick/rename/call)
addColumn('messages', 'grp', 'INTEGER');
addColumn('messages', 'kind', 'TEXT');
addColumn('messages', 'pinned_at', 'INTEGER');
addColumn('messages', 'pinned_by', 'INTEGER');
addColumn('messages', 'album', 'TEXT');
addColumn('files', 'grp', 'INTEGER');
addColumn('files', 'media', 'TEXT');
addColumn('files', 'duration', 'REAL');
addColumn('messages', 'reply', 'INTEGER');
addColumn('messages', 'channel', 'TEXT');
addColumn('messages', 'edited', 'INTEGER');
addColumn('messages', 'client_id', 'TEXT');
addColumn('files', 'channel', 'TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS messages_delivery ON messages (sender, client_id) WHERE client_id IS NOT NULL');
db.exec('CREATE INDEX IF NOT EXISTS files_channel ON files (channel) WHERE channel IS NOT NULL');
db.exec('CREATE INDEX IF NOT EXISTS messages_grp ON messages (grp, id)');
db.exec('CREATE INDEX IF NOT EXISTS messages_album ON messages (album)');
db.exec('CREATE INDEX IF NOT EXISTS messages_pin_grp ON messages (grp, pinned_at)');
// профиль как в Discord: отображаемое имя, «обо мне», местоимения, свой статус («пузырь» у аватарки),
// аватарка и баннер (файлы в DATA_DIR/avatars) или цвет баннера; status — выбранный онлайн-статус
for (const col of ['display', 'bio', 'pronouns', 'custom', 'avatar', 'banner', 'bcolor', 'status']) addColumn('users', col, 'TEXT');
// музыка в профиле и версия пользовательского соглашения
addColumn('users', 'music', 'TEXT');
addColumn('users', 'music_title', 'TEXT');
addColumn('users', 'tos_ver', 'INTEGER NOT NULL DEFAULT 0');
// расширенные настройки и права групп в стиле Discord
addColumn('groups', 'icon', 'TEXT');
addColumn('groups', 'description', 'TEXT');
addColumn('groups', 'perms', 'TEXT');
addColumn('group_members', 'role', "TEXT NOT NULL DEFAULT 'member'");
addColumn('group_members', 'tag', 'TEXT');
addColumn('group_members', 'tag_color', 'TEXT');
addColumn('group_members', 'muted_until', 'INTEGER NOT NULL DEFAULT 0');
// sha256 гифки во вложении: по нему клиент видит, что она уже в избранном
addColumn('files', 'gif', 'TEXT');
db.exec(`
  -- избранные гифки; файл — DATA_DIR/gifs/<hash>.gif, одинаковые гифки хранятся один раз
  CREATE TABLE IF NOT EXISTS gifs (
    uid INTEGER NOT NULL, hash TEXT NOT NULL, w INTEGER, h INTEGER, size INTEGER NOT NULL, created INTEGER NOT NULL,
    PRIMARY KEY (uid, hash)
  );
  -- звуки звуковой панели: файл DATA_DIR/sounds/<file>, vol — громкость 0..1
  CREATE TABLE IF NOT EXISTS sounds (
    id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER NOT NULL, name TEXT NOT NULL, emoji TEXT NOT NULL,
    file TEXT NOT NULL, vol REAL NOT NULL, created INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sounds_uid ON sounds (uid);
  -- чёрный список групп (баны)
  CREATE TABLE IF NOT EXISTS group_bans (
    grp INTEGER NOT NULL, uid INTEGER NOT NULL, banned_by INTEGER NOT NULL,
    reason TEXT, created INTEGER NOT NULL,
    PRIMARY KEY (grp, uid)
  );
  CREATE INDEX IF NOT EXISTS group_bans_grp ON group_bans (grp);
  -- журнал действий админа
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor TEXT NOT NULL,
    action TEXT NOT NULL, target INTEGER, details TEXT
  );
`);
// banned — когда заблокирован (NULL — нет); tokver — версия токенов, +1 = выйти на всех устройствах;
// seen — последняя активность (вход, подключение и отключение WebSocket)
addColumn('users', 'banned', 'INTEGER');
addColumn('users', 'ban_reason', 'TEXT');
addColumn('users', 'tokver', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'seen', 'INTEGER');
addColumn('users', 'voice_muted', 'INTEGER NOT NULL DEFAULT 0');

const AVATARS_DIR = path.join(DATA_DIR, 'avatars');
const GIFS_DIR = path.join(DATA_DIR, 'gifs');
const SOUNDS_DIR = path.join(DATA_DIR, 'sounds');
for (const dir of [AVATARS_DIR, GIFS_DIR, SOUNDS_DIR]) fs.mkdirSync(dir, { recursive: true });
const MAX_GIF = 25 * 1024 * 1024;
const MAX_GIFS = 500; // избранных гифок у одного человека
const MAX_SOUND = 1024 * 1024;
const MAX_SOUNDS = 50;
const MAX_MUSIC = 15 * 1024 * 1024; // трек в профиле до 15 МБ
const SOUND_EXT = { 'audio/wav': 'wav', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg' };
const MAX_IMAGE = 8 * 1024 * 1024;
const IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const STATUSES = ['online', 'idle', 'dnd', 'invisible'];

// поля пользователя, которые видят другие
const PUB = ['id', 'username', 'display', 'bio', 'pronouns', 'custom', 'avatar', 'banner', 'bcolor', 'status', 'created', 'music', 'music_title', 'tos_ver'];
const cols = (t) => PUB.map((c) => `${t}.${c}`).join(', ');

const q = {
  userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
  userById: db.prepare(`SELECT ${cols('users')} FROM users WHERE id = ?`),
  userPassById: db.prepare('SELECT pass, tokver FROM users WHERE id = ?'),
  setPass: db.prepare('UPDATE users SET pass = ?, tokver = tokver + 1 WHERE id = ?'),
  authUser: db.prepare(`SELECT ${cols('users')}, banned, tokver, voice_muted FROM users WHERE id = ?`),
  seen: db.prepare('UPDATE users SET seen = ? WHERE id = ?'),
  addUser: db.prepare('INSERT INTO users (username, pass, created) VALUES (?, ?, ?)'),
  setProfile: db.prepare('UPDATE users SET display = ?, bio = ?, pronouns = ?, custom = ?, bcolor = ? WHERE id = ?'),
  setImage: { avatar: db.prepare('UPDATE users SET avatar = ? WHERE id = ?'), banner: db.prepare('UPDATE users SET banner = ? WHERE id = ?') },
  setStatus: db.prepare('UPDATE users SET status = ? WHERE id = ?'),
  rel: db.prepare('SELECT * FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)'),
  addRel: db.prepare('INSERT INTO friends (a, b, status) VALUES (?, ?, ?)'),
  acceptRel: db.prepare("UPDATE friends SET status = 'accepted' WHERE a = ? AND b = ?"),
  delRel: db.prepare('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)'),
  relsOf: db.prepare(`
    SELECT f.a, f.b, f.status AS rel, ${cols('u')} FROM friends f
    JOIN users u ON u.id = CASE WHEN f.a = ? THEN f.b ELSE f.a END
    WHERE f.a = ? OR f.b = ?`),
  addMsg: db.prepare('INSERT INTO messages (sender, recipient, text, created, file, grp, kind, album, client_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
  sent: db.prepare('SELECT id FROM messages WHERE sender = ? AND client_id = ?'),
  msg: db.prepare('SELECT * FROM messages WHERE id = ?'),
  msgFull: db.prepare(`
    SELECT m.*, u.username AS sname, pu.username AS pinned_by_name,
      f.name AS fname, f.size AS fsize, f.type AS ftype, f.w AS fw, f.h AS fh, f.gif AS fgif, f.media AS fmedia, f.duration AS fduration
    FROM messages m
    LEFT JOIN files f ON f.id = m.file LEFT JOIN users u ON u.id = m.sender LEFT JOIN users pu ON pu.id = m.pinned_by
    WHERE m.id = ?`),
  pinMsg: db.prepare('UPDATE messages SET pinned_at = ?, pinned_by = ? WHERE id = ?'),
  delMsg: db.prepare('DELETE FROM messages WHERE id = ?'),
  delFile: db.prepare('DELETE FROM files WHERE id = ?'),
  history: prepareDmHistory(db),
  historyAfter: prepareDmHistory(db, true),
  pinnedDm: db.prepare(`
    SELECT m.*, pu.username AS pinned_by_name, f.name AS fname, f.size AS fsize, f.type AS ftype, f.w AS fw, f.h AS fh, f.gif AS fgif, f.media AS fmedia, f.duration AS fduration FROM messages m
    LEFT JOIN files f ON f.id = m.file LEFT JOIN users pu ON pu.id = m.pinned_by
    WHERE ((m.sender = ? AND m.recipient = ?) OR (m.sender = ? AND m.recipient = ?)) AND m.grp IS NULL AND m.channel IS NULL AND m.pinned_at IS NOT NULL
    ORDER BY m.pinned_at DESC, m.id DESC`),
  // в группе показываем и ник автора: он мог уже выйти из группы
  groupHistory: db.prepare(`
    SELECT m.*, u.username AS sname, pu.username AS pinned_by_name, f.name AS fname, f.size AS fsize, f.type AS ftype, f.w AS fw, f.h AS fh, f.gif AS fgif, f.media AS fmedia, f.duration AS fduration FROM messages m
    LEFT JOIN files f ON f.id = m.file LEFT JOIN users u ON u.id = m.sender LEFT JOIN users pu ON pu.id = m.pinned_by
    WHERE m.grp = ? AND m.id < ?
    ORDER BY m.id DESC LIMIT ?`),
  groupHistoryAfter: db.prepare(`
    SELECT m.*, u.username AS sname, pu.username AS pinned_by_name, f.name AS fname, f.size AS fsize, f.type AS ftype, f.w AS fw, f.h AS fh, f.gif AS fgif, f.media AS fmedia, f.duration AS fduration FROM messages m
    LEFT JOIN files f ON f.id = m.file LEFT JOIN users u ON u.id = m.sender LEFT JOIN users pu ON pu.id = m.pinned_by
    WHERE m.grp = ? AND m.id > ?
    ORDER BY m.id ASC LIMIT ?`),
  pinnedGroup: db.prepare(`
    SELECT m.*, u.username AS sname, pu.username AS pinned_by_name, f.name AS fname, f.size AS fsize, f.type AS ftype, f.w AS fw, f.h AS fh, f.gif AS fgif, f.media AS fmedia, f.duration AS fduration FROM messages m
    LEFT JOIN files f ON f.id = m.file LEFT JOIN users u ON u.id = m.sender LEFT JOIN users pu ON pu.id = m.pinned_by
    WHERE m.grp = ? AND m.pinned_at IS NOT NULL
    ORDER BY m.pinned_at DESC, m.id DESC`),
  addFile: db.prepare('INSERT INTO files (id, sender, recipient, name, size, type, w, h, created, grp, gif, media, duration, channel) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
  file: db.prepare('SELECT * FROM files WHERE id = ?'),
  setFileGif: db.prepare('UPDATE files SET gif = ? WHERE id = ?'),
  gifs: db.prepare('SELECT hash, w, h FROM gifs WHERE uid = ? ORDER BY created DESC'),
  gif: db.prepare('SELECT * FROM gifs WHERE uid = ? AND hash = ?'),
  gifCount: db.prepare('SELECT COUNT(*) AS n FROM gifs WHERE uid = ?'),
  gifUsers: db.prepare('SELECT COUNT(*) AS n FROM gifs WHERE hash = ?'),
  addGif: db.prepare('INSERT OR IGNORE INTO gifs (uid, hash, w, h, size, created) VALUES (?, ?, ?, ?, ?, ?)'),
  delGif: db.prepare('DELETE FROM gifs WHERE uid = ? AND hash = ?'),
  soundsOf: db.prepare('SELECT id, uid, name, emoji, file, vol FROM sounds WHERE uid = ? ORDER BY id'),
  sound: db.prepare('SELECT * FROM sounds WHERE id = ?'),
  soundCount: db.prepare('SELECT COUNT(*) AS n FROM sounds WHERE uid = ?'),
  addSound: db.prepare('INSERT INTO sounds (uid, name, emoji, file, vol, created) VALUES (?, ?, ?, ?, ?, ?)'),
  editSound: db.prepare('UPDATE sounds SET name = ?, emoji = ?, vol = ? WHERE id = ?'),
  delSound: db.prepare('DELETE FROM sounds WHERE id = ?'),
  group: db.prepare('SELECT * FROM groups WHERE id = ?'),
  groupsOf: db.prepare('SELECT g.* FROM groups g JOIN group_members m ON m.grp = g.id WHERE m.uid = ? ORDER BY g.id'),
  members: db.prepare(`
    SELECT ${cols('u')}, m.role, m.tag, m.tag_color, m.muted_until, m.joined
    FROM group_members m JOIN users u ON u.id = m.uid
    WHERE m.grp = ? ORDER BY m.joined, m.uid`),
  isMember: db.prepare('SELECT 1 FROM group_members WHERE grp = ? AND uid = ?'),
  groupMember: db.prepare('SELECT * FROM group_members WHERE grp = ? AND uid = ?'),
  coMembers: db.prepare('SELECT DISTINCT b.uid FROM group_members a JOIN group_members b ON b.grp = a.grp AND b.uid != a.uid WHERE a.uid = ?'),
  addGroup: db.prepare('INSERT INTO groups (name, owner, created) VALUES (?, ?, ?)'),
  addMember: db.prepare('INSERT OR IGNORE INTO group_members (grp, uid, joined) VALUES (?, ?, ?)'),
  delMember: db.prepare('DELETE FROM group_members WHERE grp = ? AND uid = ?'),
  setOwner: db.prepare('UPDATE groups SET owner = ? WHERE id = ?'),
  rename: db.prepare('UPDATE groups SET name = ? WHERE id = ?'),
  setGroupSettings: db.prepare('UPDATE groups SET name = ?, description = ?, perms = ? WHERE id = ?'),
  setGroupIcon: db.prepare('UPDATE groups SET icon = ? WHERE id = ?'),
  setMemberRole: db.prepare('UPDATE group_members SET role = ? WHERE grp = ? AND uid = ?'),
  setMemberTag: db.prepare('UPDATE group_members SET tag = ?, tag_color = ? WHERE grp = ? AND uid = ?'),
  setMemberMute: db.prepare('UPDATE group_members SET muted_until = ? WHERE grp = ? AND uid = ?'),
  groupBans: db.prepare(`
    SELECT b.*, u.username, u.display, u.avatar
    FROM group_bans b JOIN users u ON u.id = b.uid
    WHERE b.grp = ? ORDER BY b.created DESC`),
  isBanned: db.prepare('SELECT 1 FROM group_bans WHERE grp = ? AND uid = ?'),
  addBan: db.prepare('INSERT OR REPLACE INTO group_bans (grp, uid, banned_by, reason, created) VALUES (?, ?, ?, ?, ?)'),
  delBan: db.prepare('DELETE FROM group_bans WHERE grp = ? AND uid = ?'),
  delGroupBansForGroup: db.prepare('DELETE FROM group_bans WHERE grp = ?'),
  groupFiles: db.prepare('SELECT id FROM files WHERE grp = ?'),
  delGroup: db.prepare('DELETE FROM groups WHERE id = ?'),
  delGroupMsgs: db.prepare('DELETE FROM messages WHERE grp = ?'),
  delGroupFiles: db.prepare('DELETE FROM files WHERE grp = ?'),
  setTosVer: db.prepare('UPDATE users SET tos_ver = ? WHERE id = ?'),
  setMusic: db.prepare('UPDATE users SET music = ?, music_title = ? WHERE id = ?'),
};

const msgBase = (m) => chatFeatures.decorate({
  id: m.id, sender: m.sender, recipient: m.recipient, text: m.text, created: m.created,
  edited: m.edited || null,
  file: m.file ? { id: m.file, name: m.fname, size: m.fsize, type: m.ftype, w: m.fw, h: m.fh, gif: m.fgif || null, media: m.fmedia || null, duration: m.fduration || null } : null,
  album: m.album || null,
  pinned_at: m.pinned_at || null,
  pinned_by: m.pinned_by || null,
  ...(m.pinned_by_name ? { pinned_by_name: m.pinned_by_name } : {}),
  reply: m.reply,
  ...(m.client_id ? { clientId: m.client_id } : {}),
  ...(m.forwarded_from ? { forwardedFrom: m.forwarded_from } : {}),
  ...(m.channel ? { channel: m.channel, sname: m.sname } : {}),
  ...(m.grp ? { grp: m.grp, kind: m.kind || null, sname: m.sname } : {}),
});
const msgOut = (m, uid = null) => messageExtras.decorate(msgBase(m), uid);

// Retries after a lost HTTP response return the original row, even after a restart.
// Called after the ordinary permission checks. Never reuse a key across destinations.
function findSent(me, body, { peer = 0, group = null, channel = null, file = null }) {
  if (body.clientId == null) return null;
  if (typeof body.clientId !== 'string' || !/^[a-zA-Z0-9_-]{12,80}$/.test(body.clientId)) {
    throw [400, 'Неверный идентификатор отправки'];
  }
  const sent = q.sent.get(me.id, body.clientId);
  if (!sent) return null;
  const m = q.msgFull.get(sent.id);
  if (m.recipient !== peer || m.grp !== group || m.channel !== channel || !!m.file !== !!file ||
      file && (file.name !== m.fname || file.size !== m.fsize || file.type !== m.ftype) ||
      m.text !== String(body.text ?? '').trim().slice(0, 4000) || m.reply !== (Number(body.reply) || null)) {
    throw [409, 'Этот идентификатор отправки уже использован'];
  }
  return msgOut(m, me.id);
}

// --- auth ---
function hashPass(pass) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pass, salt, 32).toString('hex');
}
function checkPass(pass, stored) {
  const [salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), crypto.scryptSync(pass, salt, 32));
}
// Версия токенов (tokver) входит в подпись, поэтому «выйти везде» — просто tokver + 1.
// При tokver = 0 подпись прежняя: токены, выданные до появления версий, продолжают работать
const mac = (body, ver) => crypto.createHmac('sha256', SECRET).update(ver ? `${body}.${ver}` : body).digest('base64url');
function sign(userId, ver = 0) {
  const body = `${userId}.${Date.now() + 30 * 864e5}`;
  return body + '.' + mac(body, ver);
}
function verify(token) {
  const [id, exp, sig] = String(token || '').split('.');
  if (!sig || Number(exp) < Date.now()) return null;
  const u = q.authUser.get(Number(id));
  if (!u || u.banned) return null;
  const good = mac(`${id}.${exp}`, u.tokver);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  return u;
}

// --- realtime ---
const sockets = new Map(); // userId -> Set<ws>
const dcalls = createDirectCalls(push);
const supportScreens = createSupportScreens(push);
const typing = createTyping((uid, target, active) => {
  const ids = target.group ? memberIds(target.group) : [target.peer];
  for (const id of ids) if (id !== uid) push(id, {
    type: 'typing', conv: target.group ? 'g' + target.group : 'u' + uid, user: uid, active,
  });
});
const typingTarget = (uid, peer = 0, group = 0) => ({
  key: group ? groupRoom(group) : roomFor(uid, peer), peer, group,
});
const online = (id) => sockets.has(id);
function push(userId, event) {
  const data = JSON.stringify(event);
  for (const ws of sockets.get(userId) || []) ws.send(data);
}
function friendIds(userId) {
  return q.relsOf.all(userId, userId, userId).filter((r) => r.rel === 'accepted').map((r) => r.id);
}
// Контакты для функций, доступных друзьям и участникам общих групп (например, звуков).
function contactIds(userId) {
  return [...new Set([...friendIds(userId), ...q.coMembers.all(userId).map((r) => r.uid)])];
}

// --- профиль и статус ---
// Статус для других: нет соединения или «невидимка» — не в сети; «в сети», но давно не трогал ПК — неактивен
const afk = (id) => [...(sockets.get(id) || [])].every((ws) => ws.afk);
function statusOf(u) {
  if (!online(u.id) || u.status === 'invisible') return 'offline';
  const s = STATUSES.includes(u.status) ? u.status : 'online';
  return s === 'online' && afk(u.id) ? 'idle' : s;
}
// online оставлен для клиентов до 0.1.7
function pub(u) {
  const status = statusOf(u);
  return {
    id: u.id, username: u.username, display: u.display || '', bio: u.bio || '', pronouns: u.pronouns || '',
    custom: u.custom || '', avatar: u.avatar || '', banner: u.banner || '', bcolor: u.bcolor || '',
    music: u.music || '', music_title: u.music_title || '', tos_ver: u.tos_ver || 0,
    created: u.created, status, online: status !== 'offline',
    game: status === 'offline' ? null : gameOf(u.id),
  };
}
// себе показываем выбранный статус (в том числе «невидимку»)
const selfView = (u) => ({ ...pub(u), status: STATUSES.includes(u.status) ? u.status : 'online', online: true, game: gameOf(u.id), voiceMuted: !!q.authUser.get(u.id)?.voice_muted });

const shown = new Map(); // id -> статус, который последним разослали контактам
function announce(id) {
  const u = q.userById.get(id);
  if (!u) return;
  const status = statusOf(u);
  if (shown.get(id) === status) return;
  shown.set(id, status);
  pushPublicUpdate(id, { type: 'presence', userId: id, online: status !== 'offline', status });
}
// Профиль изменился: контактам — как его видят они, своим вкладкам и устройствам — целиком
function pushProfile(id) {
  const u = q.userById.get(id);
  const view = pub(u);
  pushPublicUpdate(id, { type: 'user', user: view });
  push(id, { type: 'me', user: selfView(u) });
}
// --- «Играет в …», как в Discord ---
// Приложение раз в 15 секунд присылает хвосты путей запущенных программ (последние 4 части, без
// имени пользователя) и время их запуска, для Steam-игр — appid и название из appmanifest. Сверяем
// с базой игр Discord (applications/detectable, обновляем раз в сутки). Кто во что играет, держим
// только в памяти, список процессов нигде не сохраняем
const GAMES_DB = path.join(DATA_DIR, 'detectable.json');
const GAME_ICONS_DIR = path.join(DATA_DIR, 'game-icons');
fs.mkdirSync(GAME_ICONS_DIR, { recursive: true });
const G = { byExe: new Map(), apps: new Map(), bySteam: new Map() };
function indexGames(list) {
  const byExe = new Map(), apps = new Map(), bySteam = new Map();
  for (const a of list) {
    if (!a?.id || !a.name) continue;
    const steam = String(a.third_party_skus?.find((x) => x.distributor === 'steam')?.id || '');
    apps.set(a.id, { name: String(a.name).slice(0, 100), icon: a.icon_hash || '', steam });
    if (/^\d+$/.test(steam)) bySteam.set(steam, a.id);
    for (const e of a.executables || []) {
      if (e.os !== 'win32' || e.is_launcher || !e.name) continue;
      // «>hl2.exe» — только точное имя файла, без папки
      const exact = e.name.startsWith('>');
      const name = e.name.replace(/^>/, '').toLowerCase().replace(/\\/g, '/');
      const base = name.split('/').pop();
      if (!byExe.has(base)) byExe.set(base, []);
      byExe.get(base).push({ id: a.id, name, exact });
    }
  }
  Object.assign(G, { byExe, apps, bySteam });
}
async function loadGames() {
  let fresh = false;
  try { fresh = Date.now() - fs.statSync(GAMES_DB).mtimeMs < 864e5; } catch {}
  if (!fresh) {
    try {
      const r = await fetch('https://discord.com/api/v10/applications/detectable', { signal: AbortSignal.timeout(60e3) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const text = await r.text();
      if (!Array.isArray(JSON.parse(text))) throw new Error('не список');
      fs.writeFileSync(GAMES_DB + '.tmp', text);
      fs.renameSync(GAMES_DB + '.tmp', GAMES_DB);
    } catch (e) { console.error('База игр не обновилась:', e.message); }
  }
  try { indexGames(JSON.parse(fs.readFileSync(GAMES_DB, 'utf8'))); } catch {}
}
loadGames();
setInterval(loadGames, 864e5);

const STEAM_TOOL_RE = /steam linux runtime|^proton\b|steamworks common|steam runtime/i;
// Одна программа: p — хвост пути (a/b/game.exe), steam — [appid, название] из appmanifest
function matchProc(proc) {
  const p = String(proc?.p || '').toLowerCase().replace(/\\/g, '/').slice(-300);
  const steamId = /^\d{1,10}$/.test(String(proc?.steam?.[0] || '')) ? String(proc.steam[0]) : '';
  // служебное Steam в Linux (контейнер Steam Linux Runtime, Proton) — не игра
  if (STEAM_TOOL_RE.test(String(proc?.steam?.[1] || '')) || /\/steamapps\/common\/(steamlinuxruntime|proton)|\/pressure-vessel\//.test(p)) return null;
  const app = (id) => ({ ...G.apps.get(id), app: id });
  if (steamId && G.bySteam.has(steamId)) return app(G.bySteam.get(steamId));
  const base = p.split('/').pop();
  let best = null, bestLen = 0, tie = false;
  for (const c of G.byExe.get(base) || []) {
    if (!(c.exact ? base === c.name : p === c.name || p.endsWith('/' + c.name))) continue;
    if (c.name.length > bestLen) { best = c.id; bestLen = c.name.length; tie = false; }
    else if (c.name.length === bestLen && c.id !== best) tie = true;
  }
  // одно имя у нескольких игр (hl2.exe у всех на движке Source) — не угадываем
  if (best && !tie) return app(best);
  const steamName = String(proc?.steam?.[1] || '').trim().slice(0, 100);
  if (steamId && steamName && !/redistributable|steamworks|soundtrack|dedicated server|\bsdk\b/i.test(steamName))
    return { name: steamName, icon: '', steam: steamId, app: '' };
  return null;
}
// Из всех запущенных игр показываем ту, что запустили последней
function pickGame(procs) {
  if (!Array.isArray(procs)) return null;
  let game = null;
  for (const proc of procs.slice(0, 400)) {
    const m = matchProc(proc);
    if (!m) continue;
    const start = Math.min(Number(proc.t) || Date.now(), Date.now());
    if (!game || start > game.start)
      game = { name: m.name, app: m.app, steam: m.steam, start, icon: m.icon ? 'd' + m.app : m.steam ? 's' + m.steam : '' };
  }
  return game;
}
// несколько устройств — игра с того, где она запущена позже
function gameOf(id) {
  let game = null;
  for (const ws of sockets.get(id) || []) if (ws.game && (!game || ws.game.start > game.start)) game = ws.game;
  return game;
}
const shownGame = new Map(); // id -> что последним разослали контактам
function announceGame(id) {
  const u = q.userById.get(id);
  if (!u) return;
  const game = statusOf(u) === 'offline' ? null : gameOf(id);
  const key = game ? `${game.app}|${game.steam}|${game.name}|${game.start}` : '';
  if ((shownGame.get(id) || '') === key) return;
  shownGame.set(id, key);
  pushPublicUpdate(id, { type: 'game', userId: id, game });
  push(id, { type: 'game', userId: id, game: gameOf(id) });
}
// Иконка игры из CDN Discord (d<id>) или шапка из Steam (s<appid>): скачиваем один раз и отдаём сами —
// CDN Discord в России без VPN не открывается
const iconLoads = new Map();
async function gameIcon(key) {
  const file = path.join(GAME_ICONS_DIR, key + '.img');
  if (fs.existsSync(file)) return file;
  const id = key.slice(1);
  const a = key[0] === 'd' ? G.apps.get(id) : null;
  const src = key[0] === 's' ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`
    : a?.icon ? `https://cdn.discordapp.com/app-icons/${id}/${a.icon}.png?size=128` : '';
  if (!src) return null;
  if (!iconLoads.has(key)) iconLoads.set(key, (async () => {
    try {
      const r = await fetch(src, { signal: AbortSignal.timeout(15e3) });
      if (!r.ok || !/^image\/(png|jpeg)$/.test(r.headers.get('content-type') || '')) return null;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 2 * 1024 * 1024) return null;
      fs.writeFileSync(file, buf);
      return file;
    } catch { return null; } finally { setTimeout(() => iconLoads.delete(key), 60e3); }
  })());
  return iconLoads.get(key);
}

function setImage(id, kind, name) {
  const old = q.userById.get(id)?.[kind];
  q.setImage[kind].run(name, id);
  if (old) fs.rmSync(path.join(AVATARS_DIR, old), { force: true });
}
// Одинаковые ограничения для редактора владельца и админки.
function saveProfile(u, b) {
  const str = (k, max, oneLine = true) => {
    if (b[k] === undefined) return u[k] || '';
    const s = String(b[k] ?? '');
    return (oneLine ? s.replace(/\s+/g, ' ') : s.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n')).trim().slice(0, max);
  };
  const bcolor = b.bcolor === undefined ? u.bcolor || '' : String(b.bcolor || '');
  if (bcolor && !/^#[0-9a-f]{6}$/i.test(bcolor)) throw [400, 'Неверный цвет баннера'];
  q.setProfile.run(str('display', 32), str('bio', 190, false), str('pronouns', 40), str('custom', 128), bcolor, u.id);
  for (const kind of ['avatar', 'banner']) if (b[kind] === null) setImage(u.id, kind, null);
}
function isFriend(a, b) {
  const r = q.rel.get(a, b, b, a);
  return r && r.status === 'accepted';
}
// вложение видят участники группы или двое из личной беседы
const canSee = (me, f) => !!f && (f.channel ? servers.canAccessChannel(f.channel, me.id)
  : f.grp ? isMember(f.grp, me.id) : f.sender === me.id || f.recipient === me.id);

// --- избранные гифки и звуки звуковой панели ---
const gifPath = (hash) => path.join(GIFS_DIR, hash + '.gif');
const sha256File = (file) => new Promise((resolve, reject) => {
  const h = crypto.createHash('sha256');
  fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
});
// from — путь к файлу-вложению или сама гифка (Buffer)
function addFavGif(uid, hash, w, h, size, from) {
  if (q.gif.get(uid, hash)) return;
  if (q.gifCount.get(uid).n >= MAX_GIFS) throw [400, `В избранном не больше ${MAX_GIFS} гифок`];
  if (!fs.existsSync(gifPath(hash))) {
    if (Buffer.isBuffer(from)) fs.writeFileSync(gifPath(hash), from);
    else fs.copyFileSync(from, gifPath(hash));
  }
  q.addGif.run(uid, hash, w, h, size, Date.now());
}
function soundFields(b) {
  const name = String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 32);
  if (!name) throw [400, 'Дайте звуку название'];
  const emoji = String(b.emoji ?? '').trim().slice(0, 16);
  const vol = Math.max(0, Math.min(1, Number(b.vol)));
  return { name, emoji, vol: Number.isFinite(vol) ? vol : 1 };
}
function mySound(me, id) {
  const s = q.sound.get(Number(id));
  if (!s || s.uid !== me.id) throw [404, 'Звук не найден'];
  return s;
}
const ytInfo = new Map(); // id видео -> название и канал (oEmbed YouTube)
const spInfo = new Map(); // track/<id> -> название (oEmbed Spotify)
const roomFor = (a, b) => `dm_${Math.min(a, b)}_${Math.max(a, b)}`;
const groupRoom = (id) => `grp_${id}`;

// --- группы ---
const isMember = (gid, uid) => !!q.isMember.get(gid, uid);
const memberIds = (gid) => q.members.all(gid).map((u) => u.id);
function pushGroup(gid, event) {
  for (const id of memberIds(gid)) push(id, event);
}
function parsePerms(p) {
  const def = { send_messages: true, send_media: true, add_members: true, change_info: false, pin_messages: true };
  try {
    if (p) return { ...def, ...JSON.parse(p) };
  } catch {}
  return def;
}
function isGroupAdmin(g, uid) {
  if (g.owner === uid) return true;
  const m = q.groupMember.get(g.id, uid);
  return m && m.role === 'admin';
}
function isMuted(gid, uid) {
  const m = q.groupMember.get(gid, uid);
  return !!(m && Number(m.muted_until) > Date.now());
}
function groupView(g) {
  const membersRaw = q.members.all(g.id);
  const now = Date.now();
  return {
    id: g.id, name: g.name, owner: g.owner,
    topic: g.topic || '', icon: g.icon || '', description: g.description || '', perms: parsePerms(g.perms),
    call: callUsers(g.id),
    members: membersRaw.map((m) => ({
      ...pub(m),
      role: m.id === g.owner ? 'owner' : (m.role || 'member'),
      tag: m.tag || '',
      tag_color: m.tag_color || '',
      muted_until: Number(m.muted_until) || 0,
      is_muted: (Number(m.muted_until) || 0) > now,
      joined: Number(m.joined) || 0,
    })),
  };
}
function memberGroup(me, gid) {
  const g = q.group.get(Number(gid));
  if (!g || !isMember(g.id, me.id)) throw [404, 'Группа не найдена'];
  return g;
}
// Сообщение в группу (и системное: «X добавил(а) Y» и т.п.) — всем участникам через WebSocket
function groupMsg(gid, sender, text, kind = null, file = null, reply = null, album = null, clientId = null) {
  const created = Date.now();
  const { lastInsertRowid } = q.addMsg.run(sender.id, 0, text, created, file?.id ?? null, gid, kind, album, clientId);
  const msg = messageExtras.decorate(
    chatFeatures.attachReply({ id: Number(lastInsertRowid), sender: sender.id, recipient: 0, text, created, file, album, pinned_at: null, pinned_by: null, grp: gid, kind, sname: sender.username, ...(clientId ? { clientId } : {}) }, reply),
    sender.id
  );
  pushGroup(gid, { type: 'message', msg });
  if (!kind) typing.stop(sender.id, typingTarget(sender.id, 0, gid));
  return msg;
}
// Друзья, которых можно добавить в группу: только свои друзья, без повторов
function pickFriends(me, ids, already = []) {
  const out = [];
  for (const id of new Set((Array.isArray(ids) ? ids : []).map(Number))) {
    if (already.includes(id) || id === me.id) continue;
    if (!isFriend(me.id, id)) throw [403, 'Добавлять в группу можно только друзей'];
    out.push(q.userById.get(id));
  }
  return out;
}
function dropGroup(gid) {
  const g = q.group.get(gid);
  if (g?.icon) fs.rmSync(path.join(AVATARS_DIR, g.icon), { force: true });
  for (const f of q.groupFiles.all(gid)) fs.rmSync(path.join(FILES_DIR, f.id), { force: true });
  q.delGroupBansForGroup.run(gid);
  q.delGroupFiles.run(gid);
  q.delGroupMsgs.run(gid);
  q.delGroup.run(gid);
}

// Групповые звонки: кто сейчас в звонке, знаем по WebSocket-соединениям (клиент сообщает gcall_join/gcall_leave)
const gcalls = new Map(); // id группы -> Set<ws>
const callUsers = (gid) => [...new Set([...(gcalls.get(gid) || [])].map((ws) => ws.uid))];
function setGcall(ws, gid) {
  const prev = ws.gcall || 0;
  if (prev === gid) return;
  ws.gcall = gid;
  if (prev) {
    gcalls.get(prev)?.delete(ws);
    if (!gcalls.get(prev)?.size) gcalls.delete(prev);
    pushGroup(prev, { type: 'gcall', group: prev, users: callUsers(prev) });
  }
  if (gid) {
    if (!gcalls.has(gid)) gcalls.set(gid, new Set());
    gcalls.get(gid).add(ws);
    pushGroup(gid, { type: 'gcall', group: gid, users: callUsers(gid) });
  }
}
// Убрать человека из звонка группы (вышел или исключили)
function kickFromCall(gid, uid) {
  for (const ws of sockets.get(uid) || []) if (ws.gcall === gid) setGcall(ws, 0);
  lk.removeParticipant(groupRoom(gid), String(uid)).catch(() => {}); // не в комнате — LiveKit ответит ошибкой
}

function friendsView(userId) {
  const out = { friends: [], incoming: [], outgoing: [] };
  for (const r of q.relsOf.all(userId, userId, userId)) {
    const u = pub(r);
    if (r.rel === 'accepted') out.friends.push(u);
    else if (r.b === userId) out.incoming.push(u);
    else out.outgoing.push(u);
  }
  return out;
}

// --- Верити ---
// что ИИ-помощник «знает» о собеседнике — для жутковатых фактов, когда злится (без имён друзей)
const factsQ = db.prepare(`SELECT
  (SELECT COUNT(*) FROM friends WHERE (a = $id OR b = $id) AND status = 'accepted') AS friends,
  (SELECT COUNT(*) FROM group_members WHERE uid = $id) AS grps,
  (SELECT COUNT(*) FROM messages WHERE sender = $id AND kind IS NULL) AS messages`);
function userFacts(id) {
  const u = q.userById.get(id);
  const n = factsQ.get({ id });
  const days = Math.floor((Date.now() - u.created) / 864e5);
  return [
    `Имя: ${u.display || u.username} (ник ${u.username})`,
    `В Startrack ${days ? days + ' дн.' : 'с сегодняшнего дня'}`,
    `Друзей: ${n.friends}, групп: ${n.grps}, отправил сообщений: ${n.messages}`,
    u.custom && `Его статус: «${u.custom}»`,
    gameOf(id) && `Сейчас играет в ${gameOf(id).name}`,
  ].filter(Boolean);
}
const apps = initApps(db, { directory: path.join(DATA_DIR, 'apps'), secret: SECRET, minFree: MIN_FREE });
const verity = initVerity(db, { addColumn, push, userFacts, apps });
const chatFeatures = initChatFeatures({ db, q, isFriend, isMember, memberIds, push, pushGroup, filesDir: FILES_DIR, postFile, fileTarget, verify,
  canAccessChannel: (channel, uid) => servers.canAccessChannel(channel, uid) });
const youtubeRelay = createYoutubeRelay({ verify });
const servers = initServers({
  db,
  push,
  pub,
  findSent,
  decorateMsg: (m) => messageExtras.decorate(chatFeatures.decorate(m)),
  decorateMany: (messages, uid) => messageExtras.decorateMany(messages.map(chatFeatures.decorate), uid),
  onDeleteFiles: (channel) => {
    for (const { id } of db.prepare('SELECT id FROM files WHERE channel = ?').all(channel)) {
      fs.rmSync(path.join(FILES_DIR, id), { force: true });
      q.delFile.run(id);
    }
  },
  onKickVoice: (room, uid) => lk.removeParticipant(room, String(uid)).catch(() => {}),
});
// Участники сервера уже видят эти данные в списке участников. Подписка на их
// изменения не делает их друзьями и не расширяет права на другие функции.
const sharedServerUsers = db.prepare(`
  SELECT DISTINCT b.uid FROM server_members a
  JOIN server_members b ON b.server_id = a.server_id AND b.uid != a.uid WHERE a.uid = ?
`);
function pushPublicUpdate(id, event) {
  const recipients = new Set(contactIds(id));
  for (const { uid } of sharedServerUsers.iterate(id)) {
    if (online(uid) && !recipients.has(uid) && !social.isBlocked(id, uid)) recipients.add(uid);
  }
  const data = JSON.stringify(event);
  for (const uid of recipients) {
    for (const ws of sockets.get(uid) || []) ws.send(data);
  }
}
const qChannelServer = db.prepare('SELECT server_id FROM server_channels WHERE id = ?');
const pushChannel = (channelId, event) => {
  const row = qChannelServer.get(String(channelId || ''));
  if (row) servers.pushServer(row.server_id, event);
};
const canInChannel = (channelId, uid, permName) => {
  const row = qChannelServer.get(String(channelId || ''));
  if (!row) return false;
  const bit = typeof permName === 'number' ? permName : PERMS[permName];
  return servers.roles.can(row.server_id, uid, bit);
};
const invites = initInvites({
  db,
  servers,
  roles: servers.roles,
  push,
  pushGroup,
  isGroupMember: isMember,
  getGroup: (gid) => q.group.get(gid),
  addGroupMember: (gid, uid) => q.addMember.run(gid, uid, Date.now()),
  groupView,
  maxGroup: MAX_GROUP,
});
const social = initSocial({
  db,
  isMember,
  canAccessChannel: servers.canAccessChannel,
  pushGroup,
});
function validateGroupPost(me, group) {
  const g = memberGroup(me, group);
  if (isMuted(g.id, me.id)) throw [403, 'Вам временно запрещено писать в этой группе'];
  if (!parsePerms(g.perms).send_messages && !isGroupAdmin(g, me.id)) {
    throw [403, 'Отправка сообщений отключена администратором группы'];
  }
  return g;
}

// Polls and thread replies share chat permissions and the channel's slow mode.
// Return a callback to account for a post only after it has been stored.
function validateDiscussionPost(me, group, channel) {
  if (channel) {
    const { ch } = servers.validatePost(me, channel);
    return () => servers.recordPost(ch, me.id);
  }
  if (group) validateGroupPost(me, group);
}

const threads = initThreads({
  validateDiscussionPost,
  db,
  isMember,
  canAccessChannel: servers.canAccessChannel,
  canInChannel,
  pushGroup,
  pushChannel,
});
const polls = initPolls({
  validateDiscussionPost,
  db,
  isFriend,
  isMember,
  canAccessChannel: servers.canAccessChannel,
  push,
  pushGroup,
  pushChannel,
  isBlocked: social.isBlocked,
});
const messageExtras = initMessageExtras({
  db,
  validateDiscussionPost,
  prepareForwardFile,
  isFriend,
  isMember,
  push,
  pushGroup,
  pushChannel,
  canAccessChannel: servers.canAccessChannel,
  canInChannel,
  getPollByMessage: polls.getPollByMessage,
  getPollsByMessages: polls.getPollsByMessages,
  getThreadMetaByMessages: threads.getThreadMetaByMessages,
  isBlocked: social.isBlocked,
});
const routeModules = [servers, servers.roles, invites, social, threads, polls, messageExtras];
function resolveHandler(method, pathname) {
  const direct = routes[`${method} ${pathname}`];
  if (direct) return direct;
  for (const mod of routeModules) {
    const m = mod.match(method, pathname);
    if (!m) continue;
    if (typeof m === 'function') return m;
    if (typeof m.handler === 'function') return (me, body, url) => m.handler(me, body, url, m.params);
  }
  return null;
}

// --- http ---
const routes = {
  ...chatFeatures.routes,
  ...apps.routes,
  ...verity.routes,
  'POST /api/register': async (_u, b) => {
    const username = String(b.username || '').trim();
    if (!/^[\p{L}\d_.-]{2,32}$/u.test(username)) throw [400, 'Ник: 2-32 символа, буквы/цифры/_.-'];
    if (String(b.password || '').length < 6) throw [400, 'Пароль минимум 6 символов'];
    if (b.tos_agreed === false) throw [400, 'Необходимо подтвердить согласие с Пользовательским соглашением'];
    if (q.userByName.get(username)) throw [409, 'Ник занят'];
    const id = Number(q.addUser.run(username, hashPass(b.password), Date.now()).lastInsertRowid);
    if (b.tos_agreed) q.setTosVer.run(1, id);
    q.seen.run(Date.now(), id);
    return { token: sign(id), user: selfView(q.userById.get(id)) };
  },
  'POST /api/login': async (_u, b) => {
    const u = q.userByName.get(String(b.username || '').trim());
    if (!u || !checkPass(String(b.password || ''), u.pass)) throw [401, 'Неверный ник или пароль'];
    // причину видит только тот, кто знает пароль; старые клиенты показывают текст ошибки как есть
    if (u.banned) throw [403, 'Аккаунт заблокирован' + (u.ban_reason ? ': ' + u.ban_reason : '')];
    q.seen.run(Date.now(), u.id);
    return { token: sign(u.id, u.tokver), user: selfView(u) };
  },
  'GET /api/me': async (me) => selfView(me),
  // Свой профиль: присланные поля меняем, остальные не трогаем; avatar/banner: null — убрать картинку
  'POST /api/me/profile': async (me, b) => {
    saveProfile(me, b);
    pushProfile(me.id);
    return selfView(q.userById.get(me.id));
  },
  // Смена пароля: проверяем старый пароль, хэшируем новый и повышаем tokver (завершает старые сессии на других устройствах)
  'POST /api/me/password': async (me, b) => {
    const oldPass = String(b.oldPassword || '');
    const newPass = String(b.newPassword || '');
    if (newPass.length < 6) throw [400, 'Новый пароль минимум 6 символов'];
    const row = q.userPassById.get(me.id);
    if (!row || !checkPass(oldPass, row.pass)) throw [403, 'Неверный текущий пароль'];
    if (oldPass === newPass) throw [400, 'Новый пароль должен отличаться от старого'];
    q.setPass.run(hashPass(newPass), me.id);
    const newTokver = (row.tokver || 0) + 1;
    return { ok: true, token: sign(me.id, newTokver) };
  },
  'POST /api/me/status': async (me, b) => {
    if (!STATUSES.includes(b.status)) throw [400, 'Неизвестный статус'];
    q.setStatus.run(b.status, me.id);
    announce(me.id);
    announceGame(me.id);
    const view = selfView(q.userById.get(me.id));
    push(me.id, { type: 'me', user: view });
    return view;
  },
  'POST /api/me/accept_tos': async (me, b) => {
    const ver = Math.max(1, Number(b.ver) || 1);
    q.setTosVer.run(ver, me.id);
    me.tos_ver = ver;
    pushProfile(me.id);
    return { ok: true, tos_ver: ver };
  },
  'POST /api/me/music/delete': async (me) => {
    const u = q.userById.get(me.id);
    if (u.music) fs.rmSync(path.join(SOUNDS_DIR, u.music), { force: true });
    q.setMusic.run(null, null, me.id);
    pushProfile(me.id);
    return selfView(q.userById.get(me.id));
  },
  'POST /api/me/music/title': async (me, b) => {
    const title = String(b.title || '').trim().slice(0, 100);
    const u = q.userById.get(me.id);
    q.setMusic.run(u.music || null, title || null, me.id);
    pushProfile(me.id);
    return selfView(q.userById.get(me.id));
  },
  // Профиль другого человека: друга, участника общей группы или того, с кем есть заявка в друзья
  'GET /api/users/profile': async (me, _b, url) => {
    const id = Number(url.searchParams.get('id'));
    const u = q.userById.get(id);
    if (!u || !(id === me.id || q.rel.get(me.id, id, id, me.id) || q.coMembers.all(me.id).some((r) => r.uid === id)))
      throw [404, 'Пользователь не найден'];
    if (id === me.id) return { ...selfView(u), mutualFriends: [], mutualGroups: [] };
    const mine = new Set(friendIds(me.id));
    return {
      ...pub(u),
      mutualFriends: friendIds(id).filter((f) => mine.has(f)),
      mutualGroups: q.groupsOf.all(me.id).filter((g) => isMember(g.id, id)).map((g) => g.id),
    };
  },
  'GET /api/friends': async (me) => friendsView(me.id),
  'POST /api/friends/request': async (me, b) => {
    const t = q.userByName.get(String(b.username || '').trim());
    if (!t) throw [404, 'Пользователь не найден'];
    if (t.id === me.id) throw [400, 'Нельзя добавить себя'];
    if (social.isBlocked(me.id, t.id)) throw [403, 'Пользователь заблокирован'];
    const r = q.rel.get(me.id, t.id, t.id, me.id);
    if (r?.status === 'accepted') throw [409, 'Уже в друзьях'];
    if (r && r.a === t.id) q.acceptRel.run(t.id, me.id); // встречная заявка = принять
    else if (!r) q.addRel.run(me.id, t.id, 'pending');
    push(t.id, { type: 'friends' });
    return friendsView(me.id);
  },
  'POST /api/friends/accept': async (me, b) => {
    const uid = Number(b.userId);
    if (social.isBlocked(me.id, uid)) throw [403, 'Пользователь заблокирован'];
    q.acceptRel.run(uid, me.id);
    push(uid, { type: 'friends' });
    return friendsView(me.id);
  },
  'POST /api/friends/remove': async (me, b) => {
    const id = Number(b.userId);
    q.delRel.run(me.id, id, id, me.id);
    push(id, { type: 'friends' });
    return friendsView(me.id);
  },
  'GET /api/dm/messages': async (me, _b, url) => {
    const peer = Number(url.searchParams.get('peer'));
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 50));
    if (url.searchParams.has('after')) {
      const after = Number(url.searchParams.get('after')) || 0;
      return q.historyAfter(me.id, peer, after, Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 200))).map(msgOut);
    }
    const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
    return messageExtras.decorateMany(q.history(me.id, peer, before, limit).reverse().map(msgBase), me.id);
  },
  'POST /api/dm/messages': async (me, b) => {
    const peer = Number(b.peer);
    const text = String(b.text || '').trim().slice(0, 4000);
    if (!text) throw [400, 'Пустое сообщение'];
    if (!isFriend(me.id, peer)) throw [403, 'Писать можно только друзьям'];
    if (social.isBlocked(me.id, peer)) throw [403, 'Пользователь заблокирован'];
    const previous = findSent(me, b, { peer });
    if (previous) return previous;
    const reply = chatFeatures.validateReply(me, peer, 0, b.reply);
    const created = Date.now();
    const { lastInsertRowid } = q.addMsg.run(me.id, peer, text, created, null, null, null, null, b.clientId ?? null);
    const msg = messageExtras.decorate(
      chatFeatures.attachReply({ id: Number(lastInsertRowid), sender: me.id, recipient: peer, text, created, file: null, album: null, pinned_at: null, pinned_by: null, ...(b.clientId ? { clientId: b.clientId } : {}) }, reply),
      me.id
    );
    push(peer, { type: 'message', msg });
    push(me.id, { type: 'message', msg });
    typing.stop(me.id, typingTarget(me.id, peer));
    return msg;
  },
  'GET /api/messages/pinned': async (me, _b, url) => {
    const gid = Number(url.searchParams.get('group')) || 0;
    if (gid) {
      const g = memberGroup(me, gid);
      return q.pinnedGroup.all(g.id).map(msgOut);
    }
    const peer = Number(url.searchParams.get('peer'));
    if (!peer) throw [400, 'Не указана беседа'];
    return q.pinnedDm.all(me.id, peer, peer, me.id).map(msgOut);
  },
  'POST /api/messages/pin': async (me, b) => {
    const m = q.msg.get(Number(b.id));
    if (!m || m.kind) throw [404, 'Сообщение не найдено'];
    if (m.channel) {
      return messageExtras.routes['POST /api/messages/pin'](me, { ...b, pinned: b.pinned !== false });
    }
    const wantPin = b.pinned !== false;
    if (m.grp) {
      const g = memberGroup(me, m.grp);
      if (isMuted(g.id, me.id)) throw [403, 'Вы временно не можете писать в этой группе'];
      const perms = parsePerms(g.perms);
      if (!perms.pin_messages && !isGroupAdmin(g, me.id)) {
        throw [403, 'Закреплять сообщения могут только администраторы группы'];
      }
    } else {
      if (m.sender !== me.id && m.recipient !== me.id) throw [403, 'Нет доступа к сообщению'];
      const peer = m.sender === me.id ? m.recipient : m.sender;
      if (!isFriend(me.id, peer)) throw [403, 'Закреплять сообщения можно только в чате с другом'];
    }
    const pinnedAt = wantPin ? Date.now() : null;
    const pinnedBy = wantPin ? me.id : null;
    q.pinMsg.run(pinnedAt, pinnedBy, m.id);
    try { await messageExtras.routes['POST /api/messages/pin'](me, { id: m.id, pinned: wantPin }); } catch {}
    const full = msgOut(q.msgFull.get(m.id));
    if (m.grp && wantPin) {
      const preview = (full.text || (full.file ? '📎 ' + full.file.name : '')).replace(/\s+/g, ' ').trim().slice(0, 60);
      groupMsg(m.grp, me, `${m.id}:${preview}`, 'pin');
    }
    const event = { type: 'message_pin', id: m.id, grp: m.grp || null, peer: m.grp ? null : m.recipient, sender: m.sender, pinned_at: pinnedAt, pinned_by: pinnedBy, msg: full };
    if (m.grp) pushGroup(m.grp, event);
    else { push(m.recipient, event); push(m.sender, event); }
    return { ok: true, id: m.id, pinned: wantPin, msg: full };
  },
  // Удалить сообщение: своё или любое в группе (если админ/владелец)
  'POST /api/messages/delete': async (me, b) => {
    const m = q.msg.get(Number(b.id));
    if (!m || m.kind) throw [404, 'Сообщение не найдено'];
    if (m.channel) {
      if (!servers.canAccessChannel(m.channel, me.id)) throw [404, 'Сообщение не найдено'];
      if (m.sender !== me.id && !canInChannel(m.channel, me.id, 'MANAGE_MESSAGES')) throw [403, 'Нет прав на удаление'];
    } else if (m.grp) {
      const g = q.group.get(m.grp);
      if (!g || !isMember(m.grp, me.id)) throw [404, 'Сообщение не найдено'];
      if (m.sender !== me.id && !isGroupAdmin(g, me.id)) {
        throw [403, 'Удалять чужие сообщения могут только администраторы группы'];
      }
    } else {
      if (m.sender !== me.id) throw [403, 'Нельзя удалить чужое сообщение'];
    }
    q.delMsg.run(m.id);
    if (m.file) {
      q.delFile.run(m.file);
      fs.rmSync(path.join(FILES_DIR, m.file), { force: true });
    }
    const event = { type: 'message_deleted', id: m.id, grp: m.grp || null, peer: m.grp ? null : m.recipient, sender: m.sender };
    if (m.channel) pushChannel(m.channel, { ...event, channel: m.channel });
    else if (m.grp) pushGroup(m.grp, event);
    else { push(m.recipient, event); push(me.id, event); }
    return { ok: true };
  },
  'GET /api/groups': async (me) => q.groupsOf.all(me.id).map(groupView),
  // Новая группа из друзей; имя можно не задавать
  'POST /api/groups/create': async (me, b) => {
    const users = pickFriends(me, b.users);
    if (!users.length) throw [400, 'Выберите хотя бы одного друга'];
    if (users.length + 1 > MAX_GROUP) throw [400, `В группе не больше ${MAX_GROUP} участников`];
    const now = Date.now();
    const gid = Number(q.addGroup.run(String(b.name || '').trim().slice(0, 100), me.id, now).lastInsertRowid);
    for (const u of [me, ...users]) q.addMember.run(gid, u.id, now);
    groupMsg(gid, me, '', 'create');
    pushGroup(gid, { type: 'groups' });
    return groupView(q.group.get(gid));
  },
  // Добавление друзей в группу (с учётом прав и чёрного списка)
  'POST /api/groups/add': async (me, b) => {
    const g = memberGroup(me, b.group);
    const perms = parsePerms(g.perms);
    if (!perms.add_members && !isGroupAdmin(g, me.id)) {
      throw [403, 'Приглашение участников отключено администратором группы'];
    }
    const ids = memberIds(g.id);
    const users = pickFriends(me, b.users, ids);
    if (!users.length) throw [400, 'Выберите друзей'];
    for (const u of users) {
      if (q.isBanned.get(g.id, u.id)) {
        throw [403, `Пользователь ${u.username} заблокирован в этой группе`];
      }
    }
    if (ids.length + users.length > MAX_GROUP) throw [400, `В группе не больше ${MAX_GROUP} участников`];
    for (const u of users) {
      q.addMember.run(g.id, u.id, Date.now());
      groupMsg(g.id, me, u.username, 'add');
    }
    pushGroup(g.id, { type: 'groups' });
    return groupView(g);
  },
  // Выйти самому или исключить участника (админы могут кикать обычных участников, владелец — всех)
  'POST /api/groups/remove': async (me, b) => {
    const g = memberGroup(me, b.group);
    const uid = Number(b.user) || me.id;
    const self = uid === me.id;
    if (!self) {
      if (!isGroupAdmin(g, me.id)) throw [403, 'Исключать участников могут только администраторы группы'];
      if (uid === g.owner) throw [403, 'Нельзя исключить владельца группы'];
      const targetMem = q.groupMember.get(g.id, uid);
      if (targetMem?.role === 'admin' && me.id !== g.owner) {
        throw [403, 'Исключить администратора может только владелец группы'];
      }
    }
    const u = q.userById.get(uid);
    if (!u || !isMember(g.id, uid)) throw [404, 'Участник не найден'];
    groupMsg(g.id, me, u.username, self ? 'leave' : 'kick');
    typing.stop(uid, typingTarget(uid, 0, g.id));
    q.delMember.run(g.id, uid);
    kickFromCall(g.id, uid);
    push(uid, { type: 'groups' });
    const rest = memberIds(g.id);
    if (!rest.length) dropGroup(g.id);
    else {
      if (g.owner === uid) q.setOwner.run(rest[0], g.id); // владелец ушёл — группа переходит следующему
      pushGroup(g.id, { type: 'groups' });
    }
    return { ok: true };
  },
  'POST /api/groups/rename': async (me, b) => {
    const g = memberGroup(me, b.group);
    const perms = parsePerms(g.perms);
    if (!perms.change_info && !isGroupAdmin(g, me.id)) {
      throw [403, 'Изменять название группы могут только администраторы'];
    }
    const name = String(b.name || '').trim().slice(0, 100);
    if (name === g.name) return groupView(g);
    q.rename.run(name, g.id);
    groupMsg(g.id, me, name, 'rename');
    pushGroup(g.id, { type: 'groups' });
    return groupView(q.group.get(g.id));
  },
  // Настройки группы (название, описание, права)
  'POST /api/groups/settings': async (me, b) => {
    const g = memberGroup(me, b.group);
    const admin = isGroupAdmin(g, me.id);
    const curPerms = parsePerms(g.perms);
    if (!admin && (!curPerms.change_info || b.perms !== undefined)) {
      throw [403, 'Настройки группы доступны только администраторам'];
    }
    const name = b.name !== undefined ? String(b.name || '').trim().slice(0, 100) : g.name;
    const description = b.description !== undefined ? String(b.description || '').trim().slice(0, 500) : (g.description || '');
    const perms = (admin && b.perms) ? JSON.stringify({ ...curPerms, ...b.perms }) : (g.perms || JSON.stringify(curPerms));
    q.setGroupSettings.run(name, description, perms, g.id);
    if (name !== g.name) groupMsg(g.id, me, name, 'rename');
    pushGroup(g.id, { type: 'groups' });
    return groupView(q.group.get(g.id));
  },
  'POST /api/groups/delete': async (me, b) => {
    const g = memberGroup(me, b.group);
    if (g.owner !== me.id) throw [403, 'Удалить группу может только её владелец'];
    const ids = memberIds(g.id);
    dropGroup(g.id);
    for (const uid of ids) {
      kickFromCall(g.id, uid);
      push(uid, { type: 'groups' });
    }
    return { ok: true };
  },
  // Назначение / снятие прав администратора (только владелец)
  'POST /api/groups/member/role': async (me, b) => {
    const g = memberGroup(me, b.group);
    if (g.owner !== me.id) throw [403, 'Назначать роли может только владелец группы'];
    const uid = Number(b.user);
    if (!uid || uid === me.id) throw [400, 'Некорректный участник'];
    if (!isMember(g.id, uid)) throw [404, 'Участник не найден в группе'];
    const role = b.role === 'admin' ? 'admin' : 'member';
    q.setMemberRole.run(role, g.id, uid);
    const target = q.userById.get(uid);
    groupMsg(g.id, me, `${target?.username || uid}:${role}`, 'role');
    pushGroup(g.id, { type: 'groups' });
    return groupView(q.group.get(g.id));
  },
  // Тег участника и его цвет
  'POST /api/groups/member/tag': async (me, b) => {
    const g = memberGroup(me, b.group);
    if (!isGroupAdmin(g, me.id)) throw [403, 'Управлять тегами могут только администраторы группы'];
    const uid = Number(b.user);
    if (!uid || !isMember(g.id, uid)) throw [404, 'Участник не найден в группе'];
    const tag = String(b.tag || '').trim().slice(0, 32);
    let tagColor = String(b.color || '').trim();
    if (tagColor && !/^#[0-9a-f]{6}$/i.test(tagColor)) tagColor = '';
    q.setMemberTag.run(tag || null, tagColor || null, g.id, uid);
    const target = q.userById.get(uid);
    groupMsg(g.id, me, `${target?.username || uid}:${tag}`, 'tag');
    pushGroup(g.id, { type: 'groups' });
    return groupView(q.group.get(g.id));
  },
  // Мут участника
  'POST /api/groups/member/mute': async (me, b) => {
    const g = memberGroup(me, b.group);
    if (!isGroupAdmin(g, me.id)) throw [403, 'Мутить участников могут только администраторы группы'];
    const uid = Number(b.user);
    if (!uid || uid === me.id) throw [400, 'Нельзя замутить себя'];
    if (uid === g.owner) throw [403, 'Нельзя замутить владельца группы'];
    const targetMem = q.groupMember.get(g.id, uid);
    if (targetMem?.role === 'admin' && me.id !== g.owner) {
      throw [403, 'Замутить администратора может только владелец группы'];
    }
    const durSec = Math.max(0, Number(b.duration) || 0); // секунды (0 — размут)
    const until = durSec > 0 ? Date.now() + durSec * 1000 : 0;
    q.setMemberMute.run(until, g.id, uid);
    const target = q.userById.get(uid);
    groupMsg(g.id, me, `${target?.username || uid}:${durSec}`, durSec > 0 ? 'mute' : 'unmute');
    pushGroup(g.id, { type: 'groups' });
    return groupView(q.group.get(g.id));
  },
  // Блокировка (бан) участника
  'POST /api/groups/member/ban': async (me, b) => {
    const g = memberGroup(me, b.group);
    if (!isGroupAdmin(g, me.id)) throw [403, 'Блокировать участников могут только администраторы группы'];
    const uid = Number(b.user);
    if (!uid || uid === me.id) throw [400, 'Нельзя заблокировать себя'];
    if (uid === g.owner) throw [403, 'Нельзя заблокировать владельца группы'];
    const targetMem = q.groupMember.get(g.id, uid);
    if (targetMem?.role === 'admin' && me.id !== g.owner) {
      throw [403, 'Заблокировать администратора может только владелец группы'];
    }
    const reason = String(b.reason || '').trim().slice(0, 200);
    q.addBan.run(g.id, uid, me.id, reason || null, Date.now());
    if (isMember(g.id, uid)) {
      q.delMember.run(g.id, uid);
      kickFromCall(g.id, uid);
      push(uid, { type: 'groups' });
    }
    const target = q.userById.get(uid);
    groupMsg(g.id, me, `${target?.username || uid}:${reason}`, 'ban');
    pushGroup(g.id, { type: 'groups' });
    return groupView(q.group.get(g.id));
  },
  // Список заблокированных в группе
  'GET /api/groups/bans': async (me, _b, url) => {
    const g = memberGroup(me, url.searchParams.get('group'));
    if (!isGroupAdmin(g, me.id)) throw [403, 'Чёрный список доступен только администраторам'];
    return q.groupBans.all(g.id);
  },
  // Разблокировка в группе
  'POST /api/groups/unban': async (me, b) => {
    const g = memberGroup(me, b.group);
    if (!isGroupAdmin(g, me.id)) throw [403, 'Разблокировать участников могут только администраторы группы'];
    const uid = Number(b.user);
    const target = q.userById.get(uid);
    q.delBan.run(g.id, uid);
    groupMsg(g.id, me, target?.username || String(uid), 'unban');
    pushGroup(g.id, { type: 'groups' });
    return { ok: true, bans: q.groupBans.all(g.id) };
  },
  // Передача владения группой
  'POST /api/groups/transfer': async (me, b) => {
    const g = memberGroup(me, b.group);
    if (g.owner !== me.id) throw [403, 'Передать права создателя может только текущий владелец группы'];
    const uid = Number(b.user);
    if (!uid || uid === me.id) throw [400, 'Некорректный участник'];
    if (!isMember(g.id, uid)) throw [404, 'Участник не найден в группе'];
    q.setOwner.run(uid, g.id);
    q.setMemberRole.run('admin', g.id, me.id); // Бывший владелец становится админом
    const target = q.userById.get(uid);
    groupMsg(g.id, me, target?.username || String(uid), 'transfer');
    pushGroup(g.id, { type: 'groups' });
    return groupView(q.group.get(g.id));
  },
  'GET /api/group/messages': async (me, _b, url) => {
    const g = memberGroup(me, url.searchParams.get('group'));
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 50));
    if (url.searchParams.has('after')) {
      const after = Number(url.searchParams.get('after')) || 0;
      return q.groupHistoryAfter.all(g.id, after, Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 200))).map(msgOut);
    }
    const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
    return messageExtras.decorateMany(q.groupHistory.all(g.id, before, limit).reverse().map(msgBase), me.id);
  },
  'POST /api/group/messages': async (me, b) => {
    const g = validateGroupPost(me, b.group);
    const text = String(b.text || '').trim().slice(0, 4000);
    if (!text) throw [400, 'Пустое сообщение'];
    const previous = findSent(me, b, { group: g.id });
    if (previous) return previous;
    return groupMsg(g.id, me, text, null, null, chatFeatures.validateReply(me, 0, g.id, b.reply), null, b.clientId);
  },
  'GET /api/gifs': async (me) => q.gifs.all(me.id),
  // ★ на гифке в чате: в избранное
  'POST /api/gifs/fav': async (me, b) => {
    const f = q.file.get(String(b.file || ''));
    if (!canSee(me, f) || f.type !== 'image/gif') throw [404, 'Гифка не найдена'];
    if (f.size > MAX_GIF) throw [413, `Гифка больше ${MAX_GIF / 1048576} МБ`];
    const src = path.join(FILES_DIR, f.id);
    const hash = f.gif || await sha256File(src);
    if (!f.gif) q.setFileGif.run(hash, f.id);
    addFavGif(me.id, hash, f.w, f.h, f.size, src);
    return { hash, gifs: q.gifs.all(me.id) };
  },
  'POST /api/gifs/unfav': async (me, b) => {
    const hash = String(b.hash || '');
    q.delGif.run(me.id, hash);
    // отправленные гифки — отдельные вложения, им удаление из избранного не мешает
    if (/^[0-9a-f]{64}$/.test(hash) && !q.gifUsers.get(hash).n) fs.rmSync(gifPath(hash), { force: true });
    return q.gifs.all(me.id);
  },
  // Гифка из избранного в беседу: новое вложение — жёсткая ссылка на тот же файл
  'POST /api/gifs/send': async (me, b) => {
    const g = q.gif.get(me.id, String(b.hash || ''));
    if (!g) throw [404, 'Гифка не найдена'];
    const gid = Number(b.group) || 0;
    const peer = gid ? 0 : Number(b.peer) || 0;
    const channel = b.channel ? String(b.channel) : null;
    const { replyId: reply } = fileTarget(me, gid, peer, channel, b.reply);
    const id = crypto.randomBytes(16).toString('hex');
    try { fs.linkSync(gifPath(g.hash), path.join(FILES_DIR, id)); } catch { fs.copyFileSync(gifPath(g.hash), path.join(FILES_DIR, id)); }
    return postFile(me, peer, gid, { id, name: g.hash.slice(0, 12) + '.gif', size: g.size, type: 'image/gif', w: g.w, h: g.h, gif: g.hash }, reply, '', null, channel);
  },
  // Звуки свои и тех, с кем звоним (?users=1,2,3): только свои и контактов
  'GET /api/sounds': async (me, _b, url) => {
    const ok = new Set([me.id, ...contactIds(me.id)]);
    const ids = String(url.searchParams.get('users') || me.id).split(',').map(Number).filter((id) => ok.has(id));
    return [...new Set(ids)].flatMap((id) => q.soundsOf.all(id));
  },
  'POST /api/sounds/edit': async (me, b) => {
    const s = mySound(me, b.id);
    const f = soundFields(b);
    q.editSound.run(f.name, f.emoji, f.vol, s.id);
    return q.soundsOf.all(me.id);
  },
  'POST /api/sounds/delete': async (me, b) => {
    const s = mySound(me, b.id);
    q.delSound.run(s.id);
    fs.rmSync(path.join(SOUNDS_DIR, s.file), { force: true });
    return q.soundsOf.all(me.id);
  },
  // Название видео для очереди совместного просмотра
  'GET /api/yt/info': async (_me, _b, url) => {
    const v = String(url.searchParams.get('v') || '');
    if (!/^[\w-]{11}$/.test(v)) throw [400, 'Неверная ссылка на видео'];
    if (!ytInfo.has(v)) {
      const watch = 'https://www.youtube.com/watch?v=' + v;
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(watch), { signal: AbortSignal.timeout(6000) }).catch(() => null);
      if (!r?.ok) return { title: '', author: '' }; // не кэшируем: могло не ответить
      const j = await r.json().catch(() => ({}));
      if (ytInfo.size >= 2000) ytInfo.delete(ytInfo.keys().next().value);
      ytInfo.set(v, { title: String(j.title || '').slice(0, 200), author: String(j.author_name || '').slice(0, 100) });
    }
    return ytInfo.get(v);
  },
  // Название трека Spotify для очереди «Слушаем вместе» (oEmbed Spotify)
  'GET /api/sp/info': async (_me, _b, url) => {
    const id = String(url.searchParams.get('id') || '');
    if (!/^(track|episode)\/[A-Za-z0-9]{22}$/.test(id)) throw [400, 'Неверная ссылка на трек'];
    if (!spInfo.has(id)) {
      const r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/' + id), { signal: AbortSignal.timeout(6000) }).catch(() => null);
      if (!r?.ok) return { title: '' };
      const j = await r.json().catch(() => ({}));
      if (spInfo.size >= 2000) spInfo.delete(spInfo.keys().next().value);
      spInfo.set(id, { title: String(j.title || '').slice(0, 200) });
    }
    return spInfo.get(id);
  },
  // Диагностический показ экрана не требует подключения к LiveKit.
  'POST /api/support/screen/start': (me, b) => supportScreens.start(me.id, String(b.request || '')),
  'POST /api/support/screen/frame': (me, b) => supportScreens.frame(me.id, b),
  'POST /api/support/screen/stop': (me, b) => supportScreens.finish(me.id, b),
  // Токен в LiveKit-комнату звонка с другом, в группе или в голосовом канале сервера
  'GET /api/call/status': async (me, _b, url) => {
    const peer = Number(url.searchParams.get('peer'));
    if (!isFriend(me.id, peer)) throw [403, 'Звонить можно только друзьям'];
    if (social.isBlocked(me.id, peer)) throw [403, 'Пользователь заблокирован'];
    return { users: dcalls.users(me.id, peer) };
  },
  'POST /api/call/token': async (me, b) => issueCallToken(me, b),
  'POST /api/livekit/token': async (me, b) => issueCallToken(me, b),
};

async function issueCallToken(me, b) {
  let room;
  if (b.channel || (typeof b.room === 'string' && b.room.startsWith('ch_'))) {
    const channelId = String(b.channel || b.room).replace(/^ch_/, '');
    if (!servers.canAccessChannel(channelId, me.id, 'voice')) throw [403, 'Нет доступа к голосовому каналу'];
    room = `ch_${channelId}`;
  } else if (b.group) room = groupRoom(memberGroup(me, b.group).id);
  else {
    const peer = Number(b.peer);
    if (!isFriend(me.id, peer)) throw [403, 'Звонить можно только друзьям'];
    if (social.isBlocked(me.id, peer)) throw [403, 'Пользователь заблокирован'];
    room = roomFor(me.id, peer);
  }
  const at = new AccessToken(LK_KEY, LK_SECRET, { identity: String(me.id), name: me.username, ttl: '1m' });
  at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true,
    canPublishSources: sourceIds(!!me.voice_muted) });
  return { url: LK_URL, token: await at.toJwt(), room };
}

const bearer = (req) => (req.headers.authorization || '').replace('Bearer ', '');

function fileTarget(me, gid, peer, channel = null, reply = null, retry, file) {
  if (channel) {
    if (gid || peer) throw [400, 'Укажите одну беседу'];
    return servers.validatePost(me, channel, reply, retry, file);
  }
  if (gid) {
    const g = validateGroupPost(me, gid);
    const perms = parsePerms(g.perms);
    if (!perms.send_media && !isGroupAdmin(g, me.id)) throw [403, 'Отправка файлов отключена администратором группы'];
  }
  if (!gid && !isFriend(me.id, peer)) throw [403, 'Отправлять файлы можно только друзьям'];
  if (!gid && social.isBlocked(me.id, peer)) throw [403, 'Пользователь заблокирован'];
  const previous = retry && findSent(me, retry, { peer, group: gid || null, file });
  return previous ? { previous } : { replyId: chatFeatures.validateReply(me, peer, gid, reply) };
}
// Each forward has its own file ID and audience. File bytes are immutable,
// so unlinking a message must not remove another chat's copy.
async function prepareForwardFile(me, sourceId, peer, gid, channel) {
  const source = q.file.get(sourceId);
  if (!canSee(me, source)) throw [404, 'Вложение не найдено'];
  fileTarget(me, gid, peer, channel);
  const id = crypto.randomBytes(16).toString('hex');
  const from = path.join(FILES_DIR, source.id);
  const to = path.join(FILES_DIR, id);
  try {
    await fs.promises.link(from, to);
  } catch (err) {
    if (err.code === 'ENOENT') throw [404, 'Вложение не найдено'];
    const disk = fs.statfsSync(FILES_DIR);
    if (disk.bavail * disk.bsize - source.size < MIN_FREE) throw [507, 'На сервере закончилось место'];
    await fs.promises.copyFile(from, to, fs.constants.COPYFILE_EXCL);
  }
  return {
    id,
    save(created) {
      if (!canSee(me, q.file.get(sourceId))) throw [404, 'Вложение недоступно'];
      fileTarget(me, gid, peer, channel);
      q.addFile.run(id, me.id, peer, source.name, source.size, source.type, source.w, source.h, created,
        gid || null, source.gif, source.media, source.duration, channel || null);
    },
    discard() { fs.rmSync(to, { force: true }); },
  };
}

// Membership, slowmode and media permissions may change while the file is uploading.
function postFile(me, peer, gid, meta, reply = null, text = '', album = null, channel = null, clientId = null) {
  try {
    const body = { text, reply, clientId };
    const { previous } = fileTarget(me, gid, peer, channel, reply, body, meta);
    if (previous) {
      // An overlapping upload with the same id finished first.
      fs.rmSync(path.join(FILES_DIR, meta.id), { force: true });
      return previous;
    }
    q.addFile.run(meta.id, me.id, peer, meta.name, meta.size, meta.type, meta.w, meta.h, Date.now(), gid || null, meta.gif ?? null, meta.media ?? null, meta.duration ?? null, channel);
    if (channel) return servers.sendChannelMessage(me, channel, body, meta, album);
    if (gid) return groupMsg(gid, me, text, null, meta, reply, album, clientId);
    const created = Date.now();
    const { lastInsertRowid } = q.addMsg.run(me.id, peer, text, created, meta.id, null, null, album, clientId);
    const msg = messageExtras.decorate(
      chatFeatures.attachReply({ id: Number(lastInsertRowid), sender: me.id, recipient: peer, text, created, file: meta, album, pinned_at: null, pinned_by: null, ...(clientId ? { clientId } : {}) }, reply),
      me.id
    );
    push(peer, { type: 'message', msg });
    push(me.id, { type: 'message', msg });
    return msg;
  } catch (err) {
    q.delFile.run(meta.id);
    fs.rmSync(path.join(FILES_DIR, meta.id), { force: true });
    throw err;
  }
}

// Отправка файла в личку (?peer=) или в группу (?group=): тело запроса — сам файл, имя и размеры
// превью — в параметрах. Пишем потоком сразу на диск, в память файл целиком не попадает.
async function uploadFile(req, res, url, send) {
  const me = verify(bearer(req));
  if (!me) return send(401, { error: 'Нужно войти' });
  const gid = Number(url.searchParams.get('group')) || 0;
  const peer = gid ? 0 : Number(url.searchParams.get('peer'));
  const channel = url.searchParams.get('channel') || null;
  const size = Number(req.headers['content-length']);
  if (!size) return send(400, { error: 'Пустой файл' });
  if (size > MAX_FILE) return send(413, { error: `Файл больше ${MAX_FILE / 1048576} МБ` });
  const name = String(url.searchParams.get('name') || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().slice(0, 200) || 'file';
  const ct = String(req.headers['content-type'] || '').toLowerCase().split(';')[0].trim();
  const type = /^[\w.+-]+\/[\w.+-]+$/.test(ct) ? ct : 'application/octet-stream';
  const dim = (k) => { const v = Math.round(Number(url.searchParams.get(k))); return v > 0 && v < 1e5 ? v : null; };
  const albumRaw = String(url.searchParams.get('album') || '').trim();
  const album = /^[a-zA-Z0-9_-]{4,48}$/.test(albumRaw) ? albumRaw : null;
  const text = String(url.searchParams.get('text') || '').trim().slice(0, 4000);
  const clientId = url.searchParams.get('clientId');
  let reply = url.searchParams.get('reply');
  try {
    const target = fileTarget(me, gid, peer, channel, reply, { text, reply, clientId }, { name, size, type });
    if (target.previous) return send(200, target.previous);
    reply = target.replyId;
  } catch (err) {
    if (Array.isArray(err)) return send(err[0], { error: err[1] });
    console.error(err);
    return send(500, { error: 'Не удалось проверить вложение' });
  }
  const disk = fs.statfsSync(FILES_DIR);
  if (disk.bavail * disk.bsize - size < MIN_FREE) return send(507, { error: 'На сервере закончилось место' });
  const id = crypto.randomBytes(16).toString('hex');
  const file = path.join(FILES_DIR, id);
  let got = 0;
  const hash = type === 'image/gif' ? crypto.createHash('sha256') : null; // для избранных гифок
  try {
    await pipeline(req, async function* (src) {
      for await (const chunk of src) {
        got += chunk.length;
        if (got > size) throw new Error('too long');
        hash?.update(chunk);
        yield chunk;
      }
    }, fs.createWriteStream(file + '.part'));
    if (got !== size) throw new Error('incomplete');
    fs.renameSync(file + '.part', file);
  } catch {
    fs.rmSync(file + '.part', { force: true });
    return res.headersSent || res.destroyed || send(400, { error: 'Загрузка прервалась' });
  }
  const meta = { id, name, size, type, w: dim('w'), h: dim('h'), gif: hash?.digest('hex') ?? null };
  if (url.searchParams.get('media') === 'voice' && type.startsWith('audio/')) meta.media = 'voice';
  const duration=Number(url.searchParams.get('duration'));
  if(meta.media==='voice' && duration>0 && duration<=300)meta.duration=duration;
  try { send(200, postFile(me, peer, gid, meta, reply, text, album, channel, clientId)); }
  catch (err) {
    if (Array.isArray(err)) return send(err[0], { error: err[1] });
    console.error(err);
    return send(500, { error: 'Не удалось сохранить файл' });
  }
}

// Небольшой файл целиком в память (картинки профиля, гифки, звуки); null — загрузка прервалась
async function readBody(req, size) {
  const chunks = [];
  let got = 0;
  try {
    for await (const chunk of req) {
      got += chunk.length;
      if (got > size) return null;
      chunks.push(chunk);
    }
  } catch {
    return null;
  }
  return got === size ? Buffer.concat(chunks) : null;
}
const sizeError = (req, max, what) => {
  const size = Number(req.headers['content-length']);
  if (!size) return [400, 'Пустой файл'];
  if (size > max) return [413, `${what} больше ${max / 1048576} МБ`];
  return null;
};

// Аватарка или баннер (?kind=banner): тело — картинка, уже обрезанная и уменьшенная клиентом
const MAGIC = { png: /^\x89PNG/, jpg: /^\xff\xd8\xff/, gif: /^GIF8/, webp: /^RIFF....WEBP/s };
async function uploadImage(req, res, url, send, target = null) {
  const me = target || verify(bearer(req));
  if (!me) return send(401, { error: 'Нужно войти' });
  const kind = url.searchParams.get('kind') === 'banner' ? 'banner' : 'avatar';
  const ext = IMAGE_EXT[String(req.headers['content-type'] || '').toLowerCase()];
  if (!ext) return send(415, { error: 'Нужна картинка PNG, JPEG, WebP или GIF' });
  const bad = sizeError(req, MAX_IMAGE, 'Картинка');
  if (bad) return send(bad[0], { error: bad[1] });
  const data = await readBody(req, Number(req.headers['content-length']));
  if (!data) return res.destroyed || send(400, { error: 'Загрузка прервалась' });
  if (!MAGIC[ext].test(data.subarray(0, 12).toString('latin1'))) return send(415, { error: 'Файл не похож на картинку' });
  if (!q.userById.get(me.id)) return send(404, { error: 'Пользователь не найден' });
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(AVATARS_DIR, name), data);
  setImage(me.id, kind, name);
  pushProfile(me.id);
  if (target) auditLog(req, 'profile_image', me.id, { username: adminUser(me.id).username, kind });
  send(200, target ? userCard(adminUser(me.id)) : selfView(q.userById.get(me.id)));
}

// Своя гифка с компьютера — сразу в избранное (?w=&h= — размер для превью)
async function uploadGif(req, res, url, send) {
  const me = verify(bearer(req));
  if (!me) return send(401, { error: 'Нужно войти' });
  const bad = sizeError(req, MAX_GIF, 'Гифка');
  if (bad) return send(bad[0], { error: bad[1] });
  const data = await readBody(req, Number(req.headers['content-length']));
  if (!data) return res.destroyed || send(400, { error: 'Загрузка прервалась' });
  if (!MAGIC.gif.test(data.subarray(0, 4).toString('latin1'))) return send(415, { error: 'Это не GIF' });
  const dim = (k) => { const v = Math.round(Number(url.searchParams.get(k))); return v > 0 && v < 1e5 ? v : null; };
  try {
    addFavGif(me.id, crypto.createHash('sha256').update(data).digest('hex'), dim('w'), dim('h'), data.length, data);
  } catch (e) {
    return Array.isArray(e) ? send(e[0], { error: e[1] }) : send(500, { error: 'Ошибка сервера' });
  }
  send(200, q.gifs.all(me.id));
}

// Новый звук звуковой панели (?name=&emoji=&vol=): тело — уже обрезанный клиентом звук
const SOUND_MAGIC = { wav: /^RIFF....WAVE/s, mp3: /^(ID3|\xff[\xe0-\xff])/, ogg: /^OggS/ };
async function uploadSound(req, res, url, send) {
  const me = verify(bearer(req));
  if (!me) return send(401, { error: 'Нужно войти' });
  const ext = SOUND_EXT[String(req.headers['content-type'] || '').toLowerCase()];
  if (!ext) return send(415, { error: 'Нужен звук WAV, MP3 или OGG' });
  const bad = sizeError(req, MAX_SOUND, 'Звук');
  if (bad) return send(bad[0], { error: bad[1] });
  let f;
  try {
    f = soundFields(Object.fromEntries(url.searchParams));
    if (q.soundCount.get(me.id).n >= MAX_SOUNDS) throw [400, `Своих звуков не больше ${MAX_SOUNDS}`];
  } catch (e) { return send(e[0], { error: e[1] }); }
  const data = await readBody(req, Number(req.headers['content-length']));
  if (!data) return res.destroyed || send(400, { error: 'Загрузка прервалась' });
  if (!SOUND_MAGIC[ext].test(data.subarray(0, 12).toString('latin1'))) return send(415, { error: 'Файл не похож на звук' });
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(SOUNDS_DIR, name), data);
  q.addSound.run(me.id, f.name, f.emoji, name, f.vol, Date.now());
  send(200, q.soundsOf.all(me.id));
}

// Иконка группы (?group=id): загрузка картинки или удаление (?remove=1)
async function uploadGroupIcon(req, res, url, send) {
  const me = verify(bearer(req));
  if (!me) return send(401, { error: 'Нужно войти' });
  const gid = Number(url.searchParams.get('group'));
  const g = q.group.get(gid);
  if (!g || !isMember(gid, me.id)) return send(404, { error: 'Группа не найдена' });
  if (!isGroupAdmin(g, me.id)) return send(403, { error: 'Изменять иконку группы могут только администраторы' });
  if (url.searchParams.get('remove') === '1') {
    if (g.icon) fs.rmSync(path.join(AVATARS_DIR, g.icon), { force: true });
    q.setGroupIcon.run(null, gid);
    pushGroup(gid, { type: 'groups' });
    return send(200, groupView(q.group.get(gid)));
  }
  const ext = IMAGE_EXT[String(req.headers['content-type'] || '').toLowerCase()];
  if (!ext) return send(415, { error: 'Нужна картинка PNG, JPEG, WebP или GIF' });
  const bad = sizeError(req, MAX_IMAGE, 'Картинка');
  if (bad) return send(bad[0], { error: bad[1] });
  const data = await readBody(req, Number(req.headers['content-length']));
  if (!data) return res.destroyed || send(400, { error: 'Загрузка прервалась' });
  if (!MAGIC[ext].test(data.subarray(0, 12).toString('latin1'))) return send(415, { error: 'Файл не похож на картинку' });
  if (g.icon) fs.rmSync(path.join(AVATARS_DIR, g.icon), { force: true });
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(AVATARS_DIR, name), data);
  q.setGroupIcon.run(name, gid);
  pushGroup(gid, { type: 'groups' });
  send(200, groupView(q.group.get(gid)));
}

// Загрузка музыки для профиля пользователя (?title=): файл WAV, MP3 или OGG до 15 МБ
async function uploadMusic(req, res, url, send) {
  const me = verify(bearer(req));
  if (!me) return send(401, { error: 'Нужно войти' });
  const ext = SOUND_EXT[String(req.headers['content-type'] || '').toLowerCase()];
  if (!ext) return send(415, { error: 'Нужен аудиофайл WAV, MP3 или OGG' });
  const bad = sizeError(req, MAX_MUSIC, 'Аудиотрек');
  if (bad) return send(bad[0], { error: bad[1] });
  const data = await readBody(req, Number(req.headers['content-length']));
  if (!data) return res.destroyed || send(400, { error: 'Загрузка прервалась' });
  if (!SOUND_MAGIC[ext].test(data.subarray(0, 12).toString('latin1'))) return send(415, { error: 'Файл не похож на аудио' });
  const old = q.userById.get(me.id)?.music;
  if (old) fs.rmSync(path.join(SOUNDS_DIR, old), { force: true });
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(SOUNDS_DIR, name), data);
  const title = String(url.searchParams.get('title') || '').trim().slice(0, 100);
  q.setMusic.run(name, title || null, me.id);
  pushProfile(me.id);
  send(200, selfView(q.userById.get(me.id)));
}

// Аватарки, баннеры, избранные гифки и звуки видны всем, как в Discord: имена файлов не угадать,
// а содержимое по одному имени никогда не меняется
const PUBLIC_TYPES = { ...IMAGE_EXT, 'audio/wav': 'wav', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg' };
function sendImage(res, dir, name, send) {
  const file = path.join(dir, name);
  let st;
  try { st = fs.statSync(file); } catch { return send(404, { error: 'Нет файла' }); }
  const type = Object.keys(PUBLIC_TYPES).find((t) => name.endsWith('.' + PUBLIC_TYPES[t]));
  res.writeHead(200, {
    'Content-Type': type, 'Content-Length': st.size, 'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

// Картинки, видео и звук показываем прямо в чате, остальное — только скачивание
const INLINE = /^(image\/(png|jpeg|gif|webp|avif|bmp)|video\/(mp4|webm|ogg)|audio\/[\w.+-]+)$/;

// Скачивание вложения (с Range — чтобы видео можно было перематывать). Токен можно передать
// в ?token=, т.к. <img>/<video> не умеют слать заголовок Authorization. ?dl — всегда как файл.
function downloadFile(req, res, url, id, send) {
  const me = verify(bearer(req) || url.searchParams.get('token'));
  if (!me) return send(401, { error: 'Нужно войти' });
  const f = q.file.get(id);
  if (!canSee(me, f)) return send(404, { error: 'Файл не найден' });
  const inline = INLINE.test(f.type) && !url.searchParams.has('dl');
  const ascii = f.name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const headers = {
    'Content-Type': inline ? f.type : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=31536000, immutable',
    'Accept-Ranges': 'bytes',
  };
  let start = 0, end = f.size - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(Number(range[2]), end); }
    else start = Math.max(0, f.size - Number(range[2]));
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${f.size}` });
      return res.end();
    }
    res.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${f.size}` });
  } else res.writeHead(200, { ...headers, 'Content-Length': f.size });
  const stream = fs.createReadStream(path.join(FILES_DIR, id), { start, end });
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range');
  res.setHeader('Access-Control-Expose-Headers', 'X-Ringtone-Version, Content-Range');
  if (req.method === 'OPTIONS') return res.end();
  const url = new URL(req.url, 'http://x');
  const send = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === '/health') return send(200, { ok: true });
  if (url.pathname.startsWith('/api/apps/')) {
    try {
      if (await apps.raw(req, res, url, send, () => verify(bearer(req)))) return;
    } catch (error) {
      if (res.destroyed || res.headersSent) return;
      if (Array.isArray(error)) return send(error[0], { error: error[1] });
      console.error(error);
      return send(500, { error: 'Не удалось обработать приложение' });
    }
  }
  if (await youtubeRelay.handle(req, res, url, send)) return;
  if (await serveWeb(req, res, url)) return;
  try { if (await chatFeatures.raw(req, res, url, send)) return; } catch(e) { console.error(e); return send(500,{error:'Не удалось обработать стикер'}); }
  // Общая мелодия входящего звонка: файл кладёт админ в DATA_DIR/ringtone.mp3, отдаём только вошедшим
  if (url.pathname === '/api/ringtone' && req.method === 'GET') {
    if (!verify(bearer(req))) return send(401, { error: 'Нужно войти' });
    let st;
    try { st = fs.statSync(RINGTONE); } catch { return send(404, { error: 'Мелодия не задана' }); }
    const version = String(Math.floor(st.mtimeMs));
    if (url.searchParams.has('version')) return send(200, { version });
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': st.size, 'X-Ringtone-Version': version });
    return fs.createReadStream(RINGTONE).pipe(res);
  }
  if (url.pathname === '/api/dm/file' && req.method === 'POST') return uploadFile(req, res, url, send);
  if (url.pathname === '/api/me/image' && req.method === 'POST') return uploadImage(req, res, url, send);
  if (url.pathname === '/api/groups/icon' && req.method === 'POST') return uploadGroupIcon(req, res, url, send);
  if (url.pathname === '/api/me/music' && req.method === 'POST') return uploadMusic(req, res, url, send);
  if (url.pathname === '/api/gifs/upload' && req.method === 'POST') return uploadGif(req, res, url, send);
  if (url.pathname === '/api/sounds/upload' && req.method === 'POST') return uploadSound(req, res, url, send);
  const gicon = /^\/api\/games\/icon\/([ds]\d{1,20})$/.exec(url.pathname)?.[1];
  if (gicon && req.method === 'GET') {
    const file = await gameIcon(gicon);
    if (!file) return send(404, { error: 'Нет иконки' });
    const buf = fs.readFileSync(file);
    res.writeHead(200, {
      'Content-Type': buf[0] === 0x89 ? 'image/png' : 'image/jpeg', 'Content-Length': buf.length,
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=604800',
    });
    return res.end(buf);
  }
  const serverImage = /^\/api\/server-images\/([0-9a-f]{32})$/.exec(url.pathname)?.[1];
  if (serverImage && req.method === 'GET') {
    const image = servers.getImage(serverImage);
    if (!image) return send(404, { error: 'Изображение не найдено' });
    res.writeHead(200, {
      'Content-Type': image.mime, 'Content-Length': image.data.length,
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=604800, immutable',
    });
    return res.end(image.data);
  }
  const image = /^\/api\/avatars\/([0-9a-f]{32}\.(png|jpg|webp|gif))$/.exec(url.pathname)?.[1];
  if (image && req.method === 'GET') return sendImage(res, AVATARS_DIR, image, send);
  const gif = /^\/api\/gifs\/([0-9a-f]{64}\.gif)$/.exec(url.pathname)?.[1];
  if (gif && req.method === 'GET') return sendImage(res, GIFS_DIR, gif, send);
  const sound = /^\/api\/sounds\/([0-9a-f]{32}\.(wav|mp3|ogg))$/.exec(url.pathname)?.[1];
  if (sound && req.method === 'GET') return sendImage(res, SOUNDS_DIR, sound, send);
  const music = /^\/api\/music\/([0-9a-f]{32}\.(wav|mp3|ogg))$/.exec(url.pathname)?.[1];
  if (music && req.method === 'GET') return sendImage(res, SOUNDS_DIR, music, send);
  const fileId = /^\/api\/files\/([0-9a-f]{32})$/.exec(url.pathname)?.[1];
  if (fileId && req.method === 'GET') return downloadFile(req, res, url, fileId, send);
  const handler = resolveHandler(req.method, url.pathname);
  if (!handler) return send(404, { error: 'Not found' });
  try {
    let body = {};
    if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT' || req.method === 'DELETE') {
      // Верити принимает картинки, аудио и видео прямо в JSON — ему лимит побольше
      const serverForm = (req.method === 'POST' && url.pathname === '/api/servers') ||
        (req.method === 'PATCH' && /^\/api\/servers\/[^/]+$/.test(url.pathname));
      const max = url.pathname.startsWith('/api/verity') ? 60e6 : url.pathname === '/api/apps/save' ? 1_100_000
        : url.pathname === '/api/support/screen/frame' ? 710000 : serverForm ? 850_000 : 1e5;
      const chunks = [];
      let n = 0;
      for await (const chunk of req) {
        n += chunk.length;
        if (n > max) throw [413, 'Слишком большой запрос'];
        chunks.push(chunk);
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      if (raw) {
        try { body = JSON.parse(raw); } catch { throw [400, 'Неверный JSON']; }
      }
    }
    const open = url.pathname === '/api/register' || url.pathname === '/api/login';
    const me = open ? null : verify(bearer(req));
    if (!open && !me) throw [401, 'Нужно войти'];
    send(200, await handler(me, body, url));
  } catch (e) {
    if (Array.isArray(e)) return send(e[0], { error: e[1] });
    console.error(e);
    send(500, { error: 'Ошибка сервера' });
  }
});

// по умолчанию Node рвёт запрос через 5 минут — большой файл по медленному каналу не успел бы загрузиться
server.requestTimeout = 3 * 3600e3;

// --- «Смотрим и слушаем вместе» в беседе ---
// Плееры и очередь — у клиентов (как в звонке), сервер только пересылает их сообщения участникам
// беседы и помнит последнее состояние для тех, кто подключится позже. Кто слушает — по сокетам.
const parties = new Map(); // ключ беседы -> { state, who: Map<ws, uid> }
function partyRoom(me, conv) {
  const m = /^([ug])(\d{1,12})$/.exec(String(conv || ''));
  if (!m) return null;
  const id = Number(m[2]);
  if (m[1] === 'g') return isMember(id, me.id) ? { key: 'g' + id, members: memberIds(id), conv: () => 'g' + id } : null;
  if (!isFriend(me.id, id)) return null;
  const [a, b] = [me.id, id].sort((x, y) => x - y);
  return { key: `d${a}-${b}`, members: [a, b], conv: (uid) => 'u' + (uid === a ? b : a) };
}
const partyWho = (p) => [...new Set(p.who.values())];
// listeners — только тем, кто слушает; иначе всем участникам беседы (чтобы видели «слушают вместе»)
function partySend(room, ev, listeners, except) {
  const p = parties.get(room.key);
  for (const uid of room.members) for (const ws of sockets.get(uid) || []) {
    if (ws === except || ws.readyState !== 1 || (listeners && !p?.who.has(ws))) continue;
    ws.send(JSON.stringify({ ...ev, conv: room.conv(uid) }));
  }
}
const newerState = (a, b) => !b || a.v > b.v || (a.v === b.v && String(a.by) > String(b.by));
function partyLeave(ws) {
  const room = ws.partyRoom;
  if (!room) return;
  ws.partyRoom = null;
  const p = parties.get(room.key);
  if (!p) return;
  p.who.delete(ws);
  if (p.who.size) return partySend(room, { type: 'party_who', ids: partyWho(p) }, true);
  // никто больше не слушает — сессия закончилась
  parties.delete(room.key);
  if (p.state?.on) partySend(room, { type: 'party', from: 0, m: { t: 'state', s: { ...p.state, on: false, vid: null, queue: [], playing: false, v: p.state.v + 1 } } });
}
function onParty(ws, me, m) {
  const room = partyRoom(me, m.conv);
  if (!room) return;
  let p = parties.get(room.key);
  if (m.type === 'party_peek') {
    if (p?.state?.on) ws.send(JSON.stringify({ type: 'party', conv: m.conv, from: 0, m: { t: 'state', s: p.state } }));
    return;
  }
  if (m.type === 'party_leave') return ws.partyRoom?.key === room.key && partyLeave(ws);
  if (m.type === 'party_join') {
    if (ws.partyRoom && ws.partyRoom.key !== room.key) partyLeave(ws);
    if (!p) parties.set(room.key, (p = { state: null, who: new Map() }));
    p.who.set(ws, me.id);
    ws.partyRoom = room;
    ws.send(JSON.stringify({ type: 'party_joined', conv: m.conv, state: p.state?.on ? p.state : null, ids: partyWho(p) }));
    return partySend(room, { type: 'party_who', ids: partyWho(p) }, true, ws);
  }
  // m.m — сообщение сессии (state / sync / add), только от того, кто слушает
  const msg = m.m;
  if (!p?.who.has(ws) || !msg || typeof msg !== 'object' || JSON.stringify(msg).length > 30000) return;
  if (msg.t === 'state') {
    if (!msg.s || typeof msg.s.v !== 'number') return;
    if (newerState(msg.s, p.state)) p.state = msg.s;
    return partySend(room, { type: 'party', from: me.id, m: msg }, false, ws);
  }
  if (msg.t === 'sync' || msg.t === 'add' || msg.t === 'control') { msg.from=String(me.id); partySend(room, { type: 'party', from: me.id, m: msg }, true, ws); }
}

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws, req) => {
  // A broken transport must only affect this socket. Cleanup runs on 'close'.
  ws.on('error', () => ws.terminate());
  const me = verify(new URL(req.url, 'http://x').searchParams.get('token'));
  if (!me) return ws.close(4001, 'unauthorized');
  if (!sockets.has(me.id)) sockets.set(me.id, new Set());
  sockets.get(me.id).add(ws);
  ws.uid = me.id;
  ws.send(JSON.stringify({ type: 'me', user: selfView(me), heartbeat: true, delivery: true }));
  ws.send(JSON.stringify({ type: 'dcalls', calls: dcalls.snapshot(me.id).filter((c) => isFriend(me.id, c.peer)) }));
  q.seen.run(Date.now(), me.id);
  announce(me.id);

  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  // Сигналинг звонков: invite / accept / decline / end пересылаем другу
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.type === 'ping' && Number.isSafeInteger(m.at)) {
      ws.send(JSON.stringify({ type: 'pong', at: m.at }));
      return;
    }
    if (m.type === 'typing') {
      const gid = Number(m.group) || 0, peer = Number(m.peer) || 0;
      if (typeof m.active !== 'boolean' || (gid ? !isMember(gid, me.id) : !isFriend(me.id, peer) || social.isBlocked(me.id, peer))) return;
      return typing.set(ws, typingTarget(me.id, peer, gid), m.active);
    }
    // Голосовые каналы серверов: вход, обновление состояния (muted/deafened/video/screen), выход
    if (m.type === 'voice_join' || m.type === 'voice_state') {
      const channelId = String(m.channelId || m.channel || '').replace(/^ch_/, '');
      if (!channelId) return;
      try {
        servers.setVoiceState(channelId, me.id, {
          muted: !!m.muted, deafened: !!m.deafened, video: !!m.video, screen: !!m.screen,
        });
        ws.voiceChannel = channelId;
      } catch {}
      return;
    }
    if (m.type === 'voice_leave') {
      const channelId = String(m.channelId || m.channel || ws.voiceChannel || '').replace(/^ch_/, '');
      ws.voiceChannel = null;
      if (channelId) servers.setVoiceState(channelId, me.id, null);
      else servers.dropVoiceUser(me.id);
      return;
    }
    // клиент давно не трогали (или снова трогают) — «в сети» сам становится «неактивен»
    if (m.type === 'afk') {
      ws.afk = !!m.afk;
      return announce(me.id);
    }
    if (typeof m.type === 'string' && m.type.startsWith('party')) return onParty(ws, me, m);
    if (m.type === 'dcall_join' || m.type === 'dcall_leave') {
      const peer = Number(m.peer);
      if (!isFriend(me.id, peer) || social.isBlocked(me.id, peer)) return;
      if (m.type === 'dcall_join') dcalls.join(ws, peer);
      else dcalls.leave(ws);
      return;
    }
    // запущенные программы (null — показ игр выключен в настройках)
    if (m.type === 'procs') {
      ws.game = pickGame(m.procs);
      return announceGame(me.id);
    }
    // Групповой звонок: вошёл / вышел. ring — первый вошедший звонит остальным
    if (m.type === 'gcall_join' || m.type === 'gcall_leave') {
      const gid = Number(m.group);
      const g = q.group.get(gid);
      if (!g || !isMember(gid, me.id)) return;
      if (m.type === 'gcall_leave') return ws.gcall === gid && setGcall(ws, 0);
      const fresh = callUsers(gid).length === 0;
      setGcall(ws, gid);
      if (fresh && m.ring) {
        groupMsg(gid, me, '', 'call');
        for (const id of memberIds(gid)) if (id !== me.id) push(id, { type: 'gcall_ring', group: gid, from: { id: me.id, username: me.username } });
      }
      return;
    }
    const to = Number(m.to);
    if (!['call_invite', 'call_accept', 'call_decline', 'call_end'].includes(m.type) || !isFriend(me.id, to) || social.isBlocked(me.id, to)) return;
    if (m.type === 'call_end') dcalls.leave(ws);
    if (m.type === 'call_invite' && dcalls.users(me.id, to).includes(to)) {
      return push(me.id, { type: 'call_accept', from: { id: to, username: q.userById.get(to).username } });
    }
    push(to, { type: m.type, from: { id: me.id, username: me.username } });
    // остальные вкладки/устройства звонящего тоже должны убрать окно входящего звонка
    if (m.type !== 'call_invite') push(me.id, { type: m.type + '_self', peer: to });
  });
  ws.on('close', () => {
    typing.leave(ws);
    dcalls.leave(ws);
    setGcall(ws, 0);
    partyLeave(ws);
    const prevVoice = ws.voiceChannel || null;
    ws.voiceChannel = null;
    const set = sockets.get(me.id);
    set?.delete(ws);
    if (prevVoice && ![...(set || [])].some((other) => other.voiceChannel === prevVoice)) {
      servers.setVoiceState(prevVoice, me.id, null);
    }
    if (set && set.size === 0) {
      sockets.delete(me.id);
      supportScreens.stop(me.id);
      servers.dropVoiceUser(me.id);
    }
    q.seen.run(Date.now(), me.id);
    announce(me.id); // закрылось «активное» окно — остальные могут быть неактивны
    announceGame(me.id);
  });
});
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

// --- админка ---
// Отдельный HTTP-сервер только на 127.0.0.1, Caddy туда не проксирует: заходить через
// ssh -L 8081:127.0.0.1:8081 и вводить ADMIN_TOKEN. Без токена админка не запускается
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const ADMIN_PORT = Number(process.env.ADMIN_PORT || 8081);
const ADMIN_HTML = new URL('./admin.html', import.meta.url);
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const KEEP_BACKUPS = 5;
const MAX_RINGTONE = 5 * 1024 * 1024;

const qa = {
  users: db.prepare('SELECT id, username, display, avatar, created, seen, banned FROM users ORDER BY id DESC'),
  user: db.prepare(`SELECT ${cols('users')}, seen, banned, ban_reason, tokver, voice_muted FROM users WHERE id = ?`),
  setUsername: db.prepare('UPDATE users SET username = ? WHERE id = ?'),
  setVoiceMute: db.prepare('UPDATE users SET voice_muted = ? WHERE id = ?'),
  counts: db.prepare(`SELECT
    (SELECT COUNT(*) FROM friends WHERE (a = $id OR b = $id) AND status = 'accepted') AS friends,
    (SELECT COUNT(*) FROM friends WHERE (a = $id OR b = $id) AND status = 'pending') AS requests,
    (SELECT COUNT(*) FROM group_members WHERE uid = $id) AS grps,
    (SELECT COUNT(*) FROM messages WHERE sender = $id AND kind IS NULL) AS messages,
    (SELECT COUNT(*) FROM files WHERE sender = $id) AS files,
    (SELECT COALESCE(SUM(size), 0) FROM files WHERE sender = $id) AS filesSize,
    (SELECT COUNT(*) FROM gifs WHERE uid = $id) AS gifs,
    (SELECT COUNT(*) FROM sounds WHERE uid = $id) AS sounds`),
  stats: db.prepare(`SELECT
    (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM users WHERE banned IS NOT NULL) AS banned,
    (SELECT COUNT(*) FROM messages WHERE kind IS NULL) AS messages, (SELECT COUNT(*) FROM groups) AS grps,
    (SELECT COUNT(*) FROM files) AS files, (SELECT COALESCE(SUM(size), 0) FROM files) AS filesSize`),
  // бан заодно отзывает токены: после разбана старые сессии не оживают
  ban: db.prepare('UPDATE users SET banned = ?, ban_reason = ?, tokver = tokver + 1 WHERE id = ?'),
  unban: db.prepare('UPDATE users SET banned = NULL, ban_reason = NULL WHERE id = ?'),
  bumpTok: db.prepare('UPDATE users SET tokver = tokver + 1 WHERE id = ?'),
  setPass: db.prepare('UPDATE users SET pass = ?, tokver = tokver + 1 WHERE id = ?'),
  // всё, что удаляется вместе с аккаунтом: личные переписки в обе стороны, его сообщения и вложения в группах
  userGroupMsgs: db.prepare('SELECT id, grp FROM messages WHERE sender = ? AND grp IS NOT NULL'),
  delUserMsgs: db.prepare('DELETE FROM messages WHERE sender = ? OR (grp IS NULL AND recipient = ?)'),
  userFiles: db.prepare('SELECT id FROM files WHERE sender = ? OR (grp IS NULL AND recipient = ?)'),
  delUserFiles: db.prepare('DELETE FROM files WHERE sender = ? OR (grp IS NULL AND recipient = ?)'),
  userGifs: db.prepare('SELECT hash FROM gifs WHERE uid = ?'),
  delUserGifs: db.prepare('DELETE FROM gifs WHERE uid = ?'),
  delUserSounds: db.prepare('DELETE FROM sounds WHERE uid = ?'),
  delUserRels: db.prepare('DELETE FROM friends WHERE a = ? OR b = ?'),
  delUser: db.prepare('DELETE FROM users WHERE id = ?'),
  addAudit: db.prepare('INSERT INTO audit (at, actor, action, target, details) VALUES (?, ?, ?, ?, ?)'),
  audit: db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 300'),
};

const auditLog = (req, action, target = null, details = null) =>
  qa.addAudit.run(Date.now(), 'admin@' + (req.socket.remoteAddress || '?'), action, target, details && JSON.stringify(details));

function adminUser(id) {
  const u = qa.user.get(Number(id));
  if (!u) throw [404, 'Пользователь не найден'];
  return u;
}
// Карточка без текста переписки: только счётчики, друзья и группы
function userCard(u) {
  return {
    ...u, online: online(u.id), sessions: sockets.get(u.id)?.size || 0,
    counts: qa.counts.get({ id: u.id }),
    friends: q.relsOf.all(u.id, u.id, u.id).map((r) => ({
      id: r.id, username: r.username, rel: r.rel === 'accepted' ? 'friend' : r.a === u.id ? 'out' : 'in',
    })),
    groups: q.groupsOf.all(u.id).map((g) => ({ id: g.id, name: g.name, owner: g.owner === u.id, members: memberIds(g.id).length })),
  };
}

// Закрыть все соединения человека и выкинуть его из звонков. Клиент переподключится,
// получит отказ, на первом же запросе — 401 и экран входа
function dropSessions(uid) {
  for (const ws of sockets.get(uid) || []) ws.close(4001, 'unauthorized');
  servers.dropVoiceUser(uid);
  for (const g of q.groupsOf.all(uid)) lk.removeParticipant(groupRoom(g.id), String(uid)).catch(() => {});
  for (const f of friendIds(uid)) lk.removeParticipant(roomFor(uid, f), String(uid)).catch(() => {});
}

function deleteUser(u) {
  const rels = q.relsOf.all(u.id, u.id, u.id).map((r) => r.id);
  const groups = q.groupsOf.all(u.id);
  const groupMsgs = qa.userGroupMsgs.all(u.id);
  const files = qa.userFiles.all(u.id, u.id).map((f) => f.id);
  const gifs = qa.userGifs.all(u.id).map((g) => g.hash);
  const sounds = q.soundsOf.all(u.id).map((s) => s.file);
  let appFiles;
  dropSessions(u.id);
  db.exec('BEGIN');
  try {
    qa.delUserMsgs.run(u.id, u.id);
    qa.delUserFiles.run(u.id, u.id);
    qa.delUserGifs.run(u.id);
    qa.delUserSounds.run(u.id);
    verity.drop(u.id);
    appFiles = apps.drop(u.id);
    qa.delUserRels.run(u.id, u.id);
    for (const g of groups) {
      q.delMember.run(g.id, u.id);
      const rest = memberIds(g.id);
      if (rest.length) {
        if (g.owner === u.id) q.setOwner.run(rest[0], g.id); // владение — следующему, как при выходе
        continue;
      }
      // никого не осталось — удаляем группу целиком (файлы с диска — после COMMIT)
      files.push(...q.groupFiles.all(g.id).map((f) => f.id));
      q.delGroupFiles.run(g.id);
      q.delGroupMsgs.run(g.id);
      q.delGroup.run(g.id);
    }
    qa.delUser.run(u.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  for (const id of files) fs.rmSync(path.join(FILES_DIR, id), { force: true });
  for (const { file } of appFiles) apps.removeFile(file);
  for (const h of gifs) if (!q.gifUsers.get(h).n) fs.rmSync(gifPath(h), { force: true });
  for (const f of sounds) fs.rmSync(path.join(SOUNDS_DIR, f), { force: true });
  for (const f of [u.avatar, u.banner]) if (f) fs.rmSync(path.join(AVATARS_DIR, f), { force: true });
  shown.delete(u.id);
  for (const id of rels) push(id, { type: 'friends' });
  const members = new Map(groups.map((g) => [g.id, memberIds(g.id)]));
  for (const m of groupMsgs)
    for (const id of members.get(m.grp) || []) push(id, { type: 'message_deleted', id: m.id, grp: m.grp, peer: null, sender: u.id });
  for (const g of groups) pushGroup(g.id, { type: 'groups' });
}

// Копия базы через VACUUM INTO (cp пропустил бы WAL); храним последние KEEP_BACKUPS
function backup(tag) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').replace('.', '').slice(0, 18);
  const file = path.join(BACKUPS_DIR, `startrack-${stamp}-${tag}.db`);
  db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
  const all = fs.readdirSync(BACKUPS_DIR).filter((f) => /^startrack-.+\.db$/.test(f)).sort();
  for (const f of all.slice(0, -KEEP_BACKUPS)) fs.rmSync(path.join(BACKUPS_DIR, f), { force: true });
  return path.basename(file);
}
const backupsList = () => {
  try {
    return fs.readdirSync(BACKUPS_DIR).filter((f) => f.endsWith('.db')).sort().reverse()
      .map((f) => ({ name: f, size: fs.statSync(path.join(BACKUPS_DIR, f)).size }));
  } catch { return []; }
};

function dirSize(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    try { n += e.isDirectory() ? dirSize(p) : fs.statSync(p).size; } catch {}
  }
  return n;
}
function ringtoneInfo() {
  try {
    const st = fs.statSync(RINGTONE);
    return { size: st.size, updated: Math.floor(st.mtimeMs) };
  } catch { return null; }
}
// Временный пароль без похожих символов (l/1, O/0)
const PASS_CHARS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const tempPass = () => Array.from({ length: 12 }, () => PASS_CHARS[crypto.randomInt(PASS_CHARS.length)]).join('');

const sourceIds = (muted) => [TrackSource.CAMERA, ...(muted ? [] : [TrackSource.MICROPHONE]), TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO];
const managedRoom = (name) => /^(dm_\d+_\d+|grp_\d+|ch_[A-Za-z0-9_-]+)$/.test(name);
async function liveCalls(uid) {
  const rooms = (await lk.listRooms()).filter((r) => managedRoom(r.name));
  const calls = await Promise.all(rooms.map(async (r) => {
    try {
      const participants = await lk.listParticipants(r.name);
      return participants.some((p) => p.identity === String(uid)) ? { room: r.name, participants } : null;
    } catch (e) { if (e.code === 'not_found') return null; throw e; }
  }));
  return calls.filter(Boolean);
}
async function applyVoiceMute(uid, muted) {
  for (const c of await liveCalls(uid)) {
    const p = c.participants.find((p) => p.identity === String(uid));
    try {
      await lk.updateParticipant(c.room, p.identity, { permission: {
        canPublish: true, canSubscribe: true, canPublishData: true, canPublishSources: sourceIds(muted),
      } });
      if (muted) for (const t of p.tracks) if (t.source === TrackSource.MICROPHONE && !t.muted)
        await lk.mutePublishedTrack(c.room, p.identity, t.sid, true);
    } catch (e) { if (e.code !== 'not_found') throw e; }
  }
}
// В self-hosted LiveKit старый JWT живёт до истечения TTL. Повторная проверка
// возвращает ограничение и после подключения со старым токеном, включая старые клиенты.
let voiceQueue = Promise.resolve();
const voiceJob = (fn) => {
  const job = voiceQueue.then(fn);
  voiceQueue = job.catch(() => {});
  return job;
};
let voiceSweep = false;
setInterval(() => {
  if (voiceSweep || !db.prepare('SELECT 1 FROM users WHERE voice_muted = 1 LIMIT 1').get()) return;
  voiceSweep = true;
  voiceJob(async () => {
    for (const u of db.prepare('SELECT id FROM users WHERE voice_muted = 1').all()) await applyVoiceMute(u.id, true);
  }).catch((e) => console.error('Не удалось применить голосовой mute:', e.message)).finally(() => { voiceSweep = false; });
}, 5000).unref();
const screenRequests = new Map();

const adminRoutes = {
  'GET /api/stats': () => {
    const disk = fs.statfsSync(DATA_DIR);
    const parts = fs.readdirSync(DATA_DIR, { withFileTypes: true }).map((e) => {
      const p = path.join(DATA_DIR, e.name);
      return { name: e.name + (e.isDirectory() ? '/' : ''), size: e.isDirectory() ? dirSize(p) : fs.statSync(p).size };
    }).sort((a, b) => b.size - a.size);
    return {
      ...qa.stats.get(), online: sockets.size, connections: wss.clients.size, uptime: Math.round(process.uptime()),
      data: parts.reduce((s, p) => s + p.size, 0), parts,
      disk: { free: disk.bavail * disk.bsize, total: disk.blocks * disk.bsize },
      ringtone: ringtoneInfo(), backups: backupsList(),
    };
  },
  // Поиск по нику и отображаемому имени (без учёта регистра, в том числе для кириллицы)
  'GET /api/users': (_b, url) => {
    const s = String(url.searchParams.get('q') || '').trim().toLowerCase();
    return qa.users.all()
      .filter((u) => !s || u.username.toLowerCase().includes(s) || (u.display || '').toLowerCase().includes(s) || String(u.id) === s)
      .slice(0, 200).map((u) => ({ ...u, online: online(u.id) }));
  },
  'GET /api/user': (_b, url) => userCard(adminUser(url.searchParams.get('id'))),
  'POST /api/user/profile': (b, _url, req) => {
    const u = adminUser(b.id);
    const username = b.username === undefined ? u.username : String(b.username).trim();
    if (!/^[\p{L}\d_.-]{2,32}$/u.test(username)) throw [400, 'Ник: 2–32 символа, буквы/цифры/_.-'];
    const existing = q.userByName.get(username);
    if (existing && existing.id !== u.id) throw [409, 'Этот ник уже занят'];
    if (b.status !== undefined && !STATUSES.includes(b.status)) throw [400, 'Неизвестный статус'];
    saveProfile(u, b);
    qa.setUsername.run(username, u.id);
    if (b.status !== undefined) q.setStatus.run(b.status, u.id);
    announce(u.id);
    pushProfile(u.id);
    auditLog(req, 'profile', u.id, { username, previous_username: u.username,
      fields: ['username', 'display', 'pronouns', 'bio', 'custom', 'bcolor', 'avatar', 'banner', 'status'].filter((k) => b[k] !== undefined) });
    return userCard(adminUser(u.id));
  },
  'GET /api/user/calls': async (_b, url) => {
    const u = adminUser(url.searchParams.get('id'));
    return (await liveCalls(u.id)).map((c) => ({ room: c.room,
      participants: c.participants.map((p) => ({ id: Number(p.identity), name: q.userById.get(Number(p.identity))?.username || p.name,
        microphone: p.tracks.some((t) => t.source === TrackSource.MICROPHONE && !t.muted),
        screen: p.tracks.some((t) => t.source === TrackSource.SCREEN_SHARE && !t.muted) })) }));
  },
  'POST /api/user/voice': (b, _url, req) => voiceJob(async () => {
    const u = adminUser(b.id);
    if (typeof b.muted !== 'boolean') throw [400, 'Укажите muted: true или false'];
    qa.setVoiceMute.run(Number(b.muted), u.id);
    pushProfile(u.id);
    auditLog(req, b.muted ? 'voice_mute' : 'voice_unmute', u.id, { username: u.username });
    let voice_warning = '';
    try { await applyVoiceMute(u.id, b.muted); }
    catch (e) {
      console.error('Голосовая модерация:', e.message);
      voice_warning = 'Настройка сохранена, но LiveKit не подтвердил изменение текущего звонка. Повторите действие, когда связь восстановится.';
    }
    return { ...userCard(adminUser(u.id)), voice_warning };
  }),
  'POST /api/user/screen': async (b, _url, req) => {
    const u = adminUser(b.id);
    if (!online(u.id)) throw [409, 'Пользователь не в сети'];
    if (b.mode === 'support') {
      const result = supportScreens.request(u.id);
      auditLog(req, 'screen_request', u.id, { username: u.username, mode: 'support' });
      return result;
    }
    if ((screenRequests.get(u.id) || 0) > Date.now()) throw [429, 'Запрос уже отправлен. Повторите через 30 секунд'];
    const call = (await liveCalls(u.id)).find((c) => c.room === b.room);
    if (!call) throw [409, 'Пользователь уже вышел из этого звонка'];
    if ((screenRequests.get(u.id) || 0) > Date.now()) throw [429, 'Запрос уже отправлен. Повторите через 30 секунд'];
    const expires = Date.now() + 30000;
    screenRequests.set(u.id, expires);
    setTimeout(() => { if (screenRequests.get(u.id) === expires) screenRequests.delete(u.id); }, 30000).unref();
    push(u.id, { type: 'admin_screen_request', room: call.room, expires });
    auditLog(req, 'screen_request', u.id, { username: u.username, room: call.room });
    return { ok: true };
  },
  'GET /api/user/screen': (_b, url) => {
    const u = adminUser(url.searchParams.get('id'));
    return supportScreens.view(u.id, url.searchParams.get('request'), url.searchParams.get('since'));
  },
  'POST /api/user/screen/stop': (b) => {
    const u = adminUser(b.id);
    // A stale viewer cannot stop a newer request for this user.
    supportScreens.view(u.id, String(b.request || ''), 0);
    supportScreens.stop(u.id);
    return { ok: true };
  },
  // Новый пароль показываем один раз; старые сессии разлогиниваются
  'POST /api/user/reset': (b, _url, req) => {
    const u = adminUser(b.id);
    const password = tempPass();
    qa.setPass.run(hashPass(password), u.id);
    dropSessions(u.id);
    auditLog(req, 'reset_password', u.id, { username: u.username });
    return { password, user: userCard(adminUser(u.id)) };
  },
  // Свой пароль вместо случайного (те же правила, что при регистрации); старые сессии разлогиниваются
  'POST /api/user/password': (b, _url, req) => {
    const u = adminUser(b.id);
    const password = String(b.password ?? '');
    if (password.length < 6) throw [400, 'Пароль минимум 6 символов'];
    if (password.length > 128) throw [400, 'Пароль не длиннее 128 символов'];
    qa.setPass.run(hashPass(password), u.id);
    if (!b.keep) dropSessions(u.id);
    auditLog(req, 'set_password', u.id, { username: u.username, keep_sessions: !!b.keep });
    return userCard(adminUser(u.id));
  },
  'POST /api/user/ban': (b, _url, req) => {
    const u = adminUser(b.id);
    const reason = String(b.reason || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    qa.ban.run(Date.now(), reason || null, u.id);
    dropSessions(u.id);
    auditLog(req, 'ban', u.id, { username: u.username, reason });
    return userCard(adminUser(u.id));
  },
  'POST /api/user/unban': (b, _url, req) => {
    const u = adminUser(b.id);
    qa.unban.run(u.id);
    auditLog(req, 'unban', u.id, { username: u.username });
    return userCard(adminUser(u.id));
  },
  'POST /api/user/logout': (b, _url, req) => {
    const u = adminUser(b.id);
    qa.bumpTok.run(u.id);
    dropSessions(u.id);
    auditLog(req, 'logout', u.id, { username: u.username });
    return userCard(adminUser(u.id));
  },
  // Удаление — только с ником в подтверждении и после бэкапа базы
  'POST /api/user/delete': (b, _url, req) => {
    const u = adminUser(b.id);
    if (b.confirm !== u.username) throw [400, 'Для подтверждения введите ник точно'];
    const file = backup('delete-' + u.id);
    deleteUser(u);
    auditLog(req, 'delete', u.id, { username: u.username, backup: file });
    return { ok: true, backup: file };
  },
  'POST /api/backup': (_b, _url, req) => {
    const file = backup('manual');
    auditLog(req, 'backup', null, { file });
    return { file, backups: backupsList() };
  },
  'GET /api/audit': () => qa.audit.all().map((a) => ({ ...a, details: a.details ? JSON.parse(a.details) : null })),
};

// Новая мелодия звонка: тело — mp3. Клиенты увидят новую версию по времени изменения файла
async function uploadRingtone(req, res, send) {
  const bad = sizeError(req, MAX_RINGTONE, 'Мелодия');
  if (bad) return send(bad[0], { error: bad[1] });
  const data = await readBody(req, Number(req.headers['content-length']));
  if (!data) return res.destroyed || send(400, { error: 'Загрузка прервалась' });
  if (!SOUND_MAGIC.mp3.test(data.subarray(0, 4).toString('latin1'))) return send(415, { error: 'Нужен файл MP3' });
  fs.writeFileSync(RINGTONE + '.part', data);
  fs.renameSync(RINGTONE + '.part', RINGTONE);
  auditLog(req, 'ringtone', null, { size: data.length });
  send(200, ringtoneInfo());
}

// сравнение без утечки длины и содержимого по времени ответа
const sameSecret = (a, b) => crypto.timingSafeEqual(
  crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());

const admin = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  // только localhost по имени: защита от DNS rebinding
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return send(403, { error: 'Forbidden' });
  if (url.pathname === '/' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; media-src blob:",
    });
    return fs.createReadStream(ADMIN_HTML).on('error', () => res.destroy()).pipe(res);
  }
  const image = /^\/avatars\/([0-9a-f]{32}\.(png|jpg|webp|gif))$/.exec(url.pathname)?.[1];
  if (image && req.method === 'GET') return sendImage(res, AVATARS_DIR, image, send);
  if (!sameSecret(bearer(req), ADMIN_TOKEN)) return send(401, { error: 'Неверный токен админки' });
  if (url.pathname === '/api/user/image' && req.method === 'POST') {
    if (!['avatar', 'banner'].includes(url.searchParams.get('kind'))) return send(400, { error: 'Укажите kind: avatar или banner' });
    try { return await uploadImage(req, res, url, send, adminUser(url.searchParams.get('id'))); }
    catch (e) { return send(Array.isArray(e) ? e[0] : 500, { error: Array.isArray(e) ? e[1] : 'Не удалось загрузить картинку' }); }
  }
  if (url.pathname === '/api/ringtone' && req.method === 'POST') return uploadRingtone(req, res, send);
  if (url.pathname === '/api/ringtone' && req.method === 'GET') {
    let st;
    try { st = fs.statSync(RINGTONE); } catch { return send(404, { error: 'Мелодия не задана' }); }
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': st.size, 'Cache-Control': 'no-store' });
    return fs.createReadStream(RINGTONE).pipe(res);
  }
  const handler = adminRoutes[`${req.method} ${url.pathname}`];
  if (!handler) return send(404, { error: 'Not found' });
  try {
    let body = {};
    if (req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 1e5) throw [413, 'Слишком большой запрос'];
      }
      body = raw ? JSON.parse(raw) : {};
    }
    send(200, await handler(body, url, req));
  } catch (e) {
    if (Array.isArray(e)) return send(e[0], { error: e[1] });
    console.error(e);
    send(500, { error: 'Ошибка сервера: ' + (e?.message || e) });
  }
});
// занятый порт не должен ронять основной API
admin.on('error', (e) => console.error('Админка не запустилась:', e.message));

server.listen(PORT, process.env.HOST || '0.0.0.0', () => console.log(`Startrack API on :${PORT}, LiveKit ${LK_URL}`));
if (ADMIN_TOKEN.length >= 16) admin.listen(ADMIN_PORT, '127.0.0.1', () => console.log(`Админка на 127.0.0.1:${ADMIN_PORT}`));
else console.log('ADMIN_TOKEN не задан или короче 16 символов — админка выключена');

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close(); } catch {}
    process.exit(0);
  });
}
