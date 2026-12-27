import '@fontsource-variable/inter';
import { ICON, ic } from './icons';
import { avColor, ST_NAME } from './avatars';
import './style.css';
import { Outbox, mergePage, type Pending } from './delivery';
import { bindMobileBack } from './mobile-navigation';
import { upload } from './uploads';
import { HistoryView } from './history-view';
import { NetError, Realtime, requestJson, serverAddress, type HttpMethod } from './network';
import './vice-city.css';
import defaultRingtone from './assets/ringtone.mp3';
import novaWave from './assets/nova_wave.png';
import novaHelper from './assets/nova_helper.png';
import novaCall from './assets/nova_call.png';
import novaSleep from './assets/nova_sleep.png';
import type {
  Room, Track as LiveTrack, LocalTrackPublication, Participant, RemoteParticipant, RemoteTrack, RemoteTrackPublication, TrackPublication,
} from 'livekit-client';
import { bindDevices } from './devices';
import { publishCapture, stopPendingCapture } from './capture';
import { closePicker, emojify, isJumbo, loadEmoji, noteUsed, openPicker as openEmojiPicker, replaceCodes, suggest } from './emoji';
import { decodeGif, encodeGif } from './gif';
import { BUILTIN, SB_MAX_SEC, cutWav, decodeFile, playSound, preload, preview, sbVol, setSbVol, stopSounds, type SbSound } from './soundboard';
import { SFX_GROUPS, setSfxOn, setSfxOutput, setSfxVol, sfx, sfxLoop, sfxOn, sfxVol, type SfxGroup } from './sounds';
import { aiAvatar, clearVerity, closeVerity, deleteVerityChat, initVerity, openVerity, openVerityChat, renameVerityChat, pcInfo, renderVerity, resetVerity, setPcMode, stopPranks, toggleVeritySide, verityEvent, verityFace, verityOpen, verityRow } from './verity';
import { createSession, parseSpotify, parseYt, type Item, type WState } from './watch';
import { CURRENT_TOS_VER, openTosModal } from './tos';
import { appCard, appCommand, fillAppCards, initApps, openApp, openApps, resetApps } from './apps';
import { audioPlayer, bindAudio, initMedia } from './media';
import { createSupportScreen } from './support-screen';
import { initChatTools, resetChatTools, stopComposerTools, replyId, clearReply, replyMarkup, messageTools, receiptMarkup, bindComposerTools, bindMessageTools, observeMessages, loadReads, readEvent, historyVisible } from './chat-tools';
import { applyAudioGain, disconnectAudioGain, setAudioGainSink } from './voice-gain';
import { renderMarkdown, bindMarkdownInteractions } from './markdown';
import { initQuickSwitcher, type QuickSwitcherApi, type QuickSwitcherItem } from './quick-switcher';
import { initChatUx, type ChatUxApi } from './chat-ux';
import { initReactions, type ReactionsApi, type Reaction } from './reactions';
import { initMsgEditPin, type MsgEditPinApi, type ForwardTarget } from './msg-edit-pin';
import { initSearch, type SearchApi } from './search';
import { initServers, type ServersController, type Server, type ServerChannel, type PermKey } from './servers';
import { initThreadsPolls, type ThreadsPollsApi, type Poll } from './threads-polls';
import { initCallExtras, type CallExtrasApi } from './call-extras';
import './interface.css';
import './chat-layout.css';
import './settings-layout.css';
import './activities-layout.css';
import './calls-layout.css';
import './dialogs-layout.css';

// offline — так другие видят «невидимку»
type Status = 'online' | 'idle' | 'dnd' | 'invisible' | 'offline';
// профиль как в Discord: display — отображаемое имя, custom — свой статус, avatar/banner — файлы на сервере
type User = {
  id: number; username: string; online?: boolean; status?: Status;
  display?: string; bio?: string; pronouns?: string; custom?: string; avatar?: string; banner?: string; bcolor?: string; created?: number;
  music?: string; music_title?: string; tos_ver?: number;
  role?: 'owner' | 'admin' | 'member';
  tag?: string;
  tag_color?: string;
  muted_until?: number;
  is_muted?: boolean;
  joined?: number;
  game?: Game | null;
  voiceMuted?: boolean;
};
// «Играет в …»: app — id игры в базе Discord, steam — appid, start — когда запущена, icon — ключ иконки на сервере
type Game = { name: string; app: string; steam: string; start: number; icon: string };
// профиль из /api/users/profile: что у нас с этим человеком общего
type Profile = User & { mutualFriends: number[]; mutualGroups: number[] };
// вложение: w/h — размер картинки/видео (для превью без «прыжков» ленты)
// gif — sha256 гифки (по нему видно, что она в избранном)
type Att = { id: string; name: string; size: number; type: string; w: number | null; h: number | null; gif?: string | null; media?: string | null; duration?:number|null };
// избранная гифка: файл на сервере /api/gifs/<hash>.gif
type FavGif = { hash: string; w: number | null; h: number | null };
// grp — сообщение группы; kind — системное («X добавил(а) Y»); sname — ник автора (в группе)
type Msg = {
  id: number; sender: number; recipient: number; text: string; created: number; file?: Att | null;
  album?: string | null;
  clientId?: string;
  forwardedFrom?: number;
  pinned_at?: number | null;
  pinned_by?: number | null;
  pinned_by_name?: string;
  grp?: number;
  channel?: string | null;
  kind?: 'create' | 'add' | 'leave' | 'kick' | 'ban' | 'unban' | 'rename' | 'call' | 'role' | 'tag' | 'mute' | 'unmute' | 'transfer' | 'settings' | 'pin' | null;
  sname?: string;
  reply?: { id: number; sender?: number; name?: string; text: string; deleted?: boolean } | null;
  edited?: number | null;
  pinned?: boolean;
  reactions?: Reaction[];
  threadCount?: number;
  threadId?: string;
  poll?: Poll | null;
};
export type GroupPerms = {
  send_messages: boolean;
  send_media: boolean;
  add_members: boolean;
  change_info: boolean;
  pin_messages?: boolean;
};
// групповой чат: call — кто сейчас в звонке группы
type Group = {
  id: number;
  name: string;
  owner: number;
  icon?: string;
  description?: string;
  perms?: GroupPerms;
  members: User[];
  call: number[];
};
// файл, который сейчас загружается на сервер; conv — беседа ('u5' — друг, 'g3' — группа)
type Tab = 'online' | 'all' | 'pending' | 'add';
declare const __APP_VERSION__: string; // версия из package.json (vite.config.ts)

const localPreview = (window as any).__STARTRACK_LOCAL_PREVIEW__ === true;
const tauri = (window as any).__TAURI_INTERNALS__; // приложение для ПК и Android (в браузере — нет)
const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} },
};

const verityOn = () => store.get('verity') !== '0';
const verityPersonality = () => store.get('verity_pers') === '1';
const mascotOn = () => store.get('mascot') === '1';

// Темы оформления (в стиле Discord Nitro Color Themes)
interface ThemeDef {
  id: string;
  name: string;
  desc?: string;
  gradient?: string;
  baseBg?: string;
  chatBg?: string;
  accent?: string;
  mode?: 'dark' | 'light';
  light?: boolean;
}

const DEFAULT_THEME = 'orbit';

const THEMES: ThemeDef[] = [
  { id: DEFAULT_THEME, name: 'Орбита', desc: 'Графитовый фон и мягкие сиреневые акценты' },
  { id: 'vice-city', name: 'Вайс-Сити', desc: 'Закат, пальмы и неоновые огни набережной' },
  // 1-й ряд (Своя тема + Светлые пастели)
  { id: 'custom', name: 'Своя тема', desc: 'Создайте свой собственный градиент и настройте цвета', accent: '#5865f2', mode: 'dark' },
  { id: 'mint_apple', name: 'Мятное яблоко', desc: 'Свежий салатово-мятный градиент', gradient: 'linear-gradient(135deg, #a8e6cf 0%, #b2d8d8 50%, #88d8b0 100%)', accent: '#10b981', mode: 'light' },
  { id: 'citrus', name: 'Цитрусовый шербет', desc: 'Тёплый персиково-жёлтый градиент', gradient: 'linear-gradient(135deg, #ffeaa7 0%, #fab1a0 100%)', accent: '#e17055', mode: 'light' },

  // 2-й ряд (Светлые пастели)
  { id: 'retro_rain', name: 'Ретро-дождь', desc: 'Лавандово-голубой пастельный градиент', gradient: 'linear-gradient(135deg, #c7d2fe 0%, #93c5fd 50%, #818cf8 100%)', accent: '#6366f1', mode: 'light' },
  { id: 'vanilla', name: 'Ваниль', desc: 'Нежный кремово-лаймовый градиент', gradient: 'linear-gradient(135deg, #fef9c3 0%, #dcfce7 50%, #bbf7d0 100%)', accent: '#84cc16', mode: 'light' },
  { id: 'dusk', name: 'Рассвет', desc: 'Мягкий розовато-песочный градиент', gradient: 'linear-gradient(135deg, #fbcfe8 0%, #fed7aa 50%, #e9d5ff 100%)', accent: '#ec4899', mode: 'light' },

  // 3-й ряд (Светлые пастели)
  { id: 'cotton_candy', name: 'Сладкая вата', desc: 'Воздушный пастельно-розовый градиент', gradient: 'linear-gradient(135deg, #fed7e2 0%, #e9d5ff 50%, #c7d2fe 100%)', accent: '#d946ef', mode: 'light' },
  { id: 'chroma_glow_light', name: 'Хромовое сияние', desc: 'Кристальный небесно-мятный градиент', gradient: 'linear-gradient(135deg, #e0f2fe 0%, #ccfbf1 50%, #dcfce7 100%)', accent: '#06b6d4', mode: 'light' },
  { id: 'dune', name: 'Песчаная дюна', desc: 'Тёплый песочный пастельный градиент', gradient: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 50%, #e5e7eb 100%)', accent: '#d97706', mode: 'light' },

  // 4-й ряд (Тёмные насыщенные)
  { id: 'sunset', name: 'Закат', desc: 'Переход от чернильно-фиолетового к медно-янтарному', gradient: 'linear-gradient(135deg, #2e1e3b 0%, #432439 40%, #7a3a2a 100%)', accent: '#f97316', mode: 'dark' },
  { id: 'retro_storm', name: 'Интенсивное сияние', desc: 'Яркий неоновый синтвейв-градиент', gradient: 'linear-gradient(135deg, #1b264f 0%, #5b1875 50%, #005691 100%)', accent: '#a855f7', mode: 'dark' },
  { id: 'forest', name: 'Лес', desc: 'Хвойный изумруд с золотисто-мшистым отблеском', gradient: 'linear-gradient(135deg, #13241b 0%, #203a27 50%, #534b26 100%)', accent: '#22c55e', mode: 'dark' },

  // 5-й ряд
  { id: 'crimson_moon', name: 'Багровая Луна', desc: 'Угольно-чёрный фон с рубиновым свечением', gradient: 'linear-gradient(135deg, #0d0608 0%, #2b080e 60%, #6e0d18 100%)', accent: '#ef4444', mode: 'dark' },
  { id: 'midnight_blurple', name: 'Полуночный синелетовый', desc: 'Фирменный сапфирово-фиолетовый индиго Discord', gradient: 'linear-gradient(135deg, #10132b 0%, #1e1d4d 50%, #2b1f4a 100%)', accent: '#5865f2', mode: 'dark' },
  { id: 'mocha', name: 'Кофе / Мокко', desc: 'Глубокий шоколадно-кофейный градиент', gradient: 'linear-gradient(135deg, #1f1412 0%, #36201b 50%, #4e2f27 100%)', accent: '#a16207', mode: 'dark' },

  // 6-й ряд
  { id: 'ashen', name: 'Пепел', desc: 'Грифельно-серый стальной градиент', gradient: 'linear-gradient(135deg, #23272e 0%, #313744 50%, #485264 100%)', accent: '#94a3b8', mode: 'dark' },
  { id: 'moss', name: 'Тайга', desc: 'Приглушённый хвойный тёмно-зелёный градиент', gradient: 'linear-gradient(135deg, #1a2723 0%, #293d37 50%, #3a544c 100%)', accent: '#10b981', mode: 'dark' },
  { id: 'deep_space', name: 'Глубокий космос', desc: 'Океанический сине-серый градиент', gradient: 'linear-gradient(135deg, #161c28 0%, #242c3d 50%, #2e4158 100%)', accent: '#38bdf8', mode: 'dark' },

  // 7-й ряд
  { id: 'neon_nights', name: 'Неоновые ночи', desc: 'Бирюзово-фиолетовый киберпанк градиент', gradient: 'linear-gradient(135deg, #10303b 0%, #332049 50%, #5c1e54 100%)', accent: '#06b6d4', mode: 'dark' },
  { id: 'strawberry_lemonade', name: 'Земляничный лимонад', desc: 'Малиново-янтарный закатный градиент', gradient: 'linear-gradient(135deg, #441323 0%, #691d2c 50%, #9e4b17 100%)', accent: '#f43f5e', mode: 'dark' },
  { id: 'aurora', name: 'Аврора', desc: 'Глубокий тёмно-синий с изумрудным лучом', gradient: 'linear-gradient(135deg, #0a1f33 0%, #0d383b 50%, #1a2a4f 100%)', accent: '#2dd4bf', mode: 'dark' },

  // 8-й ряд
  { id: 'dark_olive', name: 'Тёмная олива', desc: 'Землистый оливковый градиент', gradient: 'linear-gradient(135deg, #1c1a14 0%, #2e2b20 50%, #423d2b 100%)', accent: '#eab308', mode: 'dark' },
  { id: 'deep_blue', name: 'Глубокий синий', desc: 'Глубокий сапфировый градиент', gradient: 'linear-gradient(135deg, #0c1527 0%, #112042 50%, #182e66 100%)', accent: '#3b82f6', mode: 'dark' },
  { id: 'dark', name: 'Классическая тёмная', desc: 'Классическая тёмная тема Discord / Startrack', baseBg: '#2c2d32', chatBg: '#323339', accent: '#5865f2', mode: 'dark' },
  { id: 'oled', name: 'OLED / Чернота', desc: 'Чистый чёрный цвет для максимального контраста и энергосбережения', baseBg: '#000000', chatBg: '#08080a', accent: '#5865f2', mode: 'dark' },
  { id: 'verity', name: 'Verity', desc: 'Тот самый жёлтый смайлик на сочной траве', baseBg: '#14230f', chatBg: '#1a2e13', accent: '#f5c800', mode: 'dark' },
];

const curTheme = () => {
  const saved = store.get('theme');
  return THEMES.find((theme) => theme.id === saved)?.id ?? DEFAULT_THEME;
};

// persist: false — временно (пакость Верити), выбранная пользователем тема остаётся в настройках
function applyTheme(id: string, persist = true) {
  const t = THEMES.find((x) => x.id === id) ?? THEMES[0];
  const root = document.documentElement;
  if (persist) store.set('theme', t.id);

  if (t.id === 'custom') {
    let cust = { c1: '#4a00e0', c2: '#8e2de2', mode: 'dark' };
    try {
      const saved = store.get('customTheme');
      if (saved) cust = { ...cust, ...JSON.parse(saved) };
    } catch {}
    root.style.setProperty('--theme-bg', `linear-gradient(135deg, ${cust.c1} 0%, ${cust.c2} 100%)`);
    root.dataset.theme = 'gradient';
    root.dataset.themeMode = cust.mode || 'dark';
    root.style.setProperty('--accent', cust.c2 || '#5865f2');
    root.style.setProperty('--accent-hi', cust.c1 || '#4752c4');
    return;
  }

  if (t.gradient) {
    root.style.setProperty('--theme-bg', t.gradient);
    root.dataset.theme = 'gradient';
    root.dataset.themeMode = t.mode || (t.light ? 'light' : 'dark');
  } else {
    root.style.removeProperty('--theme-bg');
    delete root.dataset.themeMode;
    if (t.id === 'dark') delete root.dataset.theme;
    else root.dataset.theme = t.id;
  }

  if (t.accent && t.id !== 'dark') {
    root.style.setProperty('--accent', t.accent);
    root.style.setProperty('--accent-hi', t.accent);
  } else {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--accent-hi');
  }
}

applyTheme(curTheme());
function setMotion() {
  document.documentElement.toggleAttribute('data-reduced-motion', store.get('lessMotion') === '1');
}
setMotion();

// Телефон (APK для Android): узкая раскладка, без демонстрации экрана и автообновления установщиком
const ANDROID = /Android/i.test(navigator.userAgent);
if (ANDROID) document.documentElement.classList.add('android');
// Версия для Linux (Chromium из CEF) не умеет H.264 — ни показать, ни отправить
const H264 = typeof RTCRtpReceiver !== 'undefined' && (RTCRtpReceiver.getCapabilities?.('video')?.codecs.some((c) => /h264/i.test(c.mimeType)) ?? true);
const OS_NAME = /Windows/.test(navigator.userAgent) ? 'Windows' : 'системы';

const S = {
  server: (store.get('token') && store.get('tokenServer')) ||
    (!tauri && /^https?:$/.test(location.protocol) && !import.meta.env.DEV ? location.origin : store.get('server') || 'https://185-218-0-111.sslip.io'),
  token: store.get('token') || '',
  me: null as User | null,
  friends: { friends: [] as User[], incoming: [] as User[], outgoing: [] as User[] },
  groups: [] as Group[],
  peer: null as User | null, // открытая личная беседа
  gid: 0, // открытая группа
  channelId: '' as string, // открытый текстовый канал сервера
  msgs: new Map<string, Msg[]>(), // ключ беседы ('u5' / 'g3' / 'c<id>') -> сообщения
  hasMore: new Map<string, boolean>(), // есть ли более старые сообщения на сервере
  loadingMore: new Set<string>(),
  pins: new Map<string, Msg[]>(), // закреплённые сообщения по ключу беседы
  drafts: new Map<string, string>(), // черновики в поле ввода
  unread: new Map<string, number>(), // ключ беседы -> сколько непрочитанных
  activity: new Map<string, number>(),
  readThrough: new Map<string, number>(),
  previews: new Map<string, { sender: number; text: string }>(),
  session: 0,
  tab: 'all' as Tab, // вкладка на странице «Друзья»
  filter: '', // поиск по списку бесед
  showProfile: store.get('profile') !== '0' && matchMedia('(min-width: 1101px)').matches,
  profiles: new Map<number, Profile>(), // загруженные профили (общие друзья и группы)
  gifs: [] as FavGif[], // избранные гифки
};

// ---------- иконки и аватарки ----------
// аватарка/баннер на сервере или ещё не сохранённая картинка из редактора профиля (blob:)
const imgUrl = (name: string) => name.startsWith('blob:') ? name : `${S.server}/api/avatars/${name}`;
// как в Discord: везде отображаемое имя, ник — в профиле
const uname = (u: User) => u.display || u.username;
// Свой статус — выбранный (пока нет связи с сервером — «не в сети»), чужой — какой прислал сервер
function stOf(u: User): Status {
  if (u.id === S.me?.id) return socket.connected ? S.me.status || 'online' : 'offline';
  return u.status || (u.online ? 'online' : 'offline');
}
// status — показать значок статуса в углу
function avatar(u: User, size: number, status = false) {
  const inner = u.avatar ? `<img src="${esc(imgUrl(u.avatar))}" alt="" draggable="false">` : esc(([...uname(u)][0] || '?').toUpperCase());
  return `<span class="av" style="--s:${size}px;--c:${avColor(u.id)}">${inner}${status ? `<i class="st ${stOf(u)}"></i>` : ''}</span>`;
}
const bannerStyle = (u: User) =>
  u.banner ? `background:${u.bcolor || avColor(u.id)} url('${esc(imgUrl(u.banner))}') center/cover` : `background:${u.bcolor || avColor(u.id)}`;
const friend = (id: number) => S.friends.friends.find((f) => f.id === id);
const group = (id: number) => S.groups.find((g) => g.id === id);
// Кого знаем по id: себя, друзей, участников групп, заявки в друзья, участников серверов
function userById(id: number): User | undefined {
  if (id === S.me?.id) return S.me;
  return friend(id) ?? S.groups.flatMap((g) => g.members).find((u) => u.id === id)
    ?? [...S.friends.incoming, ...S.friends.outgoing].find((u) => u.id === id)
    ?? (srv?.getServers().flatMap((s) => s.members || []).find((m) => (m.id ?? m.userId) === id) as User | undefined);
}
// без названия группа зовётся по именам участников, как в Discord
const gname = (g: Group) =>
  g.name || g.members.filter((u) => u.id !== S.me?.id).map(uname).join(', ') || 'Пустая группа';
const gavatar = (g: Group, size: number) =>
  g.icon
    ? `<span class="av grp" style="--s:${size}px"><img src="${esc(imgUrl(g.icon))}" alt="" draggable="false"></span>`
    : `<span class="av grp" style="--s:${size}px;--c:${avColor(g.id + 3)}">${ic('friends', Math.round(size * 0.6))}</span>`;

function myGroupRole(g: Group): 'owner' | 'admin' | 'member' {
  if (g.owner === S.me?.id) return 'owner';
  const m = g.members.find((u) => u.id === S.me?.id);
  return m?.role === 'admin' ? 'admin' : 'member';
}
function isGroupAdmin(g: Group, uid = S.me?.id): boolean {
  if (!uid) return false;
  if (g.owner === uid) return true;
  const m = g.members.find((u) => u.id === uid);
  return m?.role === 'admin';
}
function isGroupMuted(g: Group, target: User | number = S.me?.id || 0): boolean {
  const uid = typeof target === 'number' ? target : target.id;
  if (!uid) return false;
  const m = g.members?.find((u) => u.id === uid);
  return !!(m && Number(m.muted_until) > Date.now());
}
function canChannel(perm: PermKey) {
  const id = srv?.getActiveServerId();
  return !!(id && srv?.can(id, perm));
}
function canWriteGroup(g: Group) {
  return !isGroupMuted(g) && (g.perms?.send_messages !== false || isGroupAdmin(g));
}
function groupMuteRemaining(target: Group | number | undefined, uid = S.me?.id): string {
  let until = 0;
  if (typeof target === 'number') {
    until = target;
  } else if (target && typeof target === 'object') {
    const m = target.members?.find((u) => u.id === uid);
    until = Number(m?.muted_until) || 0;
  }
  if (!until || until <= Date.now()) return '';
  const sec = Math.ceil((until - Date.now()) / 1000);
  if (sec < 60) return `${sec} сек.`;
  if (sec < 3600) return `${Math.ceil(sec / 60)} мин.`;
  if (sec < 86400) return `${Math.ceil(sec / 3600)} ч.`;
  return `${Math.ceil(sec / 86400)} дн.`;
}

// Модули новых фич (инициализируются в start(), очищаются в logout())
let srv: ServersController | null = null;
let reactions: ReactionsApi | null = null;
let msgEditPin: MsgEditPinApi | null = null;
let search: SearchApi | null = null;
let tp: ThreadsPollsApi | null = null;
let chatUx: ChatUxApi | null = null;
let quickSwitcher: QuickSwitcherApi | null = null;
let callExtras: CallExtrasApi | null = null;
let detachJump: (() => void) | null = null;
let detachAc: (() => void) | null = null;
let detachRx: (() => void) | null = null;
const bookmarkedIds = new Set<string>();
let bookmarksVersion = 0;
function updateBookmark(id: string | number, saved: boolean) {
  bookmarksVersion++;
  if (saved) bookmarkedIds.add(String(id));
  else bookmarkedIds.delete(String(id));
}
async function loadBookmarkIds() {
  const session = S.session, version = ++bookmarksVersion;
  try {
    const result = await api('/api/bookmarks?ids=1');
    if (session !== S.session || bookmarksVersion !== version) return;
    const ids = result.ids ?? result.bookmarks?.map((b: { messageId: number }) => b.messageId);
    if (!Array.isArray(ids)) return;
    bookmarkedIds.clear();
    for (const id of ids) bookmarkedIds.add(String(id));
  } catch { /* The inbox can retry when opened. */ }
}

// Открытая беседа: ключ для S.msgs/S.unread, адресат для запросов и имя для подсказок
function conv() {
  if (S.channelId) {
    const ch = srv?.getActiveChannel();
    return {
      key: 'c' + S.channelId,
      to: { channel: S.channelId } as Record<string, number | string>,
      name: '#' + (ch?.name || 'канал'),
    };
  }
  if (S.peer) return { key: 'u' + S.peer.id, to: { peer: S.peer.id } as Record<string, number | string>, name: '@' + uname(S.peer) };
  const g = S.gid ? group(S.gid) : undefined;
  if (g) return { key: 'g' + g.id, to: { group: g.id } as Record<string, number | string>, name: gname(g) };
  return null;
}
const convKey = () => conv()?.key ?? '';
const msgKey = (m: Msg) => m.channel ? 'c' + m.channel : m.grp ? 'g' + m.grp : 'u' + (m.sender === S.me!.id ? m.recipient : m.sender);

// onClick — уведомление можно нажать (например, «показать скачанный файл в папке»)
let toastTimer = 0;
function toast(text: string, onClick?: () => void) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  t.classList.toggle('click', !!onClick);
  t.onclick = onClick ? () => { t.classList.remove('show'); onClick(); } : null;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), onClick ? 7000 : 3500);
}

async function request(path: string, method: HttpMethod, body?: unknown, timeoutMs?: number, retries?: number) {
  const { token, server, session } = S;
  const current = () => session === S.session && server === S.server && token === S.token;
  try {
    return await requestJson(server + path, token, method, body, timeoutMs, retries, current);
  } catch (err) {
    if ((err as { status?: number }).status === 401 && current() && S.me) logout();
    throw err;
  }
}

function api(path: string, body?: unknown, timeoutMs?: number, retries?: number): Promise<any> {
  return request(path, body === undefined ? 'GET' : 'POST', body, timeoutMs, retries);
}

function apiDelete(path: string, timeoutMs?: number) {
  return request(path, 'DELETE', undefined, timeoutMs);
}

const NET_HINT = 'Проверьте интернет. Если включён VPN, прокси или антивирус с веб-защитой — попробуйте отключить его или добавить Startrack в исключения.';

// ---------- auth ----------
let authMode: 'login' | 'register' = 'login';

function renderAuth(error = '') {
  const reg = authMode === 'register';
  const passwordField = (name: string, label: string, placeholder: string) => `
      <label for="auth-${name}">${label}
        <span class="password-field"><input id="auth-${name}" name="${name}" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" placeholder="${placeholder}" required>
        <button type="button" data-reveal="auth-${name}" aria-label="Показать пароль" aria-pressed="false">${ic('eye', 19)}</button></span></label>`;
  $('#root').innerHTML = `
    <div class="auth-bg">
    <form class="auth" novalidate>
      <div class="auth-logo">${ic('logo', 28)}Startrack</div>
      <h1>${reg ? 'Создать аккаунт' : 'С возвращением'}</h1>
      <p class="hint">${reg ? 'Выберите ник, по которому вас найдут друзья.' : 'Войдите, чтобы продолжить общение.'}</p>
      <label>Ник<input name="username" autocomplete="username" autocapitalize="none" maxlength="32" spellcheck="false" required placeholder="${reg ? 'От 2 до 32 символов' : 'Ваш ник в Startrack'}"></label>
      ${passwordField('password', 'Пароль', reg ? 'Не менее 6 символов' : 'Введите пароль')}
      ${reg ? passwordField('password2', 'Повторите пароль', 'Ещё раз') : ''}
      ${reg ? `
        <label class="tos-check-row">
          <input type="checkbox" name="tos_agreed" id="authTosAgreed">
          <span>Согласен с <a href="#" class="tos-link" id="authTosLink">пользовательским соглашением</a></span>
        </label>
      ` : ''}
      <button class="submit" type="submit">${reg ? 'Зарегистрироваться' : 'Войти'} ${ic('arrowIn', 18)}</button>
      <div class="status" role="status"></div>
      <div class="err" role="alert">${esc(error)}</div>
      <p class="alt">${reg
        ? 'Уже есть аккаунт? <button type="button" data-mode="login">Войти</button>'
        : 'Нет аккаунта? <button type="button" data-mode="register">Зарегистрироваться</button>'}</p>
      <details><summary>Подключение <span class="srv"><span class="dot"></span><span class="srvtxt">проверяю…</span></span></summary>
        <label>Адрес сервера<input name="server" value="${esc(S.server)}" spellcheck="false" ${localPreview ? 'readonly' : ''}></label>
        <button type="button" class="btn sec sm" id="chk">Проверить связь</button>
      </details>
    </form>
    </div>`;
  const f = $<HTMLFormElement>('.auth');
  const status = (text: string) => ($('.status', f).innerHTML = text ? `<span class="spin"></span>${esc(text)}` : '');
  const fail = (text: string) => { status(''); $('.err', f).textContent = text; };
  const selectServer = () => {
    try {
      S.server = serverAddress(String(new FormData(f).get('server')));
      store.set('server', S.server);
      return true;
    } catch {
      $('.auth details').setAttribute('open', '');
      fail('Укажите адрес сервера, например https://chat.example.com');
      return false;
    }
  };

  f.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => (b.onclick = () => {
    if ($<HTMLButtonElement>('.submit', f).disabled) return;
    const name = $<HTMLInputElement>('[name=username]', f).value;
    authMode = b.dataset.mode as typeof authMode;
    renderAuth();
    $<HTMLInputElement>('.auth [name=username]').value = name;
  }));
  f.querySelectorAll<HTMLButtonElement>('[data-reveal]').forEach((b) => (b.onclick = () => {
    const input = $<HTMLInputElement>('#' + b.dataset.reveal, f);
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(reveal));
    b.setAttribute('aria-label', reveal ? 'Скрыть пароль' : 'Показать пароль');
    b.innerHTML = ic(reveal ? 'eyeOff' : 'eye', 19);
  }));
  $('#chk', f).onclick = () => { if (!$<HTMLButtonElement>('.submit', f).disabled && selectServer()) void checkServer(); };
  $('#authTosLink', f)?.addEventListener('click', (e) => {
    e.preventDefault();
    openTosModal({ mandatory: false });
  });
  checkServer();
  if (!narrow.matches && !matchMedia('(pointer: coarse)').matches) $<HTMLInputElement>('input[name=username]', f).focus({ preventScroll: true });

  f.onsubmit = async (e) => {
    e.preventDefault();
    $('.err', f).textContent = '';
    const fd = new FormData(f);
    const username = String(fd.get('username')).trim();
    const password = String(fd.get('password'));
    if (!username || !password) return fail('Введите ник и пароль.');
    if (reg) {
      if (!/^[\p{L}\d_.-]{2,32}$/u.test(username)) return fail('Ник: от 2 до 32 символов — буквы, цифры, «_», «.», «-». Без пробелов.');
      if (password.length < 6) return fail('Пароль должен быть не короче 6 символов.');
      if (password !== fd.get('password2')) return fail('Пароли не совпадают.');
      if (!fd.get('tos_agreed')) return fail('Для создания аккаунта необходимо согласиться с Пользовательским соглашением.');
    }
    const btn = $<HTMLButtonElement>('.submit', f);
    if (btn.disabled || !selectServer()) return;
    btn.disabled = true;
    $<HTMLInputElement>('[name=server]', f).disabled = true;
    status(reg ? 'Создаю аккаунт…' : 'Вхожу…');
    try {
      const r = await api('/api/' + authMode, {
        username,
        password,
        ...(reg ? { tos_agreed: true } : {}),
      });
      if (!f.isConnected) return;
      status('Готово, загружаю…');
      store.set('tokenServer', S.server);
      S.token = r.token;
      store.set('token', r.token);
      start(r.user);
    } catch (err) {
      btn.disabled = false;
      $<HTMLInputElement>('[name=server]', f).disabled = false;
      fail(err instanceof NetError ? `${err.message} Адрес: ${S.server}. ${NET_HINT}` : (err as Error).message);
    }
  };
}

// Индикатор доступности сервера на экране входа
async function checkServer() {
  const box = document.querySelector('.auth .srv');
  if (!box) return;
  box.className = 'srv';
  box.querySelector('.srvtxt')!.textContent = 'проверяю…';
  const t0 = performance.now();
  let ok = false;
  const host = S.server;
  try { ok = (await requestJson(host + '/health', '', 'GET', undefined, 5000, 0)).ok === true; } catch {}
  if (!document.body.contains(box) || host !== S.server) return;
  box.className = 'srv ' + (ok ? 'ok' : 'bad');
  box.querySelector('.srvtxt')!.textContent = ok
    ? `сервер доступен, ${Math.round(performance.now() - t0)} мс`
    : 'сервер недоступен';
  if (!ok) $('.auth').querySelector('details')?.setAttribute('open', '');
}

function logout() {
  stopTyping();
  typingUsers.clear();
  diagnosticScreen.stop();
  hangup(true);
  closeIncoming();
  closeSettings(true);
  closeDlg();
  closePop();
  closePicker();
  closeGifPicker();
  socket.stop();
  S.session++;
  S.token = '';
  S.me = null;
  S.friends = { friends: [], incoming: [], outgoing: [] };
  S.filter = '';
  S.tab = 'all';
  S.profiles.clear();
  S.gifs = [];
  clearAllStaged();
  outbox.clear();
  syncing.clear();
  historyChanges.clear();
  streamResize.disconnect();
  syncErrors.clear();
  S.previews.clear();
  S.peer = null;
  S.gid = 0;
  S.channelId = '';
  S.groups = [];
  S.msgs.clear();
  S.hasMore.clear();
  S.loadingMore.clear();
  S.pins.clear();
  S.drafts.clear();
  S.unread.clear();
  S.activity.clear();
  S.readThrough.clear();
  unreadMarker = null;
  bookmarkedIds.clear();
  detachJump?.(); detachJump = null;
  detachAc?.(); detachAc = null;
  detachRx?.(); detachRx = null;
  srv?.reset(); srv = null;
  msgEditPin?.closeAll(); msgEditPin = null;
  search?.destroy(); search = null;
  tp?.destroy(); tp = null;
  quickSwitcher?.destroy(); quickSwitcher = null;
  chatUx?.closePopovers(); chatUx = null;
  callExtras?.destroy(); callExtras = null;
  reactions = null;
  resetChatTools();
  directCalls.clear();
  resetVerity();
  resetApps();
  store.set('token', '');
  store.set('tokenServer', '');
  renderAuth();
}

// ---------- main ----------
function start(me: User) {
  S.session++;
  S.me = me;
  outbox.restore(S.server + '/' + me.id, S.drafts);
  $('#root').innerHTML = `
    <div class="link-banner" id="link-banner" role="status" hidden>
      <span></span><button data-retry type="button">Повторить</button>
    </div>
    <div class="app">
      <nav class="rail" id="rail" aria-label="Серверы и сообщения"></nav>
      <aside class="side">
        <div id="side-home">
          <div class="side-top">
            <div class="side-find">${ic('search', 17)}<input id="find" type="search" placeholder="Найти беседу" aria-label="Найти беседу" spellcheck="false">
              <button data-act="quick" title="Быстрый переход (Ctrl+K)" aria-label="Быстрый переход"><kbd>Ctrl K</kbd>${ic('chevronDown', 17)}</button>
            </div>
          </div>
          <div class="side-list">
            <button class="nav-item" id="navfr" data-act="home">${ic('friends')}<span>Друзья</span><span class="pill" id="reqn" hidden></span></button>
            <button class="nav-item" data-act="apps">${ic('apps')}<span>Приложения</span></button>
            <div id="assistant-nav"></div>
            <div class="dm-head"><span>Сообщения</span><button class="ibtn" data-act="gnew" title="Создать группу" aria-label="Создать группу">${ic('plus', 19)}</button></div>
            <div id="flist"></div>
          </div>
        </div>
        <div id="side-server" hidden></div>
      </aside>
      <div class="dock"><div id="partybar" hidden></div><div id="voicebar" hidden></div><div class="userbar" id="userbar"></div></div>
      <main class="main">
        <header class="topbar" id="topbar"></header>
        <section id="call" hidden></section>
        <section id="party" hidden><div id="partyban" hidden></div><div id="partybox" hidden></div></section>
        <div class="body"><section id="chat"></section><aside id="profile" hidden></aside></div>
      </main>
    </div>`;
  // все кнопки интерфейса — через data-act
  $('.app').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (b) act(b);
  };
  const find = $<HTMLInputElement>('#find');
  find.oninput = () => { S.filter = find.value.trim().toLowerCase(); renderDmList(); };
  find.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) document.querySelector<HTMLElement>('#flist .dm')?.click();
    if (e.key === 'Escape') { find.value = S.filter = ''; renderDmList(); }
  };
  // перетаскивание файлов в открытую беседу
  const chat = $('#chat');
  const hasFiles = (e: DragEvent) => !!conv() && !!document.getElementById('attach') && !!e.dataTransfer?.types.includes('Files');
  chat.ondragenter = (e) => {
    if (!hasFiles(e)) return;
    chat.dataset.drop = `Отправить файлы ${S.peer ? '' : 'в '}${conv()!.name}`;
    chat.classList.add('drop');
  };
  chat.ondragover = (e) => { if (hasFiles(e)) e.preventDefault(); };
  chat.ondragleave = (e) => { if (!chat.contains(e.relatedTarget as Node)) chat.classList.remove('drop'); };
  chat.ondrop = (e) => {
    e.preventDefault();
    chat.classList.remove('drop');
    const c = conv();
    if (c && e.dataTransfer?.files.length) stageFiles(e.dataTransfer.files);
  };
  initMedia({ esc, ic: (n, s) => ic(n as keyof typeof ICON, s), toast });
  initChatTools({
    api, me: () => S.me!.id, conv, messages: () => S.msgs.get(convKey()) || [],
    name: (id) => { const u = userById(id); return u ? uname(u) : 'Пользователь ' + id; }, esc, icon: (n, s) => ic(n as keyof typeof ICON, s), toast,
    server: () => S.server, token: () => S.token, upload: uploadFile,
    onRead: confirmRead,
    action: act,
    jump: jumpToMsg,
    onSent: receiveSent,
    extraTools: (m) => reactions ? reactions.renderQuickReactBar(String(m.id)) : '',
    extraMenuItems: (m) => {
      const items: { id: string; label: string; danger?: boolean; onClick: () => void }[] = [];
      if (reactions) {
        items.push({
          id: 'react',
          label: 'Добавить реакцию',
          onClick: () => {
            const row = document.querySelector<HTMLElement>(`[data-mid="${m.id}"]`);
            if (row) openEmojiPicker(row, (emoji) => { void reactions?.toggleReaction(String(m.id), emoji); });
          },
        });
      }
      if (msgEditPin && m.sender === S.me?.id && !m.kind && !m.poll && !!m.text) {
        items.push({
          id: 'edit',
          label: 'Редактировать',
          onClick: () => {
            const row = document.querySelector<HTMLElement>(`[data-mid="${m.id}"]`);
            if (row) msgEditPin?.startEdit(String(m.id), m.text || '', row);
          },
        });
      }
      if (m.channel && msgEditPin && !m.kind && canChannel('PIN_MESSAGES')) {
        items.push({
          id: 'pin',
          label: m.pinned ? 'Открепить' : 'Закрепить',
          onClick: () => { void msgEditPin?.togglePin(String(m.id), !m.pinned); },
        });
      }
      if (tp && !m.kind && (S.gid || S.channelId) && (m.threadId || document.getElementById('send'))) {
        items.push({
          id: 'thread',
          label: 'Открыть ветку',
          onClick: async () => {
            // The menu can outlive the cached row while the full page arrives.
            const key = convKey();
            if (!m.threadId) await syncing.get(key)?.done;
            const current = findMsgById(m.id);
            if (!current || convKey() !== key) return;
            void tp?.openThread({ messageId: String(m.id), threadId: current.msg.threadId });
          },
        });
      }
      if (msgEditPin && !m.kind) {
        items.push({
          id: 'forward',
          label: 'Переслать',
          onClick: () => msgEditPin?.openForwardModal(String(m.id)),
        });
        const isSaved = bookmarkedIds.has(String(m.id));
        items.push({
          id: 'bookmark',
          label: isSaved ? 'Убрать из закладок' : 'В закладки',
          onClick: () => {
            void msgEditPin?.toggleBookmark(String(m.id), !isSaved);
          },
        });
      }
      return items;
    },
  });
  let appsFromList = false;
  initApps({
    api, esc, ic: (n, s) => ic(n as keyof typeof ICON, s), toast,
    server: () => S.server, token: () => S.token,
    onEnter: () => {
      appsFromList = narrow.matches && !document.querySelector('.app.m-main');
      stopComposerTools();
      mpane(true);
    },
    onReturn: () => {
      if (appsFromList && narrow.matches) mpane(false);
      if (conv()) observeMessages();
    },
    share: (command) => {
      if (verityOpen() || !conv()) return false;
      const ta = document.querySelector<HTMLTextAreaElement>('#send textarea');
      if (!ta) return false;
      insertText(ta, command); return true;
    },
  });
  initFeatureModules();
  initVerity({
    api, toast, esc, ic, emojify, linkify, stamp, back: BACK, enterSends,
    me: () => ({ name: uname(S.me!), avatar: (size) => avatar(S.me!, size) }),
    setTheme: (id) => applyTheme(id ?? curTheme(), false),
    os: () => ANDROID ? 'Android' : OS_NAME === 'Windows' ? 'Windows' : 'Linux',
    isEnabled: () => verityOn(),
    pc: !ANDROID && tauri && !localPreview ? tauri : null,
    hasPersonality: () => verityPersonality(),
    setPersonality: (on: boolean) => {
      store.set('verity_pers', on ? '1' : '0');
      if (!on) stopPranks();
      toast(on ? 'Личность Верити включена' : 'Личность Верити выключена (спокойный режим)');
      renderVerity();
      renderDmList();
    },
  });
  renderFriends();
  renderChat();
  renderUserbar();
  $('#link-banner [data-retry]').onclick = () => socket.retryNow();
  socket.start();
  loadDirectory();
  void syncServerRingtone();
  if (!me.tos_ver || me.tos_ver < CURRENT_TOS_VER) {
    openTosModal({
      mandatory: true,
      onAccept: async () => {
        try {
          const res = await api('/api/me/accept_tos', { ver: CURRENT_TOS_VER });
          S.me!.tos_ver = res.tos_ver || CURRENT_TOS_VER;
        } catch (err) {
          toast((err as Error).message);
          throw err;
        }
      },
    });
  }
}

// ---------- инициализация 8 новых модулей ----------
const userNameOf = (id: string | number) => {
  const u = userById(Number(id));
  return u ? uname(u) : 'Пользователь ' + id;
};
const userAvatarUrlOf = (id: string | number) => {
  const u = userById(Number(id));
  return u?.avatar ? imgUrl(u.avatar) : null;
};

function currentConvTarget(): { peer?: number; group?: number; channel?: string } | null {
  if (S.channelId) return { channel: S.channelId };
  if (S.gid) return { group: S.gid };
  if (S.peer) return { peer: S.peer.id };
  return null;
}

function findMsgById(msgId: string | number): { key: string; msg: Msg } | null {
  const target = Number(msgId);
  for (const [key, list] of S.msgs) {
    const found = list.find((m) => m.id === target || String(m.id) === String(msgId));
    if (found) return { key, msg: found };
  }
  return null;
}

async function jumpToMessage(msgId: string, targetConvKey?: string) {
  const session = S.session;
  if (targetConvKey && targetConvKey !== convKey()) {
    const id = targetConvKey.slice(1);
    const user = targetConvKey.startsWith('u') && friend(Number(id));
    const g = targetConvKey.startsWith('g') && group(Number(id));
    const server = targetConvKey.startsWith('c') && srv?.getServers().find(s => s.channels.some(ch => ch.id === id));
    if (user) await openChat(user);
    else if (g) await openGroup(g.id);
    else if (server) await srv?.selectServer(server.id, id);
    else return toast('Нет доступа к этой беседе');
    if (session !== S.session || convKey() !== targetConvKey) return;
  }
  return jumpToMsg(Number(msgId));
}

function inboxItem(m: Msg) {
  const key = msgKey(m);
  const g = m.grp ? group(m.grp) : undefined;
  const channel = m.channel && srv?.getServers().flatMap(s => s.channels).find(ch => ch.id === m.channel);
  const sender = userById(m.sender);
  return {
    id: m.id, convKey: key,
    convName: m.channel ? '#' + (channel ? channel.name : 'канал') : m.grp ? (g ? gname(g) : 'Группа') : '@' + userNameOf(key.slice(1)),
    senderName: sender ? uname(sender) : m.sname || userNameOf(m.sender),
    text: msgPreviewText(m), created: m.created,
  };
}

function mentionsMe(text: string) {
  if (!S.me) return false;
  const name = S.me.username.toLowerCase();
  return !!text.toLowerCase().match(/(?<![\p{L}\d_.-])@[\p{L}\d_.-]+/gu)
    ?.some(n => n === '@' + name || [name, 'everyone', 'here'].includes(n.slice(1).replace(/\.+$/, '')));
}

function normalizeChannelMsg(raw: any, channelId: string): Msg {
  return {
    id: Number(raw.id),
    sender: Number(raw.sender),
    recipient: 0,
    channel: String(raw.channel ?? raw.channelId ?? channelId),
    text: String(raw.text ?? ''),
    created: Number(raw.created ?? Date.now()),
    file: raw.file ?? null,
    kind: raw.kind ?? null,
    sname: raw.sname ?? raw.senderName ?? undefined,
    reply: raw.reply ?? null,
    clientId: raw.clientId,
    forwardedFrom: raw.forwardedFrom,
    album: raw.album ?? null,
    edited: raw.edited ?? null,
    pinned: !!raw.pinned,
    reactions: Array.isArray(raw.reactions) ? raw.reactions : undefined,
    threadCount: typeof raw.threadCount === 'number' ? raw.threadCount : undefined,
    threadId: raw.threadId ? String(raw.threadId) : undefined,
    poll: raw.poll ?? null,
  };
}

function initFeatureModules() {
  srv = initServers({
    server: () => S.server,
    request,
    me: () => S.me,
    toast,
    avatarUrl: imgUrl,
    compact: () => narrow.matches,
    onOpenHome: () => {
      S.channelId = '';
      renderSidebar();
      goHome();
    },
    onOpenServer: () => {
      stopTyping();
      closeVerity();
      resetApps();
      S.peer = null;
      S.gid = 0;
      S.channelId = '';
      if (!srv?.getActiveChannel()) {
        stopComposerTools();
        search?.destroy();
        $('#topbar').innerHTML = BACK + '<div class="tb-title">Каналы</div>';
        $('#profile').hidden = true;
        $('#chat').innerHTML = '<div class="home-empty">Выберите текстовый или голосовой канал</div>';
        syncCallBox();
        mpane(false);
      }
      renderSidebar();
      renderRail();
    },
    onSelectChannel: openChannel,
    onJoinVoiceChannel: (server, channel) => {
      void startVoiceChannelCall(server, channel);
    },
    onLeaveVoiceChannel: () => {
      if (C.channelId) hangup(true);
    },
    onOpenUserProfile: (uid, anchor) => {
      if (uid === S.me?.id) openSelfPop(anchor);
      else openUserPop(uid, anchor);
    },
    onChannelMessage: (channelId, raw) => receiveMessage(normalizeChannelMsg(raw, channelId)),
    onStateChange: () => {
      renderRail();
      renderSidebar();
      if (srv?.isInServer()) {
        if (S.channelId && srv.getActiveChannelId() === S.channelId && document.getElementById('msgs')
            && !!document.getElementById('send') !== canChannel('SEND_MESSAGES')) {
          renderChat();
        } else {
          renderTop();
          renderProfile();
        }
      }
    },
    activeVoiceChannelId: () => C.channelId || null,
    speakingUserIds: () => {
      const set = new Set<number>();
      if (C.room) {
        if (C.room.localParticipant.isSpeaking && S.me) set.add(S.me.id);
        for (const p of C.room.remoteParticipants.values()) {
          if (p.isSpeaking) set.add(Number(p.identity));
        }
      }
      return set;
    },
  });

  reactions = initReactions({
    api,
    me: () => S.me!.id,
    getUserName: userNameOf,
    toast,
    openEmojiPicker: (anchor, onPick) => openEmojiPicker(anchor, onPick),
    onReactionsChange: (msgId, rx) => {
      rememberChange(msgId, { reactions: rx });
      const found = findMsgById(msgId);
      if (found) found.msg.reactions = rx;
    },
  });

  msgEditPin = initMsgEditPin({
    api, enterSends,
    onEditEnd: () => renderMessages({ scroll: 'preserve' }),
    canUnpin: () => !S.channelId || canChannel('PIN_MESSAGES'),
    apiDelete,
    server: () => S.server,
    token: () => S.token,
    me: () => S.me!.id,
    getMessages: () => S.msgs.get(convKey()) || [],
    onForwarded: msg => {
      if (S.me?.id === msg.sender) receiveMessage(msg.channel ? normalizeChannelMsg(msg, msg.channel) : msg);
    },
    getForwardTargets: (hasFile): ForwardTarget[] => {
      const out: ForwardTarget[] = [];
      for (const u of S.friends.friends) {
        out.push({ type: 'dm', id: u.id, name: uname(u), subtitle: '@' + u.username, avatarUrl: u.avatar ? imgUrl(u.avatar) : null });
      }
      for (const g of S.groups) {
        if (!canWriteGroup(g) || (hasFile && g.perms?.send_media === false && !isGroupAdmin(g))) continue;
        out.push({ type: 'group', id: g.id, name: gname(g), subtitle: `${g.members.length} уч.` });
      }
      for (const s of srv?.getServers() || []) {
        if (!srv?.can(s.id, 'SEND_MESSAGES')) continue;
        for (const ch of s.channels) {
          if (ch.type === 'text') out.push({ type: 'channel', id: ch.id, name: '#' + ch.name, subtitle: s.name });
        }
      }
      return out;
    },
    getUserName: userNameOf,
    getUserAvatar: userAvatarUrlOf,
    renderText: (text) => renderMarkdown(text, markdownOpts()),
    jumpToMessage: (msgId) => jumpToMessage(msgId),
    toast,
    onEdited: (msgId, text, edited) => {
      rememberChange(msgId, { text, edited });
      for (const [key, pins] of S.pins) {
        const pin = pins.find(p => p.id === Number(msgId));
        if (!pin) continue;
        Object.assign(pin, { text, edited });
        if (key === convKey()) renderPinBar();
      }
      const found = findMsgById(msgId);
      if (found) {
        found.msg.text = text;
        found.msg.edited = edited;
        const rows = S.msgs.get(found.key)!;
        for (const row of rows) if (row.reply?.id === Number(msgId)) row.reply.text = text;
        cacheMsgs(found.key, rows);
        if (S.activity.get(found.key) === Number(msgId)) {
          setPreview(found.key, found.msg);
          renderDmList();
        }
        if (found.key === convKey()) renderMessages();
      }
    },
    onPinChange: (msgId, pinned) => {
      rememberChange(msgId, { pinned });
      const found = findMsgById(msgId);
      if (found) {
        found.msg.pinned = pinned;
        if (found.msg.channel && found.key === convKey()) renderMessages({ scroll: 'preserve' });
      }
    },
    onBookmarkChange: updateBookmark,
  });

  search = initSearch({
    api,
    getTarget: currentConvTarget,
    getUserName: userNameOf,
    getUserAvatar: userAvatarUrlOf,
    resolveUserId: (username) => {
      const lower = username.toLowerCase();
      if (S.me && (S.me.username.toLowerCase() === lower || uname(S.me).toLowerCase() === lower)) return S.me.id;
      const all: User[] = [
        ...S.friends.friends,
        ...S.groups.flatMap((g) => g.members),
        ...((srv?.getServers().flatMap((s) => s.members || []) || []) as User[]),
      ];
      const u = all.find((x) => x.username.toLowerCase() === lower || uname(x).toLowerCase() === lower);
      return u ? u.id : null;
    },
    jumpToMessage: (msgId) => jumpToMessage(msgId),
    toast,
  });

  tp = initThreadsPolls({
    api, enterSends,
    canWrite: () => S.channelId ? canChannel('SEND_MESSAGES') : !!(S.gid && group(S.gid) && canWriteGroup(group(S.gid)!)),
    canArchive: thread => Number(thread.creator) === S.me?.id
      || (!!thread.group && group(Number(thread.group))?.owner === S.me?.id)
      || (!!thread.channel && canChannel('MANAGE_THREADS')),
    me: () => S.me!.id,
    name: userNameOf,
    avatar: (id, size = 32) => avatar(userById(Number(id)) ?? { id: Number(id), username: '?' }, size),
    esc,
    formatText: (text) => renderMarkdown(text, markdownOpts()),
    toast,
    getMessage: (msgId) => {
      const found = findMsgById(msgId);
      if (!found) return null;
      const m = found.msg;
      return { id: m.id, sender: m.sender, text: m.text, created: m.created, sname: m.sname, group: m.grp, channel: m.channel ?? undefined };
    },
    onThreadUpdate: (thread) => {
      rememberChange(thread.messageId, { threadId: thread.id, threadCount: thread.messageCount ?? thread.count ?? 0 });
      const found = findMsgById(thread.messageId);
      if (found) {
        found.msg.threadId = thread.id;
        found.msg.threadCount = thread.messageCount ?? thread.count ?? found.msg.threadCount ?? 1;
        cacheMsgs(found.key, S.msgs.get(found.key)!);
        if (found.key === convKey()) renderMessages();
      }
    },
    // A poll is its own message. Older servers send only poll_created.
    onPollCreated: (poll) => {
      if (!poll.messageId || !poll.creator || !S.me || findMsgById(poll.messageId)) return;
      receiveMessage({
        id: Number(poll.messageId), sender: Number(poll.creator), recipient: Number(poll.peer ?? 0),
        grp: poll.group ? Number(poll.group) : undefined, channel: poll.channel ? String(poll.channel) : null,
        text: poll.question, created: poll.created ?? Date.now(), poll,
      });
    },
    onPollUpdate: (poll) => {
      if (poll.messageId) {
        rememberChange(poll.messageId, { poll });
        const found = findMsgById(poll.messageId);
        if (found) {
          found.msg.poll = poll;
          cacheMsgs(found.key, S.msgs.get(found.key)!);
          return;
        }
      }
      for (const list of S.msgs.values()) {
        for (const m of list) {
          if (m.poll?.id === poll.id) m.poll = poll;
        }
      }
    },
    onRerender: () => renderMessages(),
  });

  chatUx = initChatUx({
    api,
    server: () => S.server,
    token: () => S.token,
    del: apiDelete,
    esc,
    toast,
    getMentions: () => {
      const seen = new Set<number>();
      const list: { id: number | string; username: string; displayName?: string; avatar?: string }[] = [];
      const add = (u: User) => {
        if (seen.has(u.id)) return;
        seen.add(u.id);
        list.push({ id: u.id, username: u.username, displayName: u.display, avatar: u.avatar ? imgUrl(u.avatar) : undefined });
      };
      if (S.channelId && srv?.getActiveServer()?.members) {
        for (const m of srv.getActiveServer()!.members!) add(m as User);
      } else if (S.gid) {
        for (const m of group(S.gid)?.members || []) add(m);
      } else if (S.peer) {
        add(S.peer);
      }
      for (const f of S.friends.friends) add(f);
      return list;
    },
    getChannels: () => {
      const out: { id: string; name: string; serverName?: string; type?: 'text' | 'voice' }[] = [];
      const active = srv?.getActiveServer();
      const serversList = active ? [active] : (srv?.getServers() || []);
      for (const s of serversList) {
        for (const ch of s.channels) {
          out.push({ id: ch.id, name: ch.name, serverName: s.name, type: ch.type });
        }
      }
      return out;
    },
    loadMentions: async () => {
      const session = S.session;
      try {
        const { mentions }: { mentions: Msg[] } = await api('/api/mentions');
        if (S.session !== session) return [];
        return mentions.map(inboxItem);
      } catch (err) {
        if (S.session !== session) return [];
        const local = [...S.msgs.values()].flat().filter(m => m.sender !== S.me?.id && mentionsMe(m.text));
        if (!local.length) throw err;
        return local.sort((a, b) => b.id - a.id).slice(0, 50).map(inboxItem);
      }
    },
    loadBookmarks: async () => {
      const session = S.session;
      const { bookmarks }: { bookmarks: { message: Msg; savedAt: number }[] } = await api('/api/bookmarks');
      if (S.session !== session) return [];
      return bookmarks.map(row => ({ ...inboxItem(row.message), savedAt: row.savedAt }));
    },
    onBookmarkChange: updateBookmark,
    onJumpToMessage: ({ convKey: ck, messageId }) => jumpToMessage(String(messageId), ck),
    onSettingsChange: () => { renderTop(); renderDmList(); },
    onBlockChange: () => { renderProfile(); },
  });

  quickSwitcher = initQuickSwitcher({
    esc,
    getItems: (): QuickSwitcherItem[] => {
      const items: QuickSwitcherItem[] = [];
      for (const u of S.friends.friends) {
        items.push({
          id: 'u' + u.id, type: 'dm', name: uname(u), subtitle: '@' + u.username,
          unread: S.unread.get('u' + u.id) || 0, online: !!u.online,
          onSelect: () => { srv?.selectHome(); void openChat(u); },
        });
      }
      for (const g of S.groups) {
        items.push({
          id: 'g' + g.id, type: 'group', name: gname(g), subtitle: `${g.members.length} уч.`,
          unread: S.unread.get('g' + g.id) || 0,
          onSelect: () => { srv?.selectHome(); void openGroup(g.id); },
        });
      }
      for (const s of srv?.getServers() || []) {
        items.push({
          id: 's' + s.id, type: 'server', name: s.name,
          unread: srv?.getServerUnread(s.id) || 0,
          onSelect: () => { void srv?.selectServer(s.id); },
        });
        for (const ch of s.channels) {
          items.push({
            id: 'c' + ch.id,
            type: ch.type === 'voice' ? 'voice' : 'channel',
            name: ch.name,
            subtitle: s.name,
            unread: ch.type === 'text' ? (srv?.getChannelUnread(ch.id) || 0) : 0,
            onSelect: () => {
              if (ch.type === 'voice') void startVoiceChannelCall(s, ch);
              else void srv?.selectServer(s.id, ch.id);
            },
          });
        }
      }
      return items;
    },
    onOpenSearch: () => search?.focus(),
    onOpenSettings: () => openSettings('account'),
    onCycleConv: (dir) => cycleConversation(dir),
    onToggleMute: () => { void setMute(!(C.selfMute || C.deaf)); },
    onToggleDeafen: () => setDeaf(!C.deaf),
  });

  callExtras = initCallExtras({
    getRoom: () => C.room?.state === 'connected' ? C.room : null,
    isMuted: () => C.selfMute,
    isDeafened: () => C.deaf,
    isServerMuted: () => !!S.me?.voiceMuted,
    onMissingMic: () => {
      if (!C.micId || !C.room) return false;
      C.micId = '';
      store.set('micId', '');
      return true;
    },
    onMicFailure: error => {
      const local = C.room?.localParticipant;
      // Failing to mute must never leave a live track transmitting.
      if (local?.isMicrophoneEnabled) local.getTrackPublication(Track.Source.Microphone)?.track?.stop();
      C.selfMute = true;
      callExtras?.releasePtt(true);
      toast(error.name === 'NotAllowedError' ? 'Разрешите доступ к микрофону в настройках сайта или устройства.'
        : 'Микрофон недоступен. Проверьте устройство в разделе «Голос и видео».');
      syncVoiceChannelState();
      renderCall();
    },
    onPttChange: active => {
      document.getElementById('talk-btn')?.classList.toggle('on', active);
      syncVoiceChannelState();
    },
    onVoiceModeChange: () => { syncVoiceChannelState(); renderCall(); },
    toast,
    onCameraChange: () => {
      syncVoiceChannelState();
      renderCall();
    },
  });
}

function cycleConversation(dir: -1 | 1) {
  // Follow the displayed order, including filtered chats and expanded categories.
  const inServer = srv?.isInServer();
  const selector = inServer ? '[data-ch-open][data-ch-type="text"]' : '#flist > .dm';
  const items = [...document.querySelectorAll<HTMLElement>(selector)].filter(el => !el.closest('.srv-cat.collapsed'));
  if (!items.length) return;
  const index = items.findIndex(el => el.classList.contains(inServer ? 'active' : 'sel'));
  const next = index < 0 ? (dir === 1 ? 0 : items.length - 1) : (index + dir + items.length) % items.length;
  items[next].scrollIntoView({ block: 'nearest' });
  items[next].click();
}

function markdownOpts() {
  return {
    emojify,
    onMentionLookup: (name: string) => {
      if (!S.me) return false;
      const l = name.toLowerCase();
      return l === S.me.username.toLowerCase() || l === uname(S.me).toLowerCase();
    },
    onChannelLookup: (name: string) => {
      const l = name.toLowerCase();
      const s = srv?.getActiveServer();
      const ch = s?.channels.find((c) => c.name.toLowerCase() === l)
        ?? srv?.getServers().flatMap((x) => x.channels).find((c) => c.name.toLowerCase() === l);
      return ch ? ch.id : null;
    },
  };
}

function renderSidebar() {
  const homeEl = document.getElementById('side-home');
  const srvEl = document.getElementById('side-server');
  if (!homeEl || !srvEl) return;
  if (srv?.isInServer()) {
    homeEl.hidden = true;
    srvEl.hidden = false;
    srv.renderSidebar(srvEl);
  } else {
    homeEl.hidden = false;
    srvEl.hidden = true;
  }
}

async function act(b: HTMLElement) {
  const id = Number(b.dataset.id);
  const anchor = openMenu?.menu.contains(b) ? openMenu.trigger : b;
  if (anchor !== b) closeMenu();
  // кнопка во всплывающем профиле: сделали дело — профиль закрываем
  if (b.closest('.pop, .pop-sub') && b.dataset.act !== 'statusmenu') closePop();
  switch (b.dataset.act) {
    case 'me': return openSelfPop(b);
    case 'statusmenu': return openStatusMenu(b);
    case 'user': return id === S.me?.id ? openSelfPop(b) : openUserPop(id, b);
    case 'fullprofile': return openFullProfile(id);
    case 'editprofile': return openSettings('profile');
    case 'setstatus': return setStatus(b.dataset.st as Status);
    case 'customst': return customStatusDlg();
    case 'copyid':
      navigator.clipboard.writeText(String(id)).then(() => toast('ID скопирован'), () => toast('Не удалось скопировать'));
      return;
    case 'addfriend': {
      const u = userById(id);
      if (!u) return;
      try {
        S.friends = await api('/api/friends/request', { username: u.username });
        renderFriends();
        toast(friend(id) ? `${uname(u)} теперь в друзьях` : `Запрос дружбы для ${uname(u)} отправлен`);
      } catch (err) { toast((err as Error).message); }
      return;
    }
    case 'messages': goHome(); return mpane(!narrow.matches);
    case 'quick': return quickSwitcher?.open();
    case 'home': goHome(); return mpane(true);
    case 'chat-menu': return toggleMenu(b, $('#chat-menu'));
    case 'composer-menu': return toggleMenu(b, $('#composer-menu'));
    case 'chat-search': return search?.focus();
    case 'verity':
      if (!verityOn()) return;
      stopTyping();
      stopComposerTools();
      streamResize.disconnect();
      resetApps();
      S.channelId = '';
      S.peer = null;
      S.gid = 0;
      openVerity();
      mpane(true);
      return renderFriends();
    case 'vside': return toggleVeritySide();
    case 'vpersonality': {
      const next = !verityPersonality();
      store.set('verity_pers', next ? '1' : '0');
      if (!next) stopPranks();
      toast(next ? 'Личность Верити включена' : 'Личность Верити выключена (нейтральный режим)');
      renderVerity();
      renderDmList();
      return;
    }
    case 'vtogglepers': {
      const cb = b as HTMLInputElement;
      const next = cb.checked !== undefined ? cb.checked : !verityPersonality();
      store.set('verity_pers', next ? '1' : '0');
      if (!next) stopPranks();
      toast(next ? 'Личность Верити включена' : 'Личность Верити выключена (нейтральный режим)');
      renderVerity();
      renderDmList();
      return;
    }
    case 'vnew': return openVerityChat(0);
    case 'vchat': return openVerityChat(id);
    case 'vrename': return renameVerityChat(id);
    case 'vdel': {
      const pers = verityPersonality();
      const msg = pers ? 'Переписка этого чата с Верити удалится насовсем.' : 'Переписка этого чата с ассистентом удалится насовсем.';
      if (await confirmDlg('Удалить чат', msg, 'Удалить')) deleteVerityChat(id);
      return;
    }
    case 'vclear': {
      const pers = verityPersonality();
      const title = pers ? 'Очистить переписку с Верити' : 'Очистить переписку с ИИ-помощником';
      const desc = pers ? 'Верити забудет весь разговор. Но не обиду.' : 'Вся история этого диалога будет удалена.';
      if (await confirmDlg(title, desc, 'Очистить')) clearVerity();
      return;
    }
    case 'tab': S.tab = b.dataset.tab as Tab; goHome(); return mpane(true);
    case 'back':
      if (verityOpen() && compactProfile.matches && !$('#profile').hidden) return toggleVeritySide();
      if (S.showProfile && compactProfile.matches && conv()) {
        S.showProfile = false; renderTop(); return renderProfile();
      }
      return mpane(false);
    case 'open': { const u = friend(id); return u && openChat(u); }
    case 'call': {
      const u = friend(id);
      if (!u) return;
      if (S.peer?.id !== u.id) openChat(u);
      return startCall(u);
    }
    case 'delmsg':
      if (await confirmDlg('Удалить сообщение', 'Сообщение исчезнет у всех в беседе. Это нельзя отменить.', 'Удалить'))
        try { await api('/api/messages/delete', { id }); } catch (err) { toast((err as Error).message); }
      return;
    case 'pinmsg': {
      const m = S.msgs.get(convKey())?.find((x) => x.id === id);
      if (m?.channel) return void msgEditPin?.togglePin(String(m.id), !m.pinned);
      const pinned = !(m?.pinned_at);
      try { await api('/api/messages/pin', { id, pinned }); } catch (err) { toast((err as Error).message); }
      return;
    }
    case 'unpinbar': {
      try { await api('/api/messages/pin', { id, pinned: false }); } catch (err) { toast((err as Error).message); }
      return;
    }
    case 'pins': {
      const target = currentConvTarget();
      if (target?.channel) {
        void msgEditPin?.openPinsPopover(anchor, target);
        return;
      }
      return openPinnedModal();
    }
    case 'jumpmsg': return jumpToMsg(id);
    case 'retry-history': { const c = conv(); return c && syncConv(c, true); }
    case 'retry-send': return outbox.retry(b.dataset.pending!);
    case 'discard-send': return outbox.discard(b.dataset.pending!);
    case 'loadmore': { const c = conv(); return c && loadOlderMsgs(c); }
    case 'gopen': return group(id) && openGroup(id);
    case 'gcall':
      if (S.gid !== id) openGroup(id);
      return startGroupCall(id, true);
    // новая группа; из личной беседы — сразу с этим другом
    case 'gnew': return openPicker(0, id ? [id] : []);
    case 'gadd': return openPicker(id);
    case 'grename': return renameGroup(id);
    case 'gsettings': return openGroupSettings(Number(b.dataset.gid || b.dataset.id || S.gid));
    case 'gmemopt': return openGroupMemberDialog(Number(b.dataset.gid || S.gid), Number(b.dataset.uid || b.dataset.id));
    case 'pmusic-toggle': return toggleProfileMusic(b.dataset.file || '', b.dataset.title);
    case 'tos-open': return openTosModal({ mandatory: false });
    case 'gkick': case 'gleave': {
      const g = group(Number(b.dataset.gid));
      if (!g) return;
      if (b.dataset.act === 'gleave' && !(await confirmDlg(`Покинуть «${gname(g)}»`,
        'Вы больше не будете получать сообщения из этой группы. Вернуться можно, только если вас снова добавят.', 'Покинуть группу'))) return;
      try { await api('/api/groups/remove', { group: g.id, user: b.dataset.act === 'gkick' ? id : undefined }); }
      catch (err) { toast((err as Error).message); }
      return;
    }
    case 'profile':
      S.showProfile = !S.showProfile;
      if (!compactProfile.matches) store.set('profile', S.showProfile ? '1' : '0');
      renderTop();
      return renderProfile();
    case 'accept': case 'remove':
      try {
        S.friends = await api('/api/friends/' + b.dataset.act, { userId: id });
        renderFriends();
      } catch (err) { toast((err as Error).message); }
      return;
    case 'mic': return setMute(!(C.selfMute || C.deaf));
    case 'deaf': return setDeaf(!C.deaf);
    case 'screen': return C.room && toggleScreen();
    case 'sb': return openSoundboard(anchor);
    case 'yt': return startWatch();
    case 'party': return joinParty(convKey());
    case 'pjoin': return joinParty(convKey());
    case 'pleave': return leaveParty();
    case 'popen': {
      const pid = Number(P.conv.slice(1));
      if (P.conv[0] === 'g') return openGroup(pid);
      const u = friend(pid);
      return u && openChat(u);
    }
    case 'together': return together({ src: b.dataset.src as Item['src'], id: b.dataset.id!, title: b.dataset.title || titles.get(b.dataset.src + ':' + b.dataset.id) || 'Видео', by: S.me ? uname(S.me) : '' });
    case 'apps': return openApps();
    case 'appopen': return openApp(b.dataset.app!);
    case 'lkplay': return floatPlay(b.dataset.src as 'yt' | 'sp', b.dataset.id!, Number(b.dataset.t) || 0);
    case 'vidopen': {
      pendingOpen = b.dataset.name || '';
      const a = b.parentElement?.parentElement?.querySelector<HTMLAnchorElement>('a[data-act="dl"]');
      a?.click();
      return;
    }
    case 'callfull': C.full = !C.full; return renderCall();
    case 'callfs': { const box = document.getElementById('call'); return box && toggleFullscreen(box); }
    case 'strip':
      C.strip = !C.strip;
      store.set('callStrip', C.strip ? '1' : '0');
      return renderCall();
    case 'twatch': return setWatching(b.dataset.key!, !!b.dataset.on);
    case 'tpip': return tilePip(b.dataset.key!);
    case 'tfs': { const t = tileEl(b.dataset.key!); return t && toggleFullscreen(t); }
    case 'tfocus': return setFocus(C.focus === b.dataset.key ? '' : b.dataset.key!);
    case 'tmenu': { const t = tileEl(b.dataset.key!); if (!t) return; const r = b.getBoundingClientRect(); return openTileMenu(t, r.left, r.bottom + 4); }
    case 'hangup': return hangup(true);
    case 'settings': return openSettings((b.dataset.tab as SetTab) || 'account');
    case 'update':
      if (C.state !== 'idle') return toast('Завершите звонок, чтобы обновиться');
      return installUpdate($('#modal'));
    // ссылка скачивает файл сама, здесь только подсказка (в приложении файл тихо ложится в «Загрузки»)
    case 'dl': if (tauri) toast(`Скачиваю «${b.dataset.name}»…`); return;
    case 'gfav': return toggleFavGif(b.dataset.fid!);
    case 'view': {
      const msgs = S.msgs.get(convKey()) || [];
      const f = msgs.find((m) => m.file?.id === b.dataset.fid)?.file;
      if (!f) return;
      const albumEl = b.closest<HTMLElement>('.att-album');
      let list: Att[] | undefined;
      if (albumEl?.dataset.albumIds) {
        const ids = new Set(albumEl.dataset.albumIds.split(' ').map(Number));
        list = msgs.filter((m) => ids.has(m.id) && m.file && IMG_RE.test(m.file.type)).map((m) => m.file!);
      }
      return openViewer(f, list);
    }
    case 'threads': {
      if (S.channelId) void tp?.openThreadsList({ channel: S.channelId }, anchor);
      else if (S.gid) void tp?.openThreadsList({ group: String(S.gid) }, anchor);
      return;
    }
    case 'mute': {
      const ck = convKey();
      if (ck) chatUx?.openMutePopover(anchor, ck);
      return;
    }
    case 'inbox': return chatUx?.openInboxPopover(anchor);
    case 'cam': return void callExtras?.toggleCamera();
    case 'cammenu': return void callExtras?.openCameraMenu(anchor);
    case 'ptt': return callExtras?.openPttPopover(anchor);
    case 'cstats': return callExtras?.toggleStatsPopover(anchor, C.room);
    case 'call-more': {
      const menu = $('#call-options');
      toggleMenu(b, menu);
      if (!menu.classList.contains('expanded')) return;
      const pos = b.getBoundingClientRect();
      const x = Math.min(innerWidth - menu.offsetWidth - 10, pos.right - menu.offsetWidth / 2);
      const y = pos.top > menu.offsetHeight + 16 ? pos.top - menu.offsetHeight - 8 : pos.bottom + 8;
      menu.style.left = Math.max(10, x) + 'px';
      menu.style.top = Math.max(10, Math.min(innerHeight - menu.offsetHeight - 10, y)) + 'px';
      return;
    }
    case 'blockuser': {
      if (!id || id === S.me?.id || !chatUx) return;
      const blocked = chatUx.isUserBlocked(id);
      const person = userById(id);
      const name = person ? uname(person) : 'пользователя';
      if (!blocked && !await confirmDlg('Заблокировать ' + name + '?', 'Снять блокировку можно в разделе «Безопасность».', 'Заблокировать')) return;
      try {
        await chatUx.toggleBlockUser(id);
        renderProfile();
        if (document.querySelector('.dlg-bg.fullpf')) void openFullProfile(id);
      } catch (err) { toast((err as Error).message); }
      return;
    }
    case 'vchannel': {
      if (!C.channelId) return;
      const server = srv?.getServers().find(s => s.channels.some(ch => ch.id === C.channelId));
      if (server) return showVoiceChannel(server, C.channelId);
      return toast('Голосовой канал недоступен');
    }
  }
}

// На узком экране (телефон) видна одна половина: список бесед или открытая беседа.
// Открытие беседы — шаг в истории, поэтому системная кнопка «Назад» возвращает к списку.
const narrow = matchMedia('(max-width: 760px), (max-width: 1000px) and (max-height: 520px)');
const compactProfile = matchMedia('(max-width: 1100px)');
const BACK = `<button class="tb-back" data-act="back" title="Назад" aria-label="Назад">${ic('arrowOut', 22)}</button>`;
compactProfile.addEventListener('change', () => {
  S.showProfile = !compactProfile.matches && store.get('profile') !== '0';
  if (S.me && conv()) { renderTop(); renderProfile(); }
});
const backLayers: [string, () => void][] = [
  ['.qs-overlay', () => quickSwitcher?.close()],
  ['.dlg-bg', closeDlg],
  ['.pop', closePop],
  ['.t-menu', closeTileMenu],
  ['.gif-pop', closeGifPicker],
  ['.emo-pop', closePicker],
  ['.sb-pop', closeSoundboard],
  ['.lightbox', () => closeViewer()],
  ['.srv-modal-bg', () => srv?.closeModal()],
  ['.ux-pop', () => chatUx?.closePopovers()],
  ['.tp-drawer-backdrop', () => tp?.closeThread()],
  ['.tp-threads-pop', () => tp?.closeThreadsList()],
  ['.tp-modal-backdrop', () => document.querySelector<HTMLElement>('[data-tp-poll-cancel]')?.click()],
  ['.sticker-overlay', () => document.querySelector<HTMLElement>('.sticker-overlay [data-s="close"]')?.click()],
  ['.mep-modal-overlay', () => document.querySelector<HTMLElement>('[data-fwd-close]')?.click()],
  ['.mep-pins-pop', () => document.querySelector<HTMLElement>('[data-pins-close]')?.click()],
];
const layerSelector = backLayers.map(([selector]) => selector).join(',');
function mobileOverlay() {
  // Popovers and dialogs are mounted directly on body, in opening order.
  const top = [...document.body.children].reverse().find(el => el.matches(layerSelector));
  if (top) return backLayers.find(([selector]) => top.matches(selector))![1];
  return document.querySelector('#layer .settings') ? () => closeSettings() : null;
}

function dismissChatPanel() {
  if (openMenu?.menu.isConnected) closeMenu();
  else if (document.querySelector('.srch-wrap.searching, .srch-panel.open')) search?.close();
  else if (document.getElementById('app-room')) document.querySelector<HTMLElement>('[data-app-action="close"]')?.click();
  else if (verityOpen() && !$('#profile').hidden) toggleVeritySide();
  else if (S.showProfile && conv()) {
    S.showProfile = false;
    renderTop();
    renderProfile();
  } else return false;
  return true;
}
const syncMobileBack = bindMobileBack(narrow, mobileOverlay, dismissChatPanel);
function mpane(main: boolean) {
  const app = document.querySelector('.app');
  if (compactProfile.matches) S.showProfile = false;
  if (!app || app.classList.contains('m-main') === main) return;
  app.classList.toggle('m-main', main);
  syncMobileBack();
}

function goHome() {
  stopTyping();
  resetApps();
  closeVerity();
  S.peer = null;
  S.gid = 0;
  S.channelId = '';
  if (srv?.isInServer()) srv.selectHome();
  renderSidebar();
  renderFriends();
  renderChat();
}

// Общая мелодия звонка с сервера: качаем один раз, обновляем, если админ заменил файл
async function syncServerRingtone() {
  try {
    const { version } = await api('/api/ringtone?version=1', undefined, 8000, 1);
    if (store.get('srvRingVer') === version) return;
    const r = await fetch(S.server + '/api/ringtone', { headers: { Authorization: 'Bearer ' + S.token }, signal: AbortSignal.timeout(120000) });
    if (!r.ok) return;
    const blob = await r.blob();
    await idb('readwrite', (s) => s.put(blob, 'serverRingtone'));
    store.set('srvRingVer', version);
  } catch (err) {
    if (err instanceof NetError) return; // нет связи — попробуем при следующем входе
    await idb('readwrite', (s) => s.delete('serverRingtone')).catch(() => {}); // админ убрал мелодию
    store.set('srvRingVer', '');
  }
}

async function loadFriends() {
  S.friends = await api('/api/friends');
  renderFriends();
}

// Список групп; если нас убрали из открытой группы или из группы со звонком — уходим оттуда
async function loadGroups() {
  S.groups = await api('/api/groups');
  if (C.gid && C.state !== 'idle' && !group(C.gid)) { toast('Вы больше не в группе'); hangup(false); }
  if (S.gid && !group(S.gid)) return goHome();
  if (C.incomingG && !group(C.incomingG)) closeIncoming();
  if (document.querySelector('.dlg-bg.picker')) closeDlg(); // список друзей в окне выбора устарел
  renderFriends();
  if (!S.gid) return;
  const g = group(S.gid);
  if (g) {
    const blockedNow = !canWriteGroup(g);
    const wasBlocked = !!document.querySelector('.composer-blocked');
    const cantMediaNow = g.perms?.send_media === false && !isGroupAdmin(g);
    const hasAttachBtn = !!document.getElementById('attach');
    if (blockedNow !== wasBlocked || (!blockedNow && hasAttachBtn === cantMediaNow)) {
      renderChat();
      return;
    }
  }
  renderPinBar();
  renderMessages({ scroll: 'preserve' }); // ники в шапках сообщений
  const ta = document.querySelector<HTMLTextAreaElement>('#send textarea');
  if (ta) ta.placeholder = composerHint(conv()!); // группу могли переименовать
}

// Всё, что зависит от списка друзей, групп и статусов
function renderFriends() {
  if (!S.me) return;
  const n = S.friends.incoming.length;
  const pill = $('#reqn');
  pill.hidden = !n;
  pill.textContent = String(n);
  $('#navfr').classList.toggle('sel', !conv() && !(verityOn() && verityOpen()));
  renderDmList();
  renderRail();
  if (!conv()) { if (!srv?.isInServer()) renderHome(); return; }
  renderTop();
  renderProfile();
  renderCallPreview();
  renderTyping();
}

const unreadPill = (n: number) => n ? `<span class="pill">${n > 99 ? '99+' : n}</span>` : '';

function renderDmList() {
  const has = (s: string) => !S.filter || s.toLowerCase().includes(S.filter);
  const groups = S.groups.filter((g) => has(gname(g)));
  const list = S.friends.friends.filter((u) => has(u.username) || has(uname(u)));
  const preview = (key: string, fallback: string) => {
    const draft = S.drafts.get(key)?.trim();
    const msg = S.previews.get(key);
    const queue = outbox.list(key);
    const attention = queue.some(item => item.state === 'failed') ? 'Не отправлено' : queue.length ? 'Отправка…' : '';
    if (attention) return `<small class="dm-draft">${attention}</small>`;
    if (convKey() !== key && stagedByChat.get(key)?.length) return '<small class="dm-draft">Черновик · Вложение</small>';
    if (draft && convKey() !== key) return `<small class="dm-draft">Черновик${store.get('chatPreviews') !== '0' ? ' · ' + esc(draft) : ''}</small>`;
    if (!msg || store.get('chatPreviews') === '0') return fallback;
    const prefix = msg.sender === S.me?.id ? 'Вы: ' : key[0] === 'g' && msg.sender ? userNameOf(msg.sender) + ': ' : '';
    return `<small>${esc(prefix + msg.text.replace(/[*_~`]/g, '').replace(/\s+/g, ' '))}</small>`;
  };
  $('#assistant-nav').innerHTML = verityOn() ? verityRow(S.filter) : '';
  const badge = (key: string, n: number) => chatUx?.getConvSetting(key).muted
    ? `<span class="dm-silent" title="Без звука">${ic('bellOff', 15)}</span>${unreadPill(n)}` : unreadPill(n);
  $('#flist').innerHTML = (groups.map((g) => {
    const unread = S.unread.get('g' + g.id) || 0;
    const sub = C.state !== 'idle' && C.gid === g.id ? `<small class="incall">${ic('volume', 12)}В звонке</small>`
      : g.call.length ? `<small class="incall">${ic('volume', 12)}Звонок: ${g.call.length}</small>`
      : preview('g' + g.id, `<small>${g.members.length} ${plural(g.members.length, 'участник', 'участника', 'участников')}</small>`);
    return `
      <button class="dm ${S.gid === g.id ? 'sel' : ''} ${unread ? 'unread' : ''}" data-act="gopen" data-id="${g.id}">
        ${gavatar(g, 38)}
        <span class="dm-n"><span>${esc(gname(g))}</span>${sub}</span>
        ${badge('g' + g.id, unread)}
      </button>`;
  }).join('') + list.map((u) => {
    const unread = S.unread.get('u' + u.id) || 0;
    const inCall = C.state !== 'idle' && !C.gid && C.peer?.id === u.id;
    // под именем, как в Discord, — свой статус
    const sub = inCall ? `<small class="incall">${ic('volume', 12)}В звонке</small>` : directCalls.get(u.id)?.length ? `<small class="incall">${ic('volume', 12)}Можно присоединиться</small>` : playing(u) ? `<small>${gameLine(u)}</small>`
      : preview('u' + u.id, `<small>${u.custom && u.online ? emojify(u.custom) : ST_NAME[stOf(u)]}</small>`);
    return `
      <button class="dm ${S.peer?.id === u.id ? 'sel' : ''} ${unread ? 'unread' : ''}" data-act="open" data-id="${u.id}">
        ${avatar(u, 38, true)}
        <span class="dm-n"><span>${esc(uname(u))}</span>${sub}</span>
        ${badge('u' + u.id, unread)}
      </button>`;
  }).join('') || `<div class="dm-empty">${S.filter ? 'Бесед не найдено' : 'Здесь появятся ваши чаты.'}<button type="button" data-act="tab" data-tab="add">${ic('addFriend', 16)}Добавить друга</button></div>`);
  const box=$('#flist');
  [...box.querySelectorAll<HTMLElement>(':scope > .dm')].sort((a,b)=>{
    const key=(el:HTMLElement)=>(el.dataset.act==='gopen'?'g':'u')+el.dataset.id;
    return (S.activity.get(key(b))||0)-(S.activity.get(key(a))||0);
  }).forEach(el=>box.append(el));
}

const plural = (n: number, one: string, few: string, many: string) =>
  n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many;

// Левая колонка: «Личные сообщения», непрочитанные беседы и текущий звонок
function renderRail() {
  const rail = document.getElementById('rail');
  if (!rail) return;
  const ck = C.state !== 'idle' ? callKey() : '';
  const callG = C.gid ? group(C.gid) : undefined;
  // кнопка беседы: аватарка друга или значок группы
  const btn = (key: string, extra: string) => {
    const id = Number(key.slice(1));
    const g = key[0] === 'g' ? group(id) : undefined;
    const u = key[0] === 'u' ? friend(id) : undefined;
    if (!g && !u) return '';
    return `<button class="rb" data-act="${g ? 'gopen' : 'open'}" data-id="${id}" title="${esc(g ? gname(g) : uname(u!))}">${g ? gavatar(g, 48) : avatar(u!, 48)}${extra}</button>`;
  };
  const unread = [...S.unread].filter(([key]) => key !== ck);
  const inServer = !!srv?.isInServer();
  rail.innerHTML = `
    <div class="ri ${!inServer ? 'sel' : ''}"><button class="rb home" data-act="messages" aria-label="Личные сообщения" title="Личные сообщения">${ic('logo', 25)}</button></div>
    ${ck && (callG || C.peer) ? `<div class="ri">${callG ? btn(ck, `<span class="rb-voice">${ic('volume', 12)}</span>`)
      : `<button class="rb" data-act="open" data-id="${C.peer!.id}" title="${esc(uname(C.peer!))} — звонок">${avatar(C.peer!, 48)}<span class="rb-voice">${ic('volume', 12)}</span></button>`}</div>` : ''}
    ${unread.map(([key, n]) => { const b = btn(key, `<span class="rb-badge">${n > 99 ? '99+' : n}</span>`); return b && `<div class="ri dot">${b}</div>`; }).join('')}
    <div class="rail-sep"></div>
    <div id="rail-servers"></div>
    <div class="rail-sep"></div>
    <div class="ri"><button class="rb rail-inbox" data-act="inbox" title="Входящие и закладки">${ic('inbox', 22)}</button></div>
    ${U.version ? `<div class="ri"><button class="rb add upd" data-act="update" title="Доступно обновление ${esc(U.version)} — нажмите, чтобы установить">${ic('download', 24)}</button></div>` : ''}`;
  const rs = document.getElementById('rail-servers');
  if (rs && srv) srv.renderRailItems(rs);
}

function renderUserbar() {
  const box = document.getElementById('userbar');
  if (!box || !S.me) return;
  const muted = C.selfMute || C.deaf || !!S.me?.voiceMuted;
  const online = socket.connected;
  // как в Discord: при наведении вместо статуса — ник
  box.innerHTML = `
    <button class="ub-me" data-act="me" title="Профиль и статус">${avatar(S.me, 36, true)}
      <div class="ub-n"><b>${esc(uname(S.me))}</b><span class="ub-st">${online ? S.me.custom ? emojify(S.me.custom) : ST_NAME[stOf(S.me)] : linkText()}</span><span class="ub-u">@${esc(S.me.username)}</span></div></button>
    <button class="ibtn ${muted ? 'red' : ''}" data-act="mic" title="${muted ? 'Включить микрофон' : 'Выключить микрофон'}">${ic(muted ? 'micOff' : 'mic')}</button>
    <button class="ibtn ${C.deaf ? 'red' : ''}" data-act="deaf" title="${C.deaf ? 'Включить звук' : 'Отключить звук'}">${ic(C.deaf ? 'headsetOff' : 'headset')}</button>
    <button class="ibtn" data-act="settings" title="Настройки пользователя (Ctrl+,)" aria-label="Настройки пользователя">${ic('gear')}</button>`;
}

// Горизонтальная прокрутка полосы вкладок (Друзья, Настройки на телефоне): свайп пальцем, перетаскивание мышью и колёсико
function hScroll(el: HTMLElement | null, prevLeft = 0) {
  if (!el) return;
  if (prevLeft > 0) el.scrollLeft = prevLeft;
  else {
    const sel = el.querySelector<HTMLElement>('.sel');
    sel?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }
  el.onwheel = (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  };
  let down = false, startX = 0, startLeft = 0, moved = false;
  el.onpointerdown = (e) => {
    if (e.pointerType === 'touch') return; // тач-свайп нативно работает через touch-action: pan-x
    down = true;
    moved = false;
    startX = e.clientX;
    startLeft = el.scrollLeft;
  };
  el.onpointermove = (e) => {
    if (!down) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 5) {
      moved = true;
      el.classList.add('dragging');
      el.setPointerCapture(e.pointerId);
    }
    if (moved) el.scrollLeft = startLeft - dx;
  };
  const stop = () => {
    if (!down) return;
    down = false;
    el.classList.remove('dragging');
    if (moved) {
      el.addEventListener('click', (ev) => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true });
      moved = false;
    }
  };
  el.onpointerup = stop;
  el.onpointercancel = stop;
}

// ---------- страница «Друзья» ----------
function renderHome() {
  search?.destroy();
  if (verityOn() && verityOpen()) return renderVerity();
  const { friends, incoming, outgoing } = S.friends;
  const prevScroll = document.querySelector<HTMLElement>('.tb-tabs')?.scrollLeft ?? 0;
  const tab = (t: Tab, title: string, n = 0) =>
    `<button class="tb-tab ${S.tab === t ? 'sel' : ''} ${t === 'add' ? 'add' : ''}" data-act="tab" data-tab="${t}" aria-pressed="${S.tab === t}" ${t === 'add' ? 'aria-label="Добавить друга"' : ''}>${title}${n ? `<span class="pill">${n}</span>` : ''}</button>`;
  $('#topbar').innerHTML = `
    ${BACK}<div class="tb-title">${ic('friends', 21)}<b>Друзья</b></div><span class="tb-div"></span>
    <nav class="tb-tabs" aria-label="Друзья">${tab('all', 'Все')}${tab('online', 'В сети')}${tab('pending', 'Заявки', incoming.length)}${tab('add', ic('addFriend', 17) + '<span>Добавить друга</span>')}</nav>`;
  hScroll(document.querySelector<HTMLElement>('.tb-tabs'), prevScroll);
  $('#profile').hidden = true;
  const chat = $('#chat');

  if (S.tab === 'add') {
    if (document.getElementById('addf')) return; // не сбрасываем набранный ник при обновлении статусов
    chat.innerHTML = `
      <div class="fpage">
        <div class="addbox">
          <h2>Добавить друга</h2>
          <p>Укажите ник друга в Startrack. Он увидит приглашение в разделе «Заявки».</p>
          <form id="addf"><input aria-label="Ник друга" placeholder="Ник друга" maxlength="33" spellcheck="false" autocapitalize="none"><button class="btn">Отправить заявку</button></form>
          <div id="addmsg" role="status"></div>
        </div>
        ${mascotOn() ? `<div class="mascot-empty"><img src="${novaHelper}" class="nova-mascot-img" alt="Нова" draggable="false"></div>` : ''}
      </div>`;
    const f = $<HTMLFormElement>('#addf');
    const inp = $<HTMLInputElement>('input', f);
    const feedback = $('#addmsg', chat);
    const submit = $<HTMLButtonElement>('button', f);
    const msg = (text: string, ok: boolean) => {
      f.className = feedback.className = ok ? 'ok' : 'bad';
      feedback.textContent = text;
    };
    inp.focus();
    inp.oninput = () => { f.className = ''; $('#addmsg').textContent = ''; };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const name = inp.value.trim().replace(/^@/, '');
      if (!name) return msg('Введите ник друга', false);
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        S.friends = await api('/api/friends/request', { username: name });
        inp.value = '';
        msg(S.friends.friends.some(u => u.username.toLowerCase() === name.toLowerCase()) ? `${name} теперь в друзьях` : `Заявка отправлена @${name}`, true);
        renderFriends();
      } catch (err) { msg((err as Error).message, false); }
      finally { submit.disabled = false; }
    };
    return;
  }

  // open — строка друга: со статусом, по щелчку — беседа
  const row = (u: User, sub: string, btns: string, open = false) => `
    <div class="frow" data-filter="${esc((uname(u) + ' ' + u.username).toLowerCase())}" ${open ? `data-act="open" data-id="${u.id}"` : ''}>
      ${avatar(u, 40, open)}
      <div class="fr-n"><b title="${esc(uname(u))}">${esc(uname(u))}<i>@${esc(u.username)}</i></b><span>${sub}</span></div>
      <div class="fr-btns">${btns}</div>
    </div>`;
  const friendSub = (u: User) => playing(u) ? gameLine(u) : u.custom && u.online ? emojify(u.custom) : ST_NAME[stOf(u)];
  const rb = (a: string, id: number, icon: keyof typeof ICON, title: string, cls = '') =>
    `<button class="rbtn ${cls}" data-act="${a}" data-id="${id}" title="${title}">${ic(icon)}</button>`;
  let rows: string[];
  let title: string;
  if (S.tab === 'pending') {
    rows = [
      ...incoming.map((u) => row(u, 'Входящий запрос дружбы', rb('accept', u.id, 'check', 'Принять', 'green') + rb('remove', u.id, 'close', 'Отклонить', 'red'))),
      ...outgoing.map((u) => row(u, 'Исходящий запрос дружбы', rb('remove', u.id, 'close', 'Отменить', 'red'))),
    ];
    title = 'Заявки в друзья';
  } else {
    const list = friends.filter(u => S.tab === 'all' || u.online)
      .sort((a, b) => Number(!!b.online) - Number(!!a.online) || uname(a).localeCompare(uname(b), 'ru'));
    rows = list.map((u) => row(u, friendSub(u),
      rb('open', u.id, 'chat', 'Написать') + rb('call', u.id, 'phone', 'Позвонить'), true));
    title = S.tab === 'online' ? 'В сети' : 'Все друзья';
  }
  const noFriends = !friends.length && S.tab !== 'pending';
  let emptyBlock = `<div class="home-empty">
      <div class="empty-sky" aria-hidden="true">${ic(S.tab === 'pending' ? 'inbox' : 'friends', 46)}</div>
      <h3>${noFriends ? 'С кем сыграем?' : S.tab === 'pending' ? 'Заявок пока нет' : 'Сейчас никого нет в сети'}</h3>
      <p>${noFriends ? 'Добавьте друга по нику, чтобы написать ему или созвониться.' : S.tab === 'pending' ? 'Входящие и отправленные заявки появятся здесь.' : 'Вы можете написать друзьям, даже если они не в сети.'}</p>
      ${noFriends || S.tab === 'pending' ? `<button class="btn" data-act="tab" data-tab="add">${ic('addFriend', 18)}Добавить друга</button>` : '<button class="btn sec" data-act="tab" data-tab="all">Все друзья</button>'}
    </div>`;
  if (mascotOn()) {
    if (S.tab === 'online') {
      emptyBlock = `<div class="mascot-empty"><img src="${novaSleep}" class="nova-mascot-img" alt="Нова" draggable="false"><h3>Никого нет в сети</h3><p class="set-hint">Все друзья сейчас отдыхают или не в сети.</p></div>`;
    } else if (S.tab === 'pending') {
      emptyBlock = `<div class="mascot-empty"><img src="${novaHelper}" class="nova-mascot-img" alt="Нова" draggable="false"><h3>Нет входящих запросов</h3><p class="set-hint">Когда кто-то отправит вам заявку в друзья, она появится здесь.</p></div>`;
    } else {
      emptyBlock = `<div class="mascot-empty"><img src="${novaWave}" class="nova-mascot-img" alt="Нова" draggable="false"><h3>Список друзей пуст</h3><p class="set-hint">Найдите друзей по нику и добавьте в контакты!</p></div>`;
    }
  }
  if (!rows.length) {
    chat.innerHTML = `<div class="fpage">${emptyBlock}</div>`;
    return;
  }
  // Preserve the active search field, cursor and scroll position when presence changes.
  if (!chat.querySelector(`.fpage[data-tab="${S.tab}"]`)) {
    chat.innerHTML = `
      <div class="fpage" data-tab="${S.tab}">
        <label class="friends-search">${ic('search', 18)}
          <input type="search" id="friend-search" aria-label="Найти по имени или нику" placeholder="Поиск по имени или нику" autocomplete="off" spellcheck="false" autocapitalize="none">
        </label>
        <h5 class="home-h" aria-live="polite"></h5>
        <div id="friend-rows"></div>
        <div class="friend-empty" hidden><p>Совпадений нет</p><button type="button" class="btn sec">Сбросить поиск</button></div>
      </div>`;
  }
  const input = $<HTMLInputElement>('#friend-search', chat);
  const results = $('#friend-rows', chat);
  results.innerHTML = rows.join('');
  const filter = () => {
    const query = input.value.trim().replace(/^@/, '').toLowerCase();
    let visible = 0;
    for (const el of results.querySelectorAll<HTMLElement>('.frow')) {
      el.hidden = !el.dataset.filter!.includes(query);
      if (!el.hidden) visible++;
    }
    $('.home-h', chat).textContent = title + ' — ' + visible;
    $('.friend-empty', chat).hidden = visible > 0;
  };
  input.oninput = filter;
  input.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) results.querySelector<HTMLElement>('.frow[data-act="open"]:not([hidden])')?.click();
    if (e.key === 'Escape') { input.value = ''; filter(); }
  };
  $('.friend-empty button', chat).onclick = () => { input.value = ''; filter(); input.focus(); };
  filter();
}

// ---------- личные сообщения, группы и каналы серверов ----------
function openChat(u: User) {
  if (srv?.isInServer()) srv.selectHome();
  stopTyping();
  S.peer = u;
  S.gid = 0;
  S.channelId = '';
  renderSidebar();
  return openConv();
}

function openGroup(id: number) {
  if (srv?.isInServer()) srv.selectHome();
  stopTyping();
  S.peer = null;
  S.gid = id;
  S.channelId = '';
  renderSidebar();
  return openConv();
}

async function openChannel(_server: Server, channel: ServerChannel) {
  stopTyping();
  S.peer = null;
  S.gid = 0;
  S.channelId = channel.id;
  renderSidebar();
  return openConv();
}

const cacheKey = (key: string) => `msgs:${S.server}:${S.me?.id || 0}:${key}`;
function cacheMsgs(key: string, list: Msg[]) {
  if (!S.me) return;
  const target = cacheKey(key);
  idb('readwrite', (s) => s.put(list.slice(-2000), target)).catch(() => {});
}
function loadCachedMsgs(key: string) {
  if (!S.me) return Promise.resolve<Msg[] | undefined>(undefined);
  const target = cacheKey(key);
  return idb<Msg[]>('readonly', (s) => s.get(target)).catch(() => undefined);
}

const canPinMsg = (g?: Group) => !g || (!isGroupMuted(g) && (g.perms?.pin_messages !== false || isGroupAdmin(g)));

function msgPreviewText(m: Msg) {
  if (m.text) return m.text.replace(/\s+/g, ' ').trim();
  if (m.file) {
    if (IMG_RE.test(m.file.type)) return m.file.type === 'image/gif' ? 'GIF' : 'Фото';
    if (VID_RE.test(m.file.type)) return 'Видео';
    if (m.file.type.startsWith('audio/')) return 'Аудио: ' + m.file.name;
    return m.file.name;
  }
  return 'Сообщение';
}

function renderPinBar() {
  const bar = document.getElementById('pinbar');
  const c = conv();
  if (!bar || !c) return;
  const pins = S.pins.get(c.key) || [];
  if (!pins.length) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }
  const g = S.gid ? group(S.gid) : undefined;
  const top = pins[0];
  const canUnpin = canPinMsg(g);
  const thumb = top.file && IMG_RE.test(top.file.type)
    ? `<img class="pin-thumb" src="${esc(fileUrl(top.file))}" alt="" draggable="false">` : '';
  bar.hidden = false;
  bar.innerHTML = `
    <div class="pin-bar-main" data-act="jumpmsg" data-id="${top.id}" title="Перейти к сообщению">
      <span class="pin-bar-ic">${ic('pin', 16)}</span>
      ${thumb}
      <div class="pin-bar-txt">
        <b>Закреплённое сообщение${pins.length > 1 ? ` · ${pins.length}` : ''}</b>
        <span>${esc(msgPreviewText(top))}</span>
      </div>
    </div>
    <div class="pin-bar-btns">
      <button type="button" class="ibtn sm" data-act="pins" title="Все закреплённые сообщения (${pins.length})">${ic('queue', 18)}</button>
      ${canUnpin ? `<button type="button" class="ibtn sm" data-act="unpinbar" data-id="${top.id}" title="Открепить сообщение">${ic('close', 18)}</button>` : ''}
    </div>`;
}

function openPinnedModal() {
  const c = conv();
  if (!c) return;
  const g = S.gid ? group(S.gid) : undefined;
  const canUnpin = canPinMsg(g);
  const draw = () => {
    const pins = S.pins.get(c.key) || [];
    return `
      <div class="pins-head">
        <h3>${ic('pin', 20)}Закреплённые сообщения (${pins.length})</h3>
        <button class="ibtn" data-r="0" title="Закрыть">${ic('close', 20)}</button>
      </div>
      <div class="pins-list">${pins.length ? pins.map((m) => {
        const u = m.sender === S.me?.id ? S.me! : S.peer ?? userById(m.sender) ?? { id: m.sender, username: m.sname || '???' };
        const isImg = m.file && IMG_RE.test(m.file.type);
        return `
          <div class="pin-item" data-mid="${m.id}">
            <div class="pin-item-top">
              ${avatar(u, 24)}<b>${esc(uname(u))}</b><time>${stamp(m.created)}</time>
              <span class="grow"></span>
              <button class="btn sm sec" data-pjump="${m.id}">Перейти</button>
              ${canUnpin ? `<button class="ibtn sm" data-punpin="${m.id}" title="Открепить">${ic('close', 16)}</button>` : ''}
            </div>
            ${isImg ? `<img class="pin-item-img" src="${esc(fileUrl(m.file!))}" alt="" draggable="false">` : ''}
            ${m.text ? `<p class="pin-item-txt">${linkify(emojify(esc(m.text)))}</p>` : (!isImg && m.file ? `<p class="pin-item-txt">📎 ${esc(m.file.name)}</p>` : '')}
          </div>`;
      }).join('') : '<div class="muted" style="padding:24px;text-align:center">В этой беседе пока нет закреплённых сообщений</div>'}</div>`;
  };
  const bg = showDlg('pins-dlg', draw());
  const dlg = $('.dlg', bg);
  bg.onclick = async (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-r="0"]')) return closeDlg();
    const jump = t.closest<HTMLElement>('[data-pjump]');
    if (jump) {
      const id = Number(jump.dataset.pjump);
      closeDlg();
      return jumpToMsg(id);
    }
    const unpin = t.closest<HTMLElement>('[data-punpin]');
    if (unpin) {
      const id = Number(unpin.dataset.punpin);
      try {
        await api('/api/messages/pin', { id, pinned: false });
        if (bg.isConnected) dlg.innerHTML = draw();
      } catch (err) { toast((err as Error).message); }
    }
  };
}

async function loadPins(c: Conv) {
  if ('channel' in c.to) return;
  try {
    const pins: Msg[] = await api('/api/messages/pinned?' + (c.to.group ? 'group=' + c.to.group : 'peer=' + c.to.peer));
    S.pins.set(c.key, pins);
    if (convKey() === c.key) renderPinBar();
  } catch {}
}

const syncing = new Map<string, { done: Promise<void> }>();
// IDs are unique across conversations on a server. Buffer only the changes
// received while a page is in flight, including deletions of uncached rows.
type HistoryChanges = Map<number, Partial<Msg> | null>;
const historyChanges = new Set<HistoryChanges>();
function rememberChange(id: string | number, patch: Partial<Msg> | null) {
  for (const changes of historyChanges) {
    const last = changes.get(Number(id));
    if (last !== null) changes.set(Number(id), patch && { ...last, ...patch });
  }
}

async function historyPage(c: Conv, limit: number, before?: number) {
  const changes: HistoryChanges = new Map();
  historyChanges.add(changes);
  try {
    const rows = historyRows(c, await api(historyEndpoint(c, limit, before)));
    const count = rows.length;
    const page = rows.filter(row => changes.get(row.id) !== null);
    for (const row of page) {
      Object.assign(row, changes.get(row.id));
      if (!row.reply?.id) continue;
      const original = changes.get(row.reply.id);
      if (original === null) row.reply = { id: row.reply.id, text: 'Сообщение удалено', deleted: true };
      else if (original?.text) row.reply.text = original.text;
    }
    return { page, count };
  } finally {
    historyChanges.delete(changes);
  }
}
const syncErrors = new Map<string, string>();

function historyEndpoint(c: Conv, limit: number, before?: number) {
  const url = c.to.channel
    ? '/api/channels/' + encodeURIComponent(c.to.channel) + '/messages?'
    : c.to.group ? '/api/group/messages?group=' + c.to.group + '&' : '/api/dm/messages?peer=' + c.to.peer + '&';
  return url + 'limit=' + limit + (before ? '&before=' + before : '');
}

function historyRows(c: Conv, raw: any): Msg[] {
  const rows = Array.isArray(raw) ? raw : raw?.messages;
  if (!Array.isArray(rows)) throw new NetError('Не удалось получить историю');
  return c.to.channel ? rows.map(m => normalizeChannelMsg(m, String(c.to.channel))) : rows;
}

function syncConv(c: Conv, force = false) {
  const pending = syncing.get(c.key);
  if (!force && pending) return pending.done;
  const ticket = { done: Promise.resolve() };
  syncing.set(c.key, ticket);
  ticket.done = syncLatest(c, ticket);
  return ticket.done;
}

async function syncLatest(c: Conv, ticket: { done: Promise<void> }) {
  syncErrors.delete(c.key);
  const before = new Set(S.msgs.get(c.key)?.map(m => m.id));
  const limit = 50;
  void loadPins(c);
  try {
    const { page: latest, count } = await historyPage(c, limit);
    if (syncing.get(c.key) !== ticket) return;
    const prev = S.msgs.get(c.key) || [];
    const { list, full, overlap } = mergePage(prev, latest, before, limit, count);
    S.msgs.set(c.key, list);
    S.hasMore.set(c.key, full && (!overlap || (S.hasMore.get(c.key) ?? true)));
    cacheMsgs(c.key, list);
    for (const m of latest) if (m.sender === S.me?.id) outbox.acknowledge(m.clientId);
    if (list.length) setPreview(c.key, list[list.length - 1]);
  } catch (err) {
    if (syncing.get(c.key) !== ticket) return;
    syncErrors.set(c.key, (err as Error).message);
  } finally {
    if (syncing.get(c.key) === ticket) {
      syncing.delete(c.key);
      if (convKey() === c.key) renderMessages({ scroll: before.size ? 'auto' : 'bottom' });
    }
  }
}

// Reopening a long cached chat starts with the latest rows. Scrolling up
// reveals cached pages before a new request is needed, including while offline.
const firstPageSize = 100;
let visibleHistory = firstPageSize;
function hasOlder(key: string) {
  return (S.msgs.get(key)?.length ?? 0) > visibleHistory || S.hasMore.get(key) === true;
}

async function loadOlderMsgs(c: Conv, limit = 60): Promise<number> {
  if (S.loadingMore.has(c.key) || convKey() !== c.key) return 0;
  const cur = S.msgs.get(c.key) || [];
  if (cur.length > visibleHistory) {
    const count = Math.min(limit, cur.length - visibleHistory);
    visibleHistory += count;
    renderMessages({ scroll: 'prepend' });
    return count;
  }
  if (S.hasMore.get(c.key) === false) return 0;
  const oldest = cur[0]?.id;
  if (!oldest) { S.hasMore.set(c.key, false); return 0; }
  const session = S.session;
  S.loadingMore.add(c.key);
  if (convKey() === c.key) document.getElementById('loadmore')?.classList.add('busy');
  try {
    if (c.to.channel) limit = Math.min(limit, 100);
    const { page: batch, count } = await historyPage(c, limit, oldest);
    if (S.session !== session) return 0;
    const current = S.msgs.get(c.key) || [];
    const seen = new Set(current.map(m => m.id));
    if (!seen.has(oldest)) return 0;
    const fresh = batch.filter(m => !seen.has(m.id));
    const merged = [...fresh, ...current];
    S.msgs.set(c.key, merged);
    S.hasMore.set(c.key, count >= limit);
    cacheMsgs(c.key, merged);
    if (convKey() === c.key) {
      visibleHistory = Math.max(visibleHistory, merged.length);
      renderMessages({ scroll: 'prepend' });
    }
    return batch.length;
  } catch (err) {
    if (convKey() === c.key) toast((err as Error).message);
    return 0;
  } finally {
    if (S.session === session) {
      S.loadingMore.delete(c.key);
      if (convKey() === c.key) document.getElementById('loadmore')?.classList.remove('busy');
    }
  }
}

function findMsgEl(targetId: number): HTMLElement | null {
  const direct = document.querySelector<HTMLElement>(`#msgs [data-mid="${targetId}"]`);
  if (direct) return direct;
  for (const el of document.querySelectorAll<HTMLElement>('#msgs [data-album-ids]')) {
    if ((el.dataset.albumIds || '').split(' ').includes(String(targetId))) return el;
  }
  return null;
}

async function jumpToMsg(targetId: number) {
  const c = conv();
  if (!c || !targetId) return;
  let el = findMsgEl(targetId);
  let tries = 0;
  while (!el && hasOlder(c.key) && tries < 25) {
    tries++;
    const n = await loadOlderMsgs(c, 200);
    if (convKey() !== c.key) return;
    if (!n) break;
    el = findMsgEl(targetId);
  }
  if (!el) return toast('Сообщение не найдено (возможно, оно было удалено)');
  msgStick = false;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('msg-flash');
  void el.offsetWidth;
  el.classList.add('msg-flash');
  setTimeout(() => el?.classList.remove('msg-flash'), 2200);
}
async function openConv() {
  resetApps();
  const c = conv();
  if (!c) return goHome();
  closeVerity();
  mpane(true);
  if (!c.to.channel) wsSend({ type: 'party_peek', conv: c.key });
  unreadMarker = unreadCount(c.key) ? { key: c.key, after: S.readThrough.get(c.key) ?? 0, through: S.activity.get(c.key) ?? 0 } : null;
  renderFriends();
  msgStick = true;
  visibleHistory = firstPageSize;
  renderChat();
  loadReads(c);
  // общие друзья и группы для профиля справа
  if (S.peer) { const id = S.peer.id; loadProfile(id).then(() => S.peer?.id === id && renderProfile()); }
  const session = S.session;
  if (!S.msgs.has(c.key)) {
    const cached = await loadCachedMsgs(c.key);
    if (S.session !== session) return;
    if (cached?.length && !S.msgs.has(c.key)) {
      S.msgs.set(c.key, cached);
      if (convKey() === c.key) renderMessages({ scroll: 'bottom' });
    }
  }
  await syncConv(c);
}

let openMenu: { trigger: HTMLElement; menu: HTMLElement } | null = null;
function closeMenu(focus = false) {
  if (!openMenu) return;
  const { trigger, menu } = openMenu;
  openMenu = null;
  trigger.setAttribute('aria-expanded', 'false');
  menu.classList.remove('expanded');
  if (focus && trigger.isConnected) trigger.focus({ preventScroll: true });
}

function toggleMenu(trigger: HTMLElement, menu: HTMLElement) {
  const same = trigger === openMenu?.trigger;
  closeMenu();
  if (same) return;
  openMenu = { trigger, menu };
  trigger.setAttribute('aria-expanded', 'true');
  menu.classList.add('expanded');
  if (trigger.matches(':focus-visible')) menu.querySelector<HTMLButtonElement>('button')?.focus();
}

document.addEventListener('pointerdown', e => {
  const el = e.target as Node;
  if (openMenu && !openMenu.menu.contains(el) && !openMenu.trigger.contains(el)) closeMenu();
}, true);
document.addEventListener('keydown', e => {
  if (!openMenu) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopImmediatePropagation();
    closeMenu(true);
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const buttons = [...openMenu.menu.querySelectorAll('button')].filter(btn => !!btn.offsetWidth && !btn.disabled);
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
  }
}, true);
document.addEventListener('focusin', e => {
  if (openMenu && !openMenu.menu.contains(e.target as Node) && !openMenu.trigger.contains(e.target as Node)) closeMenu();
});
window.addEventListener('resize', () => closeMenu());

function renderTop() {
  const key = convKey();
  if (!key) return;
  const bar = $('#topbar');
  const p = S.peer;
  const g = S.gid ? group(S.gid) : undefined;
  const ch = S.channelId ? srv?.getActiveChannel() : null;
  if (!p && !g && !ch) return;
  const muted = !!chatUx?.getConvSetting(key).muted;
  const action = (name: string, icon: keyof typeof ICON, title: string, id?: number, style = '') =>
    `<button class="tb-btn ${style}" data-act="${name}" ${id ? 'data-id="' + id + '"' : ''} title="${esc(title)}" aria-label="${esc(title)}">
      ${ic(icon, 20)}<span>${esc(title)}</span></button>`;
  const inCall = C.state !== 'idle' && key === callKey();
  const live = !!(g?.call.length || (p && directCalls.get(p.id)?.length));
  const members = !!(ch || g);
  const title = ch ? '<div class="tb-ch-host" id="tb-ch-host"></div>'
    : g ? `<div class="tb-title">${gavatar(g, 34)}<button class="tb-identity" data-act="${isGroupAdmin(g) ? 'gsettings' : 'grename'}" data-id="${g.id}" title="${esc(gname(g))}">
        <b>${esc(gname(g))}</b><small>${g.members.length} ${plural(g.members.length, 'участник', 'участника', 'участников')}</small></button></div>`
    : `<button class="tb-title tb-user" data-act="user" data-id="${p!.id}" title="${esc(uname(p!))}">
        ${avatar(p!, 34, true)}<span class="tb-identity"><b>${esc(uname(p!))}</b><small>${playing(p!) ? gameLine(p!) : ST_NAME[stOf(p!)]}</small></span></button>`;
  const profile = members ? 'участников' : 'профиль';
  const html = `
    ${BACK}${title}
    <div class="tb-actions">
      ${ch || inCall ? '' : action(g ? 'gcall' : 'call', 'phone', live ? 'Присоединиться к звонку' : 'Голосовой звонок', g?.id ?? p?.id, live ? 'live' : '')}
      <div id="chat-menu" class="tb-secondary" aria-label="Действия с беседой">
        ${!ch ? action('party', 'music', 'Смотреть и слушать вместе', undefined, P.conv === key ? 'on' : '') : ''}
        ${g && (g.perms?.add_members !== false || isGroupAdmin(g)) ? action('gadd', 'addFriend', 'Добавить друзей', g.id) : ''}
        ${g && isGroupAdmin(g) ? action('gsettings', 'gear', 'Настройки группы', g.id) : ''}
        ${p ? action('gnew', 'addFriend', 'Создать группу', p.id) : ''}
        ${members ? action('threads', 'thread', 'Ветки') : ''}
        ${action('pins', 'pin', 'Закреплённые сообщения')}
        ${action('mute', muted ? 'bellOff' : 'bell', muted ? 'Уведомления отключены' : 'Уведомления', undefined, muted ? 'on' : '')}
        ${action('inbox', 'inbox', 'Входящие и закладки')}
      </div>
      ${action('profile', members ? 'friends' : 'account', (S.showProfile ? 'Скрыть ' : 'Показать ') + profile, undefined, S.showProfile ? 'on' : '')}
      <span class="tb-search-host" id="tb-search-host"></span>
      ${action('chat-search', 'search', 'Поиск сообщений')}
      <button class="tb-btn" data-act="chat-menu" aria-controls="chat-menu" aria-expanded="false" title="Ещё" aria-label="Ещё">${ic('more', 22)}</button>
    </div>`;
  // Presence and read updates must not tear down a focused search or an open menu.
  if (lastHeader !== html || bar.dataset.chat !== key || !bar.querySelector('#tb-search-host')) {
    if (openMenu && bar.contains(openMenu.menu)) closeMenu();
    const oldInput = bar.querySelector<HTMLInputElement>('.srch-input');
    const refocus = bar.dataset.chat === key && oldInput === document.activeElement;
    bar.innerHTML = html;
    lastHeader = html;
    bar.dataset.chat = key;
    search?.mount($('#tb-search-host'), $('.main > .body'));
    if (refocus) oldInput?.focus({ preventScroll: true });
  }
  if (ch) srv?.renderChannelHeader($('#tb-ch-host'));
}
let lastHeader = '';

const MAX_FILE = 500 * 1024 * 1024; // как на сервере
type Conv = NonNullable<ReturnType<typeof conv>>;
const fsize = (n: number) =>
  n < 1024 ? `${n} Б` : n < 1048576 ? `${(n / 1024).toFixed(1)} КБ` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} МБ` : `${(n / 1073741824).toFixed(2)} ГБ`;
const IMG_RE = /^image\/(png|jpeg|gif|webp|avif|bmp)$/;
const VID_RE = /^video\/(mp4|webm|ogg)$/;

// ---------- полочка предпросмотра прикрепляемых файлов ----------
interface StagedFile {
  id: number;
  file: File;
  url: string;
  isImg: boolean;
  isVid: boolean;
}
const stagedByChat = new Map<string, StagedFile[]>();
let stagedSeq = 0;

function clearAllStaged() {
  for (const files of stagedByChat.values()) for (const item of files) URL.revokeObjectURL(item.url);
  stagedByChat.clear();
}

function stageFiles(files: FileList | File[]) {
  const key = convKey();
  if (!key || !document.getElementById('attach')) return toast('Вложения в этом чате недоступны');
  const stagedFiles = stagedByChat.get(key) ?? [];
  stagedByChat.set(key, stagedFiles);
  for (const f of [...files]) {
    if (!f.size) { toast(`«${f.name}» — пустой файл (папки отправить нельзя)`); continue; }
    if (f.size > MAX_FILE) { toast(`«${f.name}» больше ${MAX_FILE / 1048576} МБ`); continue; }
    const isImg = IMG_RE.test(f.type);
    const isVid = VID_RE.test(f.type);
    stagedFiles.push({
      id: ++stagedSeq,
      file: f,
      url: URL.createObjectURL(f),
      isImg,
      isVid,
    });
  }
  renderAttShelf();
}

function updateSendButton() {
  const btn = document.querySelector<HTMLButtonElement>('#send-btn');
  const input = document.querySelector<HTMLTextAreaElement>('#send textarea');
  const hasFiles = !!stagedByChat.get(convKey())?.length;
  if (btn && input) btn.disabled = hasFiles ? !document.getElementById('attach') : !input.value.trim();
}

function renderAttShelf() {
  const stagedFiles = stagedByChat.get(convKey()) ?? [];
  updateSendButton();
  const shelf = document.getElementById('attShelf');
  if (!shelf) return;
  if (!stagedFiles.length) {
    shelf.hidden = true;
    shelf.innerHTML = '';
    return;
  }
  shelf.hidden = false;
  if (!document.getElementById('attach')) {
    shelf.innerHTML = `<div class="staged-blocked" role="status"><span>Вложения отключены · ${stagedFiles.length} шт.</span><button type="button" class="btn sec sm">Убрать файлы</button></div>`;
    shelf.querySelector('button')!.onclick = () => {
      for (const item of stagedFiles) URL.revokeObjectURL(item.url);
      stagedByChat.delete(convKey());
      renderAttShelf();
    };
    return;
  }
  shelf.innerHTML = stagedFiles.map((s) => {
    let previewHtml = '';
    if (s.isImg) {
      previewHtml = `<img src="${s.url}" alt="${esc(s.file.name)}">`;
    } else if (s.isVid) {
      previewHtml = `<video src="${s.url}#t=0.1" preload="metadata" muted playsinline></video><span class="att-card-badge">${ic('play', 12)}</span>`;
    } else {
      previewHtml = `<div class="att-card-file-ic">${ic('file', 28)}</div>`;
    }
    return `
      <div class="att-card" data-sid="${s.id}">
        <div class="att-card-media">${previewHtml}</div>
        <button type="button" class="att-card-del" data-del-staged="${s.id}" title="Убрать файл" aria-label="Убрать ${esc(s.file.name)}">${ic('close', 14)}</button>
        <span class="att-card-name" title="${esc(s.file.name)}">${esc(s.file.name)}</span>
        <span class="att-card-size">${fsize(s.file.size)}</span>
      </div>`;
  }).join('');

  shelf.querySelectorAll<HTMLElement>('[data-del-staged]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = Number(btn.dataset.delStaged);
      const idx = stagedFiles.findIndex((x) => x.id === id);
      if (idx >= 0) {
        try { URL.revokeObjectURL(stagedFiles[idx].url); } catch {}
        stagedFiles.splice(idx, 1);
        renderAttShelf();
      }
    };
  });
}

const composerHint = (c: Conv) => c.to.channel ? 'Сообщение в ' + c.name : 'Сообщение';
const enterSends = () => (store.get('enterSends') ?? (ANDROID || matchMedia('(pointer: coarse)').matches ? '0' : '1')) === '1';

const typingUsers = new Map<string, Map<number, number>>();
let typingConv: Conv | null = null, typingSent = 0, typingTimer = 0;
function stopTyping() {
  clearTimeout(typingTimer);
  if (typingConv) wsSend({ type: 'typing', ...typingConv.to, active: false });
  typingConv = null;
  typingSent = 0;
}
function sendTyping(c: Conv, text: string) {
  if (!text.trim()) return stopTyping();
  if (typingConv?.key !== c.key) stopTyping();
  typingConv = c;
  if (Date.now() - typingSent >= 2000) {
    wsSend({ type: 'typing', ...c.to, active: true });
    typingSent = Date.now();
  }
  clearTimeout(typingTimer);
  typingTimer = window.setTimeout(stopTyping, 3000);
}
function renderTyping() {
  const el = document.getElementById('typing');
  if (!el) return;
  const key = convKey(), users = typingUsers.get(key);
  const names: string[] = [];
  for (const [id, expires] of users || []) {
    const u = userById(id);
    const allowed = key.startsWith('g') ? group(Number(key.slice(1)))?.members.some((m) => m.id === id) : S.peer?.id === id;
    if (expires <= Date.now() || !allowed) users!.delete(id);
    else if (u && id !== S.me?.id) names.push(esc(uname(u)));
  }
  const signature = names.join('\n');
  if (el.dataset.names === signature) return;
  el.dataset.names = signature;
  el.innerHTML = names.length ? `<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>${names.length === 1 ? `<b>${names[0]}</b> печатает…` : names.length <= 3 ? `<b>${names.join(', ')}</b> печатают…` : 'Несколько пользователей печатают…'}</span>` : '';
}
setInterval(() => {
  for (const [key, users] of typingUsers) {
    for (const [id, expires] of users) if (expires <= Date.now()) users.delete(id);
    if (!users.size) typingUsers.delete(key);
  }
  renderTyping();
  const remaining = document.getElementById('mute-remaining');
  if (remaining && S.gid) {
    const g = group(S.gid);
    if (g && isGroupMuted(g)) remaining.textContent = groupMuteRemaining(g);
    else if (g) renderChat();
  }
}, 1000);
window.addEventListener('blur', stopTyping);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopTyping(); });

// Presence preview requires no media connection: everyone in this conversation can see it.
function renderCallPreview() {
  const el = document.getElementById('call-preview'), c = conv();
  if (!el || !c) return;
  const ids = c.to.channel ? [] : c.to.group ? group(Number(c.to.group))?.call || [] : directCalls.get(Number(c.to.peer)) || [];
  el.hidden = !ids.length || (C.state !== 'idle' && callKey() === c.key);
  if (el.hidden) { el.innerHTML = ''; return; }
  const users = ids.map((id) => userById(id)).filter((u): u is User => !!u);
  el.innerHTML = `<div class="call-preview-head"><span>${ic('volume', 18)} В голосовом звонке · ${ids.length}</span>
    <button class="btn" data-act="${c.to.group ? 'gcall' : 'call'}" data-id="${c.to.group || c.to.peer}" ${C.state !== 'idle' ? 'disabled title="Сначала выйдите из текущего звонка"' : ''}>Присоединиться к звонку</button></div>
    <div class="call-preview-users">${users.map((u) => `<button class="call-preview-user" data-act="user" data-id="${u.id}">
      <span class="t-bg" style="${bannerStyle(u)}"></span>${avatar(u, 64)}<span class="call-preview-name">${esc(uname(u))}</span></button>`).join('')}</div>`;
}

function bindMessageHistory(box: HTMLElement, c: Conv) {
  bindMessageTools(box);
  bindMarkdownInteractions(box, {
    onMentionClick: (username) => {
      const lower = username.toLowerCase();
      const all: User[] = [
        ...(S.me ? [S.me] : []),
        ...S.friends.friends,
        ...S.groups.flatMap((g) => g.members),
        ...((srv?.getServers().flatMap((s) => s.members || []) || []) as User[]),
      ];
      const u = all.find((x) => x.username.toLowerCase() === lower || uname(x).toLowerCase() === lower);
      if (u) {
        const anchor = box.querySelector<HTMLElement>(`[data-md-mention="${username}"]`) || box;
        if (u.id === S.me?.id) openSelfPop(anchor);
        else openUserPop(u.id, anchor);
      }
    },
    onChannelClick: (channelId) => {
      for (const s of srv?.getServers() || []) {
        const ch = s.channels.find((x) => x.id === channelId || x.name.toLowerCase() === channelId.toLowerCase());
        if (ch) {
          if (ch.type === 'voice') void startVoiceChannelCall(s, ch);
          else void srv?.selectServer(s.id, ch.id);
          return;
        }
      }
    },
  });
  if (reactions) detachRx = reactions.bindReactions(box);
  if (chatUx) detachJump = chatUx.attachJumpToPresent(box);
  bindHistoryScroll(box, c);
}

function renderChat() {
  closeMenu();
  stopTyping();
  stopComposerTools();
  streamResize.disconnect();
  detachJump?.(); detachJump = null;
  detachAc?.(); detachAc = null;
  detachRx?.(); detachRx = null;
  syncCallBox();
  const c = conv();
  if (!c) return renderHome();
  renderTop();
  const g = S.gid ? group(S.gid) : undefined;
  const muted = g && isGroupMuted(g);
  const cantSend = S.channelId ? !canChannel('SEND_MESSAGES') : g && !canWriteGroup(g);
  const cantMedia = g && g.perms?.send_media === false && !isGroupAdmin(g);
  tp?.refreshPermissions();

  if (muted || cantSend) {
    $('#chat').innerHTML = `
      <div id="pinbar" class="pin-bar" hidden></div>
      <div id="msgs"></div>
      <div class="composer-wrap">
        <div class="composer composer-blocked">
          <span class="cb-ic">${ic(muted ? 'mute' : 'shield', 22)}</span>
          <div class="cb-txt">
            <b>${muted ? 'Вы временно не можете писать в группе' : S.channelId ? 'Канал только для чтения' : 'Группа только для чтения'}</b>
            <span>${muted ? `До снятия ограничения осталось <span id="mute-remaining">${groupMuteRemaining(g)}</span>` : 'Чтобы отправлять сообщения, обратитесь к администратору.'}</span>
          </div>
        </div>
      </div>`;
    const box = $('#msgs');
    bindMessageHistory(box, c);
    renderPinBar();
    renderMessages({ scroll: 'bottom' });
    renderProfile();
    return;
  }

  $('#chat').innerHTML = `
    <div id="pinbar" class="pin-bar" hidden></div>
    <div id="call-preview" class="call-preview" hidden></div>
    <div id="msgs"></div>
    <form id="send"><div class="ac" hidden></div>
      <div id="reply-bar" class="reply-bar" hidden></div>
      <div id="voice-status" class="voice-status" hidden></div>
      <div id="typing" class="typing-status" role="status" aria-live="polite"></div>
      <div id="attShelf" class="att-shelf" hidden></div>
      <div class="composer">
        <button type="button" class="ibtn" id="composer-more" data-act="composer-menu" aria-expanded="false" aria-controls="composer-menu" title="Прикрепить или создать" aria-label="Прикрепить или создать">${ic('add', 23)}</button>
        <div class="composer-menu" id="composer-menu">
          ${cantMedia ? '' : `<button type="button" id="attach">${ic('attach')}Фото или файл</button>`}
          <button type="button" id="poll-btn">${ic('poll')}Создать опрос</button>
          ${cantMedia ? '' : `<button type="button" data-compose="sticker-btn">${ic('sticker')}Мои стикеры</button>
          <button type="button" data-compose="gifbtn">${ic('image')}Гифки</button>
          <button type="button" data-compose="voice-btn">${ic('mic')}Голосовое сообщение</button>`}
          <button type="button" data-act="apps">${ic('apps')}Приложения</button>
        </div>
        <input type="file" id="attfile" multiple hidden>
        <textarea rows="1" maxlength="4000" aria-label="Сообщение" enterkeyhint="${enterSends() ? 'send' : 'enter'}" placeholder="${esc(composerHint(c))}"></textarea>
        <button type="button" class="ibtn" id="sticker-btn" title="Мои стикеры" aria-label="Мои стикеры" ${cantMedia ? 'hidden' : ''}>${ic('sticker', 21)}</button>
        <button type="button" class="gif-btn" id="gifbtn" title="Гифки" aria-label="Гифки" ${cantMedia ? 'hidden' : ''}><span>GIF</span></button>
        <button type="button" class="ibtn" id="emobtn" title="Выбрать эмодзи" aria-label="Выбрать эмодзи">${ic('smile', 22)}</button>
        <button type="button" class="ibtn" id="voice-btn" title="Записать голосовое" aria-label="Записать голосовое" ${cantMedia ? 'hidden' : ''}>${ic('mic', 21)}</button>
        <button type="submit" id="send-btn" title="Отправить" aria-label="Отправить" disabled>${ic('send', 19)}</button>
      </div></form>`;
  const ta = $<HTMLTextAreaElement>('#send textarea');
  const pick = $<HTMLInputElement>('#attfile');
  const attachBtn = document.getElementById('attach');
  if (attachBtn) attachBtn.onclick = () => pick.click();
  $('#composer-menu').addEventListener('click', e => {
    const button = (e.target as HTMLElement).closest('button');
    if (!button) return;
    closeMenu();
    if (button.dataset.compose) document.getElementById(button.dataset.compose)?.click();
  });
  const pollBtn = document.getElementById('poll-btn');
  if (pollBtn) {
    pollBtn.onclick = () => {
      const target = S.channelId ? { channel: S.channelId } : S.gid ? { group: String(S.gid) } : S.peer ? { peer: String(S.peer.id) } : {};
      tp?.openPollComposer(target);
    };
  }
  bindEmoji(ta, $('#emobtn'), $('#send .ac'));
  $('#gifbtn').onclick = () => openGifPicker($('#gifbtn').offsetWidth ? $('#gifbtn') : $('#composer-more'), c);
  pick.onchange = () => { if (pick.files?.length) stageFiles(pick.files); pick.value = ''; ta.focus(); };
  // вставка из буфера обмена: скриншоты и скопированные в проводнике файлы
  ta.onpaste = (e) => {
    const files = e.clipboardData?.files;
    if (files?.length) { e.preventDefault(); stageFiles(files); }
  };
  const box = $('#msgs');
  bindMessageHistory(box, c);
  bindComposerTools(c);
  if (chatUx) detachAc = chatUx.attachComposerAutocomplete(ta);
  const grow = () => {
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 300) + 'px';
    updateSendButton();
  };
  const savedDraft = S.drafts.get(c.key);
  if (savedDraft) { ta.value = savedDraft; grow(); }
  const send = async () => {
    const text = replaceCodes(ta.value.trim());
    const stagedFiles = stagedByChat.get(c.key) ?? [];
    if (!text && !stagedFiles.length) return;
    if (cantMedia && stagedFiles.length) return toast('Уберите вложения, чтобы отправить текст');
    stopTyping();
    if (/^\/app(?:\s|$)/.test(text)) {
      const slug = appCommand(text);
      if (!slug) { await openApps(); return; }
      try {
        const a = await api('/api/apps/info?id=' + encodeURIComponent(slug));
        if (!a.published) return toast('Сначала опубликуй приложение в «Мои приложения»');
      } catch (err) { toast((err as Error).message); return; }
    }
    if (!ta.isConnected || c.key !== convKey()) return;
    const filesToSend = [...stagedFiles];
    const reply=replyId(c.key);
    stagedByChat.delete(c.key);
    renderAttShelf();
    outbox.draft(c.key, '');
    if (!filesToSend.length) {
      if (text) {
        ta.value = '';
        grow();
        noteUsed(text);
        outbox.add(c, text, reply);
        if (reply) clearReply(c.key);
      }
      return;
    }

    if (text) {
      ta.value = '';
      grow();
      noteUsed(text);
    }

    const isAlbumPhoto = (s: StagedFile) => s.isImg && s.file.type !== 'image/gif';
    const batches: { items: StagedFile[]; album: string | null }[] = [];
    for (const s of filesToSend) {
      const lastBatch = batches[batches.length - 1];
      if (isAlbumPhoto(s) && lastBatch && lastBatch.items.every(isAlbumPhoto) && lastBatch.items.length < 10) {
        lastBatch.items.push(s);
      } else {
        batches.push({ items: [s], album: null });
      }
    }
    for (const b of batches) {
      if (b.items.length >= 2 && b.items.every(isAlbumPhoto)) {
        b.album = 'a_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      }
    }

    let pendingText = text;
    if (pendingText && encodeURIComponent(pendingText).length > 2500) {
      outbox.add(c, pendingText, reply);
      if (reply) clearReply(c.key);
      pendingText = '';
    }

    if (reply) clearReply(c.key);
    for (const b of batches) {
      for (const s of b.items) {
        const cap = pendingText;
        pendingText = '';
        uploadFile(c, s.file, { reply, album: b.album || undefined, text: cap || undefined });
        try { URL.revokeObjectURL(s.url); } catch {}
      }
    }
  };
  $<HTMLFormElement>('#send').onsubmit = e => { e.preventDefault(); void send(); };
  $('#send-btn').onpointerdown = e => e.preventDefault();
  ta.addEventListener('input', () => { outbox.draft(c.key, ta.value); grow(); sendTyping(c, ta.value); });
  ta.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return; // Enter выбрал подсказку эмодзи/упоминания
    if (e.key === 'ArrowUp' && !ta.value.trim() && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      if (msgEditPin?.editLastOwnMessage()) { e.preventDefault(); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (enterSends() || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void send();
    }
  });
  renderAttShelf();
  renderPinBar();
  if (!narrow.matches && !matchMedia('(pointer: coarse)').matches) ta.focus({ preventScroll: true });
  renderMessages({ scroll: 'bottom' });
  renderProfile();
  renderCallPreview();
  renderTyping();
}

// ---------- эмодзи в поле ввода ----------
// кнопка как в Discord: серая, при наведении цветная и каждый раз новая рожица
const EMO_BTN = ['😀', '😁', '😆', '😅', '🤣', '😊', '😇', '🙂', '😉', '😍', '🥰', '😋', '😛', '🤪', '🤓', '😎', '🥳', '😏', '🤗', '🤔', '😮', '😳', '🥺', '😢', '😭', '😤', '😡', '🤯', '😱', '🤠'];

// Вставка в поле ввода на место курсора (с пробелом, если вплотную к тексту)
function insertText(ta: HTMLTextAreaElement | HTMLInputElement, text: string, from = ta.selectionStart ?? ta.value.length, to = ta.selectionEnd ?? from) {
  const before = ta.value.slice(0, from);
  const add = (before && !/\s$/.test(before) && ta instanceof HTMLTextAreaElement ? ' ' : '') + text;
  if (ta.maxLength > 0 && ta.value.length - (to - from) + add.length > ta.maxLength) return;
  ta.value = before + add + ta.value.slice(to);
  const pos = from + add.length;
  ta.setSelectionRange(pos, pos);
  ta.dispatchEvent(new Event('input'));
  ta.focus();
}

// Кнопка выбора эмодзи у поля и подсказки «:код» (ac — список подсказок; без него — только кнопка)
function bindEmoji(ta: HTMLTextAreaElement | HTMLInputElement, btn: HTMLElement, ac?: HTMLElement) {
  const emoji = btn.querySelector('.emo');
  if (emoji) btn.onmouseenter = () => { emoji.textContent = EMO_BTN[Math.floor(Math.random() * EMO_BTN.length)]; };
  btn.onclick = () => openEmojiPicker(btn, (u) => insertText(ta, u));
  if (!ac) return;
  const el: HTMLElement = ta; // у объединения типов addEventListener не знает KeyboardEvent
  let items: { u: string; name: string }[] = [];
  let sel = 0;
  let start = 0; // где начинается «:код»
  const hide = () => { ac.hidden = true; items = []; };
  const draw = () => {
    ac.innerHTML = `<h5>Эмодзи, совпадающие с <b>:${esc(ta.value.slice(start + 1, ta.selectionStart ?? 0))}</b></h5>` + items.map((it, i) =>
      `<div class="ac-row ${i === sel ? 'sel' : ''}" data-i="${i}"><span class="emo">${it.u}</span><span>:${esc(it.name)}:</span></div>`).join('');
  };
  const choose = (i: number) => {
    const it = items[i];
    if (!it) return;
    hide();
    insertText(ta, it.u + ' ', start, ta.selectionStart ?? start);
  };
  el.addEventListener('input', async () => {
    const pos = ta.selectionStart ?? 0;
    const m = /(^|\s):([\p{L}\d_+-]{2,})$/u.exec(ta.value.slice(0, pos));
    if (!m) return hide();
    await loadEmoji();
    if ((ta.selectionStart ?? 0) !== pos) return; // пока грузили данные, набрали дальше
    start = pos - m[2].length - 1;
    items = suggest(m[2]);
    sel = 0;
    if (!items.length) return hide();
    ac.hidden = false;
    draw();
  });
  el.addEventListener('keydown', (e) => {
    if (ac.hidden || !items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      draw();
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      choose(sel);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      hide();
    }
  });
  el.addEventListener('blur', () => setTimeout(hide, 150));
  ac.onmousedown = (e) => {
    e.preventDefault(); // не теряем фокус поля
    const row = (e.target as HTMLElement).closest<HTMLElement>('.ac-row');
    if (row) choose(Number(row.dataset.i));
  };
}

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const timeStamp = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' });
function stamp(t: number) {
  const hm = timeStamp.format(t);
  if (sameDay(t, Date.now())) return 'сегодня в ' + hm;
  if (sameDay(t, Date.now() - 864e5)) return 'вчера в ' + hm;
  return new Date(t).toLocaleDateString('ru') + ' ' + hm;
}

// токен в ссылке: <img> и <video> не умеют слать заголовок Authorization
const fileUrl = (f: Att, dl = false) => `${S.server}/api/files/${f.id}?${dl ? 'dl=1&' : ''}token=${encodeURIComponent(S.token)}`;

// Превью не больше 520×350, с заранее известным размером (лента не дёргается при загрузке)
function mediaBox(f: Att) {
  if (!f.w || !f.h) return 'max-width:520px;max-height:350px';
  const k = Math.min(1, 520 / f.w, 350 / f.h);
  return `width:${Math.max(1, Math.round(f.w * k))}px;aspect-ratio:${f.w}/${f.h}`;
}

function renderAtt(f: Att) {
  const dl = `href="${esc(fileUrl(f, true))}" data-act="dl" data-name="${esc(f.name)}"`;
  if(f.media==='sticker')return `<div class="chat-sticker" data-act="view" data-fid="${f.id}"><img data-fid="${f.id}" src="${esc(fileUrl(f))}" alt="${esc(f.name)}" draggable="false"></div>`;
  if(f.media==='voice')return `<div class="voice-message"><span>${ic('mic',18)} Голосовое сообщение</span>${audioPlayer(f.id,fileUrl(f),'Голосовое сообщение',f.duration||0)}</div>`;
  if (IMG_RE.test(f.type))
    return `<div class="att-media img" style="${mediaBox(f)}" data-act="view" data-fid="${f.id}" title="${esc(f.name)}"><img data-fid="${f.id}" src="${esc(fileUrl(f))}" alt="${esc(f.name)}" draggable="false">${
      f.type === 'image/gif' ? gifStar(f) : ''}</div>`;
  if (VID_RE.test(f.type))
    return `<div class="att-media" style="${mediaBox(f)}"><video data-fid="${f.id}" src="${esc(fileUrl(f))}" controls preload="metadata" onerror="this.parentElement.classList.add('bad')"></video>
        <div class="vid-bad">${ic('play', 30)}<span>Это видео не воспроизводится внутри Startrack</span>${tauri ? `<button class="btn sm" data-act="vidopen" data-name="${esc(f.name)}">Открыть в плеере</button>` : ''}</div></div>
      <div class="att-cap"><a ${dl}>${esc(f.name)}</a><span>${fsize(f.size)}</span><button class="btn sm sec" data-act="together" data-src="vi" data-id="f:${f.id}" data-title="${esc(f.name)}">Смотреть вместе</button></div>`;
  const audio = f.type.startsWith('audio/');
  return `
    <div class="att ${audio ? 'audio' : ''}">
      <span class="att-ic">${ic(audio ? 'music' : 'file', 30)}</span>
      <div class="att-n"><a ${dl} title="${esc(f.name)}">${esc(f.name)}</a><span>${fsize(f.size)}</span></div>
      <a class="att-dl" ${dl} title="Скачать">${ic('download', 22)}</a>
      ${audio ? `${audioPlayer(f.id, fileUrl(f), f.name)}
        <button class="btn sm sec att-tog" data-act="together" data-src="au" data-id="f:${f.id}" data-title="${esc(f.name.replace(/\.[^.]+$/, ''))}">${ic('friends', 16)}Слушать вместе</button>` : ''}
    </div>`;
}

// ---------- гифки ----------
const gifUrl = (hash: string) => `${S.server}/api/gifs/${hash}.gif`;
const isFavGif = (hash?: string | null) => !!hash && S.gifs.some((g) => g.hash === hash);
// звёздочка на гифке в чате, как в Discord: добавить в избранное или убрать
function gifStar(f: Att) {
  const on = isFavGif(f.gif);
  return `<button class="gif-fav ${on ? 'on' : ''}" data-act="gfav" data-fid="${f.id}" title="${on ? 'Убрать из избранного' : 'Добавить в избранное'}">${ic(on ? 'star' : 'starOutline', 20)}</button>`;
}
const attById = (id: string) => [...S.msgs.values()].flat().find((m) => m.file?.id === id)?.file;
function syncGifStars() {
  document.querySelectorAll<HTMLElement>('.gif-fav[data-fid]').forEach((b) => {
    const f = attById(b.dataset.fid!);
    if (f) b.outerHTML = gifStar(f);
  });
}
async function loadGifs() {
  try { S.gifs = await api('/api/gifs'); syncGifStars(); } catch {}
}
async function toggleFavGif(fid: string) {
  const f = attById(fid);
  if (!f) return;
  try {
    if (isFavGif(f.gif)) {
      S.gifs = await api('/api/gifs/unfav', { hash: f.gif });
      toast('Гифка убрана из избранного');
    } else {
      const r = await api('/api/gifs/fav', { file: fid });
      for (const m of [...S.msgs.values()].flat()) if (m.file?.id === fid) m.file.gif = r.hash;
      S.gifs = r.gifs;
      toast('Гифка в избранном — она в окне «GIF» у поля ввода');
    }
  } catch (err) { toast((err as Error).message); }
  syncGifStars();
  drawGifPicker?.();
}

// Своя гифка с компьютера — сразу в избранное
async function uploadFavGif(file: File) {
  if (file.type !== 'image/gif') return toast(`«${file.name}» — не GIF`);
  if (file.size > 25 * 1048576) return toast(`«${file.name}» больше 25 МБ`);
  const dims = await mediaSize(file);
  let r: Response;
  try {
    r = await fetch(`${S.server}/api/gifs/upload${dims ? `?w=${dims[0]}&h=${dims[1]}` : ''}`, {
      method: 'POST', body: file, signal: AbortSignal.timeout(180000),
      headers: { Authorization: 'Bearer ' + S.token, 'Content-Type': 'image/gif' },
    });
  } catch { return toast(`Не удалось загрузить «${file.name}»: нет связи с сервером`); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) return toast(data.error || 'Не удалось загрузить гифку: HTTP ' + r.status);
  S.gifs = data;
  syncGifStars();
}

// Окно гифок над полем ввода: избранное и загрузка своих
let drawGifPicker: (() => void) | null = null;
function closeGifPicker() {
  document.querySelector('.gif-pop')?.remove();
  drawGifPicker = null;
}
function openGifPicker(btn: HTMLElement, c: Conv) {
  if (document.querySelector('.gif-pop')) return closeGifPicker();
  closePicker();
  const el = document.createElement('div');
  el.className = 'gif-pop';
  let busy = 0; // сколько гифок сейчас загружается
  const draw = (drawGifPicker = () => {
    el.innerHTML = `
      <div class="gp-top"><b>Избранные гифки</b><span class="grow"></span>
        ${busy ? '<span class="spin"></span>' : ''}<button class="btn sm" data-g="up">${ic('upload', 16)}Загрузить GIF</button>
        <input type="file" accept="image/gif" multiple hidden></div>
      <div class="gp-list">${S.gifs.length ? `<div class="gp-cols">${S.gifs.map((g) => `
        <div class="gp-g" data-h="${g.hash}" title="Отправить" style="aspect-ratio:${g.w && g.h ? `${g.w}/${g.h}` : '1'}">
          <img src="${esc(gifUrl(g.hash))}" loading="lazy" alt="" draggable="false">
          <button class="gif-fav on" data-unfav="${g.hash}" title="Убрать из избранного">${ic('star', 18)}</button></div>`).join('')}</div>`
        : `<div class="gp-empty">${ic('starOutline', 48)}<p>Нажмите ☆ на гифке в чате, чтобы сохранить её здесь, или загрузите свою.</p></div>`}</div>`;
  });
  draw();
  document.body.append(el);
  const r = btn.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, r.right - el.offsetWidth + 8)) + 'px';
  el.style.top = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, r.top - el.offsetHeight - 12)) + 'px';
  el.onclick = async (e) => {
    const t = e.target as HTMLElement;
    const un = t.closest<HTMLElement>('[data-unfav]');
    if (un) {
      try { S.gifs = await api('/api/gifs/unfav', { hash: un.dataset.unfav }); } catch (err) { toast((err as Error).message); }
      syncGifStars();
      return drawGifPicker?.();
    }
    if (t.closest('[data-g="up"]')) return $<HTMLInputElement>('input[type=file]', el).click();
    const g = t.closest<HTMLElement>('.gp-g');
    if (!g) return;
    closeGifPicker();
    try {
      const reply = replyId(c.key);
      receiveSent(c, await api('/api/gifs/send', { ...c.to, hash: g.dataset.h, reply }));
      if (replyId(c.key) === reply) clearReply(c.key);
    } catch (err) { toast((err as Error).message); }
  };
  el.onchange = async (e) => {
    const inp = e.target as HTMLInputElement;
    const files = [...(inp.files || [])];
    busy += files.length;
    drawGifPicker?.();
    for (const f of files) { await uploadFavGif(f); busy--; drawGifPicker?.(); }
  };
  // с другого устройства могли что-то добавить
  api('/api/gifs').then((list) => { S.gifs = list; drawGifPicker?.(); }, () => {});
}

// Ссылка на картинку (в том числе на страницу гифки GIPHY) — показываем саму картинку, как в Discord
function imageLink(text: string) {
  const t = text.trim();
  const giphy = /^https?:\/\/(?:www\.)?giphy\.com\/gifs\/(?:[\w-]*-)?([a-zA-Z0-9]{8,})\/?$/.exec(t);
  if (giphy) return `https://media.giphy.com/media/${giphy[1]}/giphy.gif`;
  return /^https?:\/\/[^\s<>"']+\.(gif|png|jpe?g|webp)(\?[^\s<>"']*)?$/i.test(t) ? t : '';
}

// Ссылки http:// и https:// превращаем в кликабельные <a> с открытием в браузере
function linkify(html: string): string {
  return html.replace(/\bhttps?:\/\/[^\s<>'"`]+/gi, (raw) => {
    let url = raw;
    let trail = '';
    while (/[.,:;!?)*\]»]$/.test(url)) {
      if (url.endsWith(')') && (url.match(/\(/g) || []).length >= (url.match(/\)/g) || []).length) {
        break;
      }
      trail = url.slice(-1) + trail;
      url = url.slice(0, -1);
    }
    const href = url.replace(/&amp;/g, '&');
    return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="chat-link">${url}</a>${trail}`;
  });
}

function renderUpload(item: Pending) {
  const { file, sent } = item.attachment!;
  const pct = Math.min(100, 100 * sent / file.size);
  const label = item.state === 'failed' ? item.error : item.state === 'waiting'
    ? (navigator.onLine ? 'В очереди' : 'Ожидает подключения')
    : sent >= file.size ? 'Обработка…' : fsize(sent) + ' из ' + fsize(file.size);
  return `<div class="pending-msg file-transfer ${item.state}" data-up="${item.id}">
    ${item.text ? `<p>${esc(item.text)}</p>` : ''}
    <div class="upload-name">${ic('file', 17)}<b>${esc(file.name)}</b></div>
    ${item.state === 'sending' ? `<div class="up-bar"><i style="width:${pct}%"></i></div>` : ''}
    <div role="status"><span class="up-txt">${esc(label || '')}</span>
      ${item.state === 'failed' ? `<button data-act="retry-send" data-pending="${item.id}">Повторить</button>` : ''}
      <button data-act="discard-send" data-pending="${item.id}">${item.state === 'failed' ? 'Убрать' : 'Отменить'}</button>
    </div>
  </div>`;
}

function pendingMarkup(key: string) {
  return outbox.list(key).map(item => {
    if (item.attachment) return renderUpload(item);
    const label = item.state === 'failed' ? item.error : item.state === 'waiting' ? (navigator.onLine && socket.connected ? 'В очереди' : 'Ожидает подключения') : 'Отправка…';
    return `<div class="pending-msg ${item.state}" role="status">
      <p>${esc(item.text)}</p><div><span>${esc(label || '')}</span>
      ${item.state === 'failed' ? `<button data-act="retry-send" data-pending="${item.id}">Повторить</button>` : ''}
      ${item.state !== 'sending' ? `<button data-act="discard-send" data-pending="${item.id}">Убрать</button>` : ''}</div>
    </div>`;
  }).join('');
}

function refreshPending(key: string) {
  const box = document.getElementById('msgs');
  if (!box || convKey() !== key) return;
  const markup = pendingMarkup(key);
  const previous = box.querySelectorAll(':scope > .pending-msg');
  if (!previous.length && !markup) return;
  previous.forEach(el => el.remove());
  if (markup) box.insertAdjacentHTML('beforeend', markup);
  if (msgStick) box.scrollTop = box.scrollHeight;
}

let msgStick = true; // лента прокручена до конца — новые сообщения держим в поле зрения
let unreadMarker: { key: string; after: number; through: number } | null = null;
const streamResize = new ResizeObserver(entries => {
  for (const { target } of entries) {
    if (!target.isConnected || !target.clientHeight) continue;
    if (target instanceof HTMLTextAreaElement) {
      if (target === document.activeElement && target.selectionStart === target.value.length) {
        target.scrollTop = target.scrollHeight;
      }
    } else if (msgStick) target.scrollTop = target.scrollHeight;
  }
});
function bindHistoryScroll(box: HTMLElement, c: Conv) {
  streamResize.disconnect();
  streamResize.observe(box);
  const input = document.querySelector('#send textarea');
  if (input) streamResize.observe(input);
  box.onscroll = () => {
    msgStick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    if (box.scrollTop < 100 && hasOlder(c.key)) void loadOlderMsgs(c);
  };
  box.addEventListener('load', () => { if (msgStick) box.scrollTop = box.scrollHeight; }, true);
}
// Системное сообщение группы: «X добавил(а) Y в группу» и т.п.
function renderSys(m: Msg, who: string) {
  const b = (s: string) => `<b>${esc(s)}</b>`;
  let icon: keyof typeof ICON = 'arrowIn';
  let cls = 'in';
  let text = '';
  switch (m.kind) {
    case 'create':
      icon = 'arrowIn'; cls = 'in';
      text = m.sender === S.me?.id ? 'Вы создали группу' : `Создатель группы — ${b(who)}`;
      break;
    case 'add':
      icon = 'arrowIn'; cls = 'in'; text = `${b(who)} добавил(а) ${b(m.text)} в группу.`; break;
    case 'leave':
      icon = 'arrowOut'; cls = 'out'; text = `${b(m.text)} больше не в группе`; break;
    case 'kick':
      icon = 'arrowOut'; cls = 'out'; text = `${b(who)} исключил(а) ${b(m.text)} из группы.`; break;
    case 'ban': {
      const [target, reason] = (m.text || '').split(':');
      icon = 'ban'; cls = 'out';
      text = `${b(who)} заблокировал(а) ${b(target || m.text)} в группе${reason ? ` (причина: ${esc(reason)})` : ''}.`;
      break;
    }
    case 'unban':
      icon = 'check'; cls = 'in'; text = `${b(who)} разблокировал(а) ${b(m.text)} в группе.`; break;
    case 'role': {
      const [target, role] = (m.text || '').split(':');
      icon = 'shield'; cls = 'in';
      text = role === 'admin'
        ? `${b(who)} назначил(а) ${b(target || m.text)} администратором группы.`
        : `${b(who)} снял(а) права администратора с ${b(target || m.text)}.`;
      break;
    }
    case 'tag': {
      const [target, tag] = (m.text || '').split(':');
      icon = 'tag'; cls = 'in';
      text = tag
        ? `${b(who)} установил(а) тег [${esc(tag)}] для ${b(target || m.text)}.`
        : `${b(who)} убрал(а) тег у ${b(target || m.text)}.`;
      break;
    }
    case 'mute': {
      const [target, dur] = (m.text || '').split(':');
      const durSec = Number(dur) || 0;
      const durStr = durSec >= 86400 ? `${Math.round(durSec / 86400)} дн.`
        : durSec >= 3600 ? `${Math.round(durSec / 3600)} ч.`
        : durSec >= 60 ? `${Math.round(durSec / 60)} мин.` : `${durSec} с.`;
      icon = 'mute'; cls = 'out';
      text = `${b(who)} ограничивает отправку сообщений для ${b(target || m.text)} на ${durStr}`;
      break;
    }
    case 'unmute': {
      const [target] = (m.text || '').split(':');
      icon = 'volume'; cls = 'in';
      text = `${b(who)} разрешает ${b(target || m.text)} снова писать в группе`;
      break;
    }
    case 'transfer':
      icon = 'crown'; cls = 'in'; text = `${b(who)} передал(а) права создателя группы ${b(m.text)}.`; break;
    case 'rename':
      icon = 'edit'; cls = ''; text = m.text ? `${b(who)} изменил(а) название группы: ${b(m.text)}` : `${b(who)} убрал(а) название группы.`; break;
    case 'call':
      icon = 'phone'; cls = 'in'; text = m.sender === S.me?.id ? 'Вы начали звонок' : `Звонок от ${b(who)}`; break;
    case 'pin': {
      const idx = (m.text || '').indexOf(':');
      const mid = idx > 0 ? Number(m.text.slice(0, idx)) : 0;
      const preview = idx > 0 ? m.text.slice(idx + 1).trim() : '';
      icon = 'pin'; cls = 'in';
      const jump = mid ? `<a class="sys-pin-link" data-act="jumpmsg" data-id="${mid}">сообщение${preview ? `: «${esc(preview)}»` : ''}</a>` : 'сообщение';
      text = `${b(who)} закрепил(а) ${jump}.`;
      break;
    }
    default:
      icon = 'gear'; cls = ''; text = `${b(who)} обновил(а) настройки группы.`; break;
  }
  return `<div class="msg sys"><span class="sys-ic ${cls}">${ic(icon, 18)}</span><p>${text} <time>${stamp(m.created)}</time></p></div>`;
}

const isAlbumPhotoMsg = (m: Msg) => !m.kind && !!m.file && IMG_RE.test(m.file.type) && m.file.type !== 'image/gif' && m.file.media !== 'sticker';

type RenderItem = { kind: 'sys'; m: Msg } | { kind: 'single'; m: Msg } | { kind: 'album'; items: Msg[] };

function groupMessagesForRender(msgsList: Msg[]): RenderItem[] {
  const out: RenderItem[] = [];
  for (const m of msgsList) {
    if (m.kind) { out.push({ kind: 'sys', m }); continue; }
    if (isAlbumPhotoMsg(m)) {
      const prev = out[out.length - 1];
      if (prev && prev.kind === 'album' && prev.items.length < 10) {
        const first = prev.items[0];
        const last = prev.items[prev.items.length - 1];
        const sameAlbum = !!m.album && !!first.album && m.album === first.album && m.sender === first.sender;
        const closeQuick = !m.album && !first.album && m.sender === last.sender && sameDay(last.created, m.created) && m.created - last.created <= 5000 && !m.text;
        if (sameAlbum || closeQuick) {
          prev.items.push(m);
          continue;
        }
      } else if (prev && prev.kind === 'single' && isAlbumPhotoMsg(prev.m)) {
        const first = prev.m;
        const sameAlbum = !!m.album && !!first.album && m.album === first.album && m.sender === first.sender;
        const closeQuick = !m.album && !first.album && m.sender === first.sender && sameDay(first.created, m.created) && m.created - first.created <= 5000 && !m.text;
        if (sameAlbum || closeQuick) {
          out[out.length - 1] = { kind: 'album', items: [first, m] };
          continue;
        }
      }
    }
    out.push({ kind: 'single', m });
  }
  return out;
}

function renderAlbumGrid(items: Msg[], g?: Group, meId = S.me!.id, receipt = '') {
  const n = items.length;
  const ids = items.map((x) => x.id).join(' ');
  const canPin = S.channelId ? canChannel('PIN_MESSAGES') : canPinMsg(g);
  const tiles = items.map((x) => {
    const f = x.file!;
    const canDel = x.sender === meId || (g && isGroupAdmin(g)) || (x.channel && canChannel('MANAGE_MESSAGES'));
    return `
      <div class="album-tile" data-act="view" data-fid="${f.id}" title="${esc(f.name)}">
        <img data-fid="${f.id}" src="${esc(fileUrl(f))}" alt="${esc(f.name)}" draggable="false">
        ${x.pinned_at ? `<span class="tile-pin" title="Закреплено">${ic('pin', 12)}</span>` : ''}
        ${canDel || canPin ? `<div class="tile-acts">
          ${canPin ? `<button class="tile-btn ${x.pinned_at ? 'on' : ''}" data-act="pinmsg" data-id="${x.id}" title="${x.pinned_at ? 'Открепить' : 'Закрепить это фото'}">${ic('pin', 13)}</button>` : ''}
          ${canDel ? `<button class="tile-btn del" data-act="delmsg" data-id="${x.id}" title="Удалить фото">${ic('trash', 13)}</button>` : ''}
        </div>` : ''}
      </div>`;
  }).join('');
  const captions = items.filter((x) => x.text).map((x) =>
    `<p${isJumbo(x.text) ? ' class="jumbo"' : ''}>${linkify(emojify(x.text))}</p>` + linkCards(x.text)
  ).join('');
  const grid = `<div class="att-album n-${n}" data-album-ids="${ids}">${tiles}</div>${captions}`;
  return receipt ? `<div class="msg-media-row"><div class="msg-media-content">${grid}</div>${receipt}</div>` : grid;
}

function renderMessages(opts: { scroll?: 'bottom' | 'auto' | 'preserve' | 'prepend' } = {}) {
  const box = document.getElementById('msgs');
  const c = conv();
  if (!box || !c) return;
  const scrollMode = opts.scroll ?? 'auto';
  const prevTop = box.scrollTop;
  const prevBottom = box.scrollHeight - box.scrollTop;
  const wasStick = msgStick;

  const me = S.me!;
  const p = S.peer;
  const g = S.gid ? group(S.gid) : undefined;
  const ch = S.channelId ? srv?.getActiveChannel() : null;
  if (!p && !g && !ch) return;
  const manageMessages = ch ? canChannel('MANAGE_MESSAGES') : !!(g && isGroupAdmin(g));
  const canReply = !!document.getElementById('send');
  const view = new HistoryView(box);
  const history = S.msgs.get(c.key) || [];
  const msgsList = history.length > visibleHistory ? history.slice(-visibleHistory) : history;
  const hasMore = hasOlder(c.key);
  let html = '';
  if (!S.msgs.has(c.key) && !syncErrors.has(c.key)) {
    html = '<div class="history-loading" role="status"><span class="spin"></span>Загружаем сообщения…</div>';
  } else if (syncErrors.has(c.key) && !msgsList.length) {
    html = '';
  } else if (hasMore && msgsList.length > 0) {
    html += `<div id="loadmore" class="load-more ${S.loadingMore.has(c.key) ? 'busy' : ''}"><button type="button" class="btn sm sec" data-act="loadmore"><span class="spin"></span>Загрузить предыдущие сообщения</button></div>`;
  } else if (ch) {
    html = `<div class="intro"><div class="intro-hash">#</div><h1>${esc(ch.name)}</h1>
      <p>${ch.topic ? esc(ch.topic) : 'Начало истории канала'}</p></div>`;
  } else if (msgsList.length === 0 && mascotOn()) {
    html = `<div class="intro intro-empty-nova">
      <img src="${novaWave}" class="nova-chat-img" alt="Нова" draggable="false">
      <h1>${p ? esc(uname(p)) : esc(c.name)}</h1>
      <div class="intro-u">${p ? esc(p.username) : 'Групповой чат'}</div>
      <p>Здесь пока тихо... Напишите первое сообщение или отправьте приветствие!</p>
    </div>`;
  } else {
    html = p
      ? `<div class="intro">${avatar(p, 64)}<h1>${esc(uname(p))}</h1><p>@${esc(p.username)} · ${msgsList.length ? 'Начало переписки' : 'Напишите первое сообщение'}</p></div>`
      : `<div class="intro">${gavatar(g!, 64)}<h1>${esc(c.name)}</h1>
          <p>${g?.description ? esc(g.description) : 'Начало группового чата'}</p></div>`;
  }
  // автор: в группе — участник (или ник из сообщения, если он уже вышел)
  const author = (m: Msg): User => m.sender === me.id ? me : p ?? userById(m.sender) ?? { id: m.sender, username: m.sname || '???' };
  let prev: Msg | null = null;
  let last = 0; // время предыдущего сообщения — для разделителя дней
  let marker = unreadMarker?.key === c.key ? unreadMarker : null;
  for (const item of groupMessagesForRender(msgsList)) {
    const m = item.kind === 'album' ? item.items[0] : item.m;
    if (!last || !sameDay(last, m.created))
      html += `<div class="day"><span>${sameDay(m.created, Date.now()) ? 'Сегодня' : new Date(m.created).toLocaleDateString('ru', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>`;
    last = m.created;
    if (item.kind === 'sys') {
      html += renderSys(m, uname(author(m)));
      prev = null;
      continue;
    }
    const isAlbum = item.kind === 'album';
    const lastItem = isAlbum ? item.items[item.items.length - 1] : m;
    const anyPinned = isAlbum ? item.items.some((x) => !!(x.pinned_at || x.pinned)) : !!(m.pinned_at || m.pinned);
    if (marker && lastItem.id > marker.after && m.id <= marker.through && m.sender !== me.id) {
      html += chatUx?.renderUnreadDivider('Новые сообщения') ?? '';
      marker = null;
      prev = null;
    }
    view.append(html);
    html = '';
    const actions = isAlbum ? '' : messageTools(m, { canReply, canDel: m.sender === me.id || manageMessages, canPin: !ch && canPinMsg(g) });
    const bodyHtml = isAlbum
      ? replyMarkup(m) + renderAlbumGrid(item.items, g, me.id, receiptMarkup(lastItem))
      : (() => {
          const link = !m.poll && m.text ? imageLink(m.text) : '';
          const receipt = receiptMarkup(m);
          const pollHtml = m.poll && tp ? tp.renderPollCard(m.poll, String(me.id)) : '';
          const card = pollHtml || (!link && m.text ? appCard(m.text) : '');
          const lcards = !link && m.text && !card ? linkCards(m.text) : '';
          const trailing = link
            ? `<div class="att-media link"><img src="${esc(link)}" alt="${esc(m.text)}" title="${esc(m.text)}" referrerpolicy="no-referrer" draggable="false"></div>`
            : (card || lcards) + (m.file ? renderAtt(m.file) : '');
          const editedBadge = msgEditPin ? msgEditPin.renderEditedBadge(m.edited) : '';
          const text = !link && m.text && !card ? renderMarkdown(m.text, markdownOpts()) : '';
          const body = text + editedBadge + (!trailing ? receipt : '');
          // Block-level Markdown cannot be a child of a paragraph. Keep one editable body.
          const para = !text ? '' : /<(?:div|blockquote|ul)\b/.test(text)
            ? `<div class="md-body">${body}</div>`
            : `<p${isJumbo(m.text) ? ' class="jumbo"' : ''}>${body}</p>`;
          const tail = trailing
            ? (receipt ? `<div class="msg-media-row"><div class="msg-media-content">${trailing}</div>${receipt}</div>` : trailing)
            : (!para && receipt ? receipt : '');
          const rxHtml = m.reactions?.length && reactions ? reactions.renderReactions(String(m.id), m.reactions, String(me.id)) : '';
          const threadHtml = (m.threadId || m.threadCount) && tp ? tp.renderThreadBadge(String(m.id), m.threadCount ?? 0, m.threadId) : '';
          const forwarded = m.forwardedFrom ? `<div class="message-forwarded">${ic('forward', 14)}Переслано</div>` : '';
          return forwarded + replyMarkup(m) + para + tail + rxHtml + threadHtml;
        })();
    const pinBadge = anyPinned ? `<span class="pin-badge" title="Закреплено">${ic('pin', 12)}</span>` : '';
    const extraAttrs = isAlbum ? `data-album-ids="${item.items.map((x) => x.id).join(' ')}"` : '';
    // подряд идущие сообщения одного автора в пределах 7 минут — одной группой, как в Discord
    if (prev && prev.sender === m.sender && m.created - prev.created < 7 * 60e3 && sameDay(prev.created, m.created)) {
      view.append(`<div class="msg cont ${anyPinned ? 'pinned' : ''}" data-mid="${m.id}" ${extraAttrs}>${actions}<time>${timeStamp.format(m.created)}</time>${pinBadge}${bodyHtml}</div>`, m.id);
    } else {
      const u = author(m);
      const who = `data-act="user" data-id="${u.id}"`;
      let badgeHtml = '';
      if (g) {
        const mem = g.members.find((x) => x.id === m.sender);
        if (mem) {
          if (mem.tag) badgeHtml += `<span class="mem-tag" style="background:${mem.tag_color || '#5865f2'}">${esc(mem.tag)}</span>`;
          if (g.owner === mem.id) badgeHtml += `<span class="mem-own" title="Владелец группы">${ic('crown', 14)}</span>`;
          else if (mem.role === 'admin') badgeHtml += `<span class="mem-adm" title="Администратор группы">${ic('shield', 14)}</span>`;
        }
      }
      view.append(`<div class="msg head ${anyPinned ? 'pinned' : ''}" data-mid="${m.id}" ${extraAttrs}>${actions}<span class="mav" ${who}>${avatar(u, 40)}</span><div class="mh"><b ${who}>${esc(uname(u))}</b>${badgeHtml}<time>${stamp(m.created)}</time>${pinBadge}</div>${bodyHtml}</div>`, m.id);
    }
    prev = item.kind === 'album' ? item.items[item.items.length - 1] : m;
  }
  if (syncErrors.has(c.key)) html += `<div class="history-error" role="status">${esc(syncErrors.get(c.key)!)} <button data-act="retry-history">Обновить историю</button></div>`;
  html += pendingMarkup(c.key);
  view.append(html);
  view.commit();
  if (scrollMode === 'prepend') {
    box.scrollTop = Math.max(0, box.scrollHeight - prevBottom);
  } else if (scrollMode === 'preserve' || (scrollMode === 'auto' && !wasStick)) {
    box.scrollTop = prevTop;
    msgStick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  } else {
    box.scrollTop = box.scrollHeight;
    msgStick = true;
  }
  fillTitles(box);
  bindAudio(box);
  fillAppCards(box);
  observeMessages();
}

// ---------- ссылки на YouTube и Spotify в сообщениях: превью, плеер, «смотреть вместе» ----------
function linkCards(text: string) {
  const seen = new Set<string>();
  let html = '';
  for (const u of (text.match(/https?:\/\/[^\s<>"'`]+/g) || []).slice(0, 4)) {
    const yt = /youtu\.?be/i.test(u) ? parseYt(u) : null;
    const sp = yt ? null : parseSpotify(u);
    const key = yt ? 'yt:' + yt.id : sp ? 'sp:' + sp : '';
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const title = esc(titles.get(key) || (yt ? 'YouTube' : 'Spotify'));
    if (yt) html += `
      <div class="lk-card yt"><div class="lk-head">${ic('youtube', 18)}<b data-title="${key}">${title}</b></div>
        <div class="lk-media" data-act="lkplay" data-src="yt" data-id="${yt.id}" data-t="${yt.t}" title="Смотреть">
          <img src="https://i.ytimg.com/vi/${yt.id}/hqdefault.jpg" alt="" loading="lazy" draggable="false"><span class="lk-play">${ic('play', 34)}</span></div>
        <div class="lk-btns"><button class="btn sm sec" data-act="together" data-src="yt" data-id="${yt.id}">${ic('friends', 16)}Смотреть вместе</button></div></div>`;
    else html += `
      <div class="lk-card sp"><div class="lk-head"><span class="lk-sp">${ic('music', 18)}</span><b data-title="${key}">${title}</b></div>
        <div class="lk-btns"><button class="btn sm" data-act="lkplay" data-src="sp" data-id="${sp}">${ic('play', 16)}Слушать</button>
          <button class="btn sm sec" data-act="together" data-src="sp" data-id="${sp}">${ic('friends', 16)}Слушать вместе</button></div></div>`;
  }
  return html;
}
// названия видео и треков подгружаем после отрисовки
function fillTitles(box: HTMLElement) {
  box.querySelectorAll<HTMLElement>('[data-title]').forEach((el) => {
    const key = el.dataset.title!;
    if (titles.has(key)) return;
    const [src, ...rest] = key.split(':');
    mediaInfo({ src: src as Item['src'], id: rest.join(':'), title: '', by: '' }).then((t) => {
      if (t) document.querySelectorAll<HTMLElement>(`[data-title="${key}"]`).forEach((x) => { x.textContent = t; });
    }, () => {});
  });
}
// Постоянная область активности в беседе: новые сообщения не пересоздают iframe.
function floatPlay(src: 'yt' | 'sp', id: string, t = 0) {
  resetApps();
  document.getElementById('lkfloat')?.remove();
  const el = document.createElement('div');
  el.id = 'lkfloat';
  el.className = 'lk-float ' + src;
  const url = src === 'yt'
    ? `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&playsinline=1&start=${Math.floor(t)}&origin=${encodeURIComponent(location.origin)}`
    : `https://open.spotify.com/embed/${id}?autoplay=1`;
  const title = titles.get(src + ':' + id) || (src === 'yt' ? 'YouTube' : 'Spotify');
  el.innerHTML = `<div class="lkf-bar">${ic(src === 'yt' ? 'youtube' : 'music', 20)}<div><b>${esc(title)}</b><small>Личный просмотр · ${src === 'yt' ? 'YouTube' : 'Spotify'}</small></div>
      <button class="ibtn" data-act="together" data-src="${src}" data-id="${id}" title="Смотреть вместе">${ic('friends', 18)}</button>
      <button class="ibtn lkf-fold" title="Свернуть плеер" aria-expanded="true">${ic('minus', 18)}</button>
      <button class="ibtn lkf-x" title="Закрыть">${ic('close', 18)}</button></div>
    <iframe title="${esc(title)}" src="${url}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  el.querySelector<HTMLElement>('.lkf-x')!.onclick = () => el.remove();
  el.querySelector<HTMLElement>('.lkf-fold')!.onclick = (e) => {
    const folded = el.classList.toggle('folded');
    const b = (e.currentTarget as HTMLElement); b.title = folded ? 'Развернуть плеер' : 'Свернуть плеер'; b.setAttribute('aria-expanded', String(!folded));
  };
  $('.main > .body').before(el);
}

// ---------- файлы ----------
// Размер картинки/видео для превью (читаем локальный файл, на сервер это не уходит)
function mediaSize(file: File): Promise<[number, number] | null> {
  const img = IMG_RE.test(file.type);
  if (!img && !VID_RE.test(file.type)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const end = (r: [number, number] | null) => { URL.revokeObjectURL(url); resolve(r); };
    setTimeout(() => end(null), 5000);
    if (img) {
      const i = new Image();
      i.onload = () => end(i.naturalWidth ? [i.naturalWidth, i.naturalHeight] : null);
      i.onerror = () => end(null);
      i.src = url;
    } else {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.muted = true;
      v.onloadedmetadata = () => end(v.videoWidth ? [v.videoWidth, v.videoHeight] : null);
      v.onerror = () => end(null);
      v.src = url;
    }
  });
}

function uploadFile(c: Conv, file: File, opts: { reply?: number; media?: string; duration?: number; album?: string; text?: string } = {}) {
  if (!file.size) return toast('Невозможно отправить пустой файл');
  if (file.size > MAX_FILE) return toast(`Файл больше ${MAX_FILE / 1048576} МБ`);
  const { text, reply, ...meta } = opts;
  outbox.add(c, text || '', reply, { file, ...meta, sent: 0 });
}

// Просмотр картинки во весь экран (с перелистыванием альбома или всех фото беседы)
let viewerKeyHandler: ((e: KeyboardEvent) => void) | null = null;
function openViewer(f: Att, albumList?: Att[]) {
  closeViewer();
  const chatImgs = albumList && albumList.length > 0 ? albumList
    : (S.msgs.get(convKey()) || []).filter((m) => m.file && IMG_RE.test(m.file.type) && m.file.media !== 'sticker').map((m) => m.file!);
  const items = chatImgs.some((x) => x.id === f.id) ? chatImgs : [f];
  let idx = Math.max(0, items.findIndex((x) => x.id === f.id));

  const lb = document.createElement('div');
  lb.className = 'lightbox';
  const draw = () => {
    const cur = items[idx] || f;
    const multi = items.length > 1;
    lb.innerHTML = `
      <div class="lb-stage">
        ${multi ? `<button type="button" class="lb-nav prev" title="Предыдущее">${ic('chevronLeft', 28)}</button>` : ''}
        <img src="${esc(fileUrl(cur))}" alt="${esc(cur.name)}">
        ${multi ? `<button type="button" class="lb-nav next" title="Следующее">${ic('chevronRight', 28)}</button>` : ''}
      </div>
      <div class="lb-bar">
        ${multi ? `<span class="lb-count">${idx + 1} / ${items.length}</span>` : ''}
        <span>${esc(cur.name)} • ${fsize(cur.size)}</span>
        <a href="${esc(fileUrl(cur, true))}" class="lb-dl">${ic('download', 18)}Скачать</a>
      </div>
      ${multi && items.length <= 20 ? `<div class="lb-thumbs">${items.map((x, i) => `
        <button type="button" class="lb-th ${i === idx ? 'on' : ''}" data-lbi="${i}">
          <img src="${esc(fileUrl(x))}" alt="" draggable="false">
        </button>`).join('')}</div>` : ''}`;
  };
  draw();
  const step = (d: number) => {
    if (items.length <= 1) return;
    idx = (idx + d + items.length) % items.length;
    draw();
  };
  lb.onclick = (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.lb-dl')) { if (tauri) toast(`Скачиваю «${items[idx].name}»…`); return; }
    if (t.closest('.lb-nav.prev')) return step(-1);
    if (t.closest('.lb-nav.next')) return step(1);
    const th = t.closest<HTMLElement>('[data-lbi]');
    if (th) { idx = Number(th.dataset.lbi); draw(); return; }
    if (t.tagName !== 'IMG') closeViewer();
  };
  viewerKeyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') closeViewer();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
  };
  window.addEventListener('keydown', viewerKeyHandler);
  document.body.append(lb);
}
const closeViewer = () => {
  document.querySelector('.lightbox')?.remove();
  if (viewerKeyHandler) { window.removeEventListener('keydown', viewerKeyHandler); viewerKeyHandler = null; }
};

// Файл, брошенный мимо чата, не должен открываться в окне приложения вместо Startrack
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());

// Профиль собеседника справа (во время звонка с ним прячется, как в Discord), в группе — участники
function renderProfile() {
  if (verityOn() && verityOpen()) return; // справа — настроение Верити, его рисует verity.ts
  const box = document.getElementById('profile');
  if (!box) return;
  if (S.channelId && srv?.isInServer()) {
    box.hidden = !S.showProfile;
    if (!box.hidden) srv.renderMemberList(box);
    return;
  }
  const p = S.peer;
  const g = S.gid ? group(S.gid) : undefined;
  if (g) {
    box.hidden = !S.showProfile;
    if (!box.hidden) renderMembers(box, g);
    return;
  }
  box.hidden = !p || !S.showProfile || (C.state !== 'idle' && callKey() === 'u' + p.id);
  if (box.hidden || !p) return;
  const prof = S.profiles.get(p.id);
  // общие группы и друзья — сворачиваемыми списками, как в Discord
  const mutual = (title: string, rows: string[]) => rows.length
    ? `<details class="pf-mut"><summary>${title} — ${rows.length}${ic('chevron', 16)}</summary>${rows.join('')}</details>` : '';
  const groups = (prof?.mutualGroups ?? []).map(group).filter((g): g is Group => !!g)
    .map((g) => `<div class="pf-row" data-act="gopen" data-id="${g.id}">${gavatar(g, 32)}<span>${esc(gname(g))}</span></div>`);
  const friends = (prof?.mutualFriends ?? []).map(friend).filter((u): u is User => !!u)
    .map((u) => `<div class="pf-row" data-act="user" data-id="${u.id}">${avatar(u, 32, true)}<span>${esc(uname(u))}</span></div>`);
  if (box.querySelector('#pf-note-host :focus') && box.querySelector(`[data-act="fullprofile"][data-id="${p.id}"]`)) return;
  box.innerHTML = `
    <div class="pf">
      ${cardHtml(p, 'side', infoHtml(p) + '<div class="pc-sec" id="pf-note-host"></div>' + (groups.length || friends.length
        ? `<div class="pc-sec pf-muts">${mutual('Общие группы', groups)}${mutual('Общие друзья', friends)}</div>` : ''))}
      <button class="pf-btn" data-act="fullprofile" data-id="${p.id}">Открыть полный профиль</button>
    </div>`;
  const noteHost = document.getElementById('pf-note-host');
  if (noteHost && chatUx) noteHost.append(chatUx.renderUserNoteBox(p.id));
}

// ---------- профили ----------
const since = (t?: number) => t ? new Date(t).toLocaleDateString('ru', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const statusDot = (s: Status) => `<i class="sti ${s}"></i>`;

// ---------- Аудиотрек профиля ----------
let profileAudio: HTMLAudioElement | null = null;
let profileAudioTrackId = '';
let profileAudioPlaying = false;

function stopProfileMusic() {
  if (profileAudio) {
    try {
      profileAudio.pause();
      profileAudio.src = '';
    } catch {}
    profileAudio = null;
  }
  profileAudioTrackId = '';
  profileAudioPlaying = false;
  document.querySelectorAll<HTMLElement>('.pc-music-widget').forEach((el) => {
    el.classList.remove('playing');
    const btn = el.querySelector<HTMLElement>('.pc-music-btn');
    if (btn) btn.innerHTML = ic('play', 18);
  });
}

function playProfileMusic(file: string, title?: string, force = false) {
  if (!file) return stopProfileMusic();
  const auto = store.get('profile_music_auto') !== '0';
  if (!force && !auto) return;
  if (profileAudioTrackId === file && profileAudio && !profileAudio.paused) return;
  stopProfileMusic();
  profileAudioTrackId = file;
  const audio = new Audio(`${S.server}/api/sounds/${file}`);
  audio.volume = 0.5;
  audio.loop = true;
  profileAudio = audio;
  audio.play().then(() => {
    profileAudioPlaying = true;
    document.querySelectorAll<HTMLElement>(`.pc-music-widget[data-file="${file}"]`).forEach((el) => {
      el.classList.add('playing');
      const btn = el.querySelector<HTMLElement>('.pc-music-btn');
      if (btn) btn.innerHTML = ic('pause', 18);
    });
  }).catch(() => {
    profileAudioPlaying = false;
  });
}

function toggleProfileMusic(file: string, title?: string) {
  if (profileAudioTrackId === file && profileAudio && !profileAudio.paused) {
    profileAudio.pause();
    profileAudioPlaying = false;
    document.querySelectorAll<HTMLElement>(`.pc-music-widget[data-file="${file}"]`).forEach((el) => {
      el.classList.remove('playing');
      const btn = el.querySelector<HTMLElement>('.pc-music-btn');
      if (btn) btn.innerHTML = ic('play', 18);
    });
  } else {
    playProfileMusic(file, title, true);
  }
}

// Карточка профиля, как в Discord: баннер, аватарка, «пузырь» своего статуса, имя, ник и местоимения.
// mode: pop — всплывающая, side — справа в беседе, full — полный профиль, preview — в редакторе, self — своя всплывающая
function cardHtml(u: User, mode: 'pop' | 'side' | 'full' | 'preview' | 'self', body = '') {
  const bubble = u.custom ? `<div class="pc-bubble" ${mode === 'self' ? 'data-act="customst" title="Изменить статус"' : ''}>${emojify(u.custom)}</div>`
    : mode === 'self' ? `<div class="pc-bubble empty" data-act="customst">${ic('plus', 14)}Как настроение?</div>`
    : mode === 'preview' ? '<div class="pc-bubble empty">Свой статус</div>' : '';
  const musicWidget = u.music ? `
    <div class="pc-music-widget ${profileAudioTrackId === u.music && profileAudioPlaying ? 'playing' : ''}" data-file="${esc(u.music)}">
      <button type="button" class="pc-music-btn" data-act="pmusic-toggle" data-file="${esc(u.music)}" data-title="${esc(u.music_title || 'Музыка профиля')}" title="Воспроизвести / Пауза">
        ${ic(profileAudioTrackId === u.music && profileAudioPlaying ? 'pause' : 'play', 18)}
      </button>
      <div class="pc-music-info">
        <div class="pc-music-title" title="${esc(u.music_title || 'Музыка профиля')}">${esc(u.music_title || 'Музыка профиля')}</div>
        <div class="pc-music-sub">${ic('music', 12)}<span>Аудиотрек профиля</span></div>
      </div>
      <div class="pc-music-eq">
        <span></span><span></span><span></span><span></span>
      </div>
    </div>` : '';
  return `
    <div class="pc m-${mode}">
      <div class="pc-banner" style="${bannerStyle(u)}"></div>
      <div class="pc-av">${avatar(u, mode === 'full' ? 120 : 80, true)}</div>
      ${bubble}
      <div class="pc-body">
        <div class="pc-names"><h2>${esc(uname(u))}</h2><div class="pc-u">${esc(u.username)}${u.pronouns ? `<span>•</span>${esc(u.pronouns)}` : ''}</div></div>
        ${musicWidget}
        ${body}
      </div>
    </div>`;
}
// «Обо мне», дата регистрации и во что играет
const infoHtml = (u: User) =>
  (u.bio ? `<div class="pc-sec"><h4>Обо мне</h4><p class="pc-bio">${emojify(u.bio)}</p></div>` : '')
  + (u.created ? `<div class="pc-sec"><h4>В Startrack с</h4><span>${since(u.created)}</span></div>` : '')
  + gameHtml(u);

// ---------- «Играет в …», как в Discord ----------
// своя игра видна себе и в «невидимке», чужая — пока человек в сети
const playing = (u: User) => !!u.game && (u.id === S.me?.id || stOf(u) !== 'offline');
const gameLine = (u: User) => `Играет в <b>${esc(u.game!.name)}</b>`;
const gameIconUrl = (g: Game) => g.icon ? `${S.server}/api/games/icon/${g.icon}` : '';
// сколько уже играет: 20:34:38 (часы могут быть больше 24)
function elapsed(start: number) {
  const t = Math.max(0, Math.floor((Date.now() - start) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(t / 3600))}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)}`;
}
// «20 ч марафон» — от трёх часов подряд
const marathon = (start: number) => {
  const h = Math.floor((Date.now() - start) / 3600e3);
  return h >= 3 ? `<span class="ga-mar">${ic('timer', 14)}${h} ч марафон</span>` : '';
};
function gameHtml(u: User) {
  if (!playing(u)) return '';
  const g = u.game!;
  const url = gameIconUrl(g);
  return `
    <div class="pc-sec ga">
      <h4>Играет</h4>
      <div class="ga-row">
        <div class="ga-ic ${g.icon[0] === 's' ? 'wide' : ''}">${url ? `<img src="${esc(url)}" alt="" onload="this.parentElement.classList.add('ok')" onerror="this.remove()">` : ''}${ic('gamepad', 30)}</div>
        <div class="ga-txt"><b title="${esc(g.name)}">${esc(g.name)}</b>
          <div class="ga-meta"><span class="ga-time" data-start="${g.start}">${ic('gamepad', 14)}<span>${elapsed(g.start)}</span></span><span class="ga-marw" data-start="${g.start}">${marathon(g.start)}</span></div></div>
      </div>
      ${g.steam ? `<a class="btn sec ga-steam" data-ext href="https://store.steampowered.com/app/${encodeURIComponent(g.steam)}/">${ic('download', 18)}Открыть в Steam</a>` : ''}
    </div>`;
}
// таймеры в открытых профилях тикают раз в секунду
setInterval(() => {
  document.querySelectorAll<HTMLElement>('.ga-time').forEach((el) => {
    const t = el.querySelector('span');
    if (t) t.textContent = elapsed(Number(el.dataset.start));
  });
  document.querySelectorAll<HTMLElement>('.ga-marw').forEach((el) => {
    const html = marathon(Number(el.dataset.start));
    if (el.innerHTML !== html) el.innerHTML = html;
  });
}, 1000);

// Запущенные программы раз в 15 секунд (только приложение для Windows и Linux): сервер узнаёт среди них
// игру по базе Discord. Отправляем, только когда список поменялся, и заново после переподключения
let procsSent = '';
async function scanGames() {
  if (!tauri || localPreview || ANDROID || !socket.connected) return;
  const off = store.get('games') === '0';
  let procs: { p: string; t: number; steam: [string, string] | null }[] | null = null;
  if (!off) {
    try { procs = await tauri.invoke('running_procs'); } catch { return; }
    procs!.sort((a, b) => a.p.localeCompare(b.p) || a.t - b.t);
  }
  const sig = procs ? JSON.stringify(procs) : 'off';
  if (sig === procsSent) return;
  if (!socket.connected) return;
  wsSend({ type: 'procs', procs });
  procsSent = sig;
}
setInterval(scanGames, 15e3);

// Профиль с сервера: свежие поля и общие друзья/группы
async function loadProfile(id: number) {
  try {
    const p: Profile = await api('/api/users/profile?id=' + id);
    S.profiles.set(id, p);
    const { mutualFriends: _f, mutualGroups: _g, ...u } = p;
    if (id !== S.me?.id) mergeUser(u);
    return p;
  } catch { return null; }
}

// Новые данные человека — во все места, где он у нас есть (друзья, заявки, участники групп, звонок)
function mergeUser(u: Partial<User> & { id: number }) {
  const copies = [...S.friends.friends, ...S.friends.incoming, ...S.friends.outgoing, ...S.groups.flatMap((g) => g.members),
    S.peer, C.peer, C.incoming, S.profiles.get(u.id)].filter((x): x is User => x?.id === u.id);
  for (const x of new Set(copies)) Object.assign(x, u);
  srv?.updateMember(u.id === S.me?.id ? { ...u, status: S.me.status } : u);
  return copies.length > 0;
}

// ---------- всплывающие окна профиля ----------
let popAnchor: HTMLElement | null = null;
function closePop() {
  stopProfileMusic();
  document.querySelector('.pop')?.remove();
  document.querySelector('.pop-sub')?.remove();
  popAnchor = null;
}
// Повторный щелчок по тому же месту закрывает окно
function popToggled(anchor: HTMLElement) {
  if (popAnchor === anchor && document.querySelector('.pop')) { closePop(); return true; }
  return false;
}
// place: right — справа от anchor (сообщения), left — слева (участники справа), up — над ним (панель пользователя)
type Place = 'right' | 'left' | 'up';
function placePop(el: HTMLElement, anchor: HTMLElement, place: Place) {
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  const x = place === 'up' ? r.left : place === 'left' ? r.left - w - 12 : r.right + 12;
  const y = place === 'up' ? r.top - h - 8 : r.top;
  el.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
  el.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
}
function showPop(anchor: HTMLElement, html: string, place: Place) {
  closePop();
  const el = document.createElement('div');
  el.className = 'pop';
  el.innerHTML = html;
  el.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (b) act(b);
  };
  document.body.append(el);
  popAnchor = anchor;
  placePop(el, anchor, place);
  return el;
}
document.addEventListener('mousedown', (e) => {
  const t = e.target as Node;
  const inside = [document.querySelector('.pop'), document.querySelector('.pop-sub'), popAnchor].some((x) => x?.contains(t));
  if (document.querySelector('.pop') && !inside) closePop();
  const gp = document.querySelector('.gif-pop');
  if (gp && !gp.contains(t) && !document.getElementById('gifbtn')?.contains(t)) closeGifPicker();
  if (!document.querySelector('.t-menu')?.contains(t)) closeTileMenu();
  // звуковую панель не закрываем, пока открыто окно добавления звука или выбор эмодзи
  const sb = document.querySelector('.sb-pop');
  if (sb && !sb.contains(t) && !(t as HTMLElement).closest?.('[data-act="sb"], .dlg-bg, .emo-pop')) closeSoundboard();
}, true);

const placeFor = (anchor: HTMLElement): Place => anchor.closest('.userbar') ? 'up' : anchor.closest('#profile, .tb-user') ? 'left' : 'right';

// Свой профиль по щелчку на себя внизу слева: «Редактировать профиль», статус, свой статус
function openSelfPop(anchor: HTMLElement) {
  if (popToggled(anchor) || !S.me) return;
  const me = S.me;
  const st = me.status || 'online';
  const el = showPop(anchor, cardHtml(me, 'self', `${gameHtml(me)}
    <div class="pop-menu">
      <button data-act="editprofile">${ic('edit', 18)}<span>Редактировать профиль</span></button>
      <button data-act="settings" data-tab="security">${ic('shield', 18)}<span>Настройки безопасности</span></button>
      <div class="pm-sep"></div>
      <button class="pm-st" data-act="statusmenu">${statusDot(st)}<span>${ST_NAME[st]}</span>${ic('chevron', 18)}</button>
    </div>
    <div class="pop-menu"><button data-act="copyid" data-id="${me.id}">${ic('copy', 18)}<span>Скопировать ID пользователя</span></button></div>`), placeFor(anchor));
  const row = $('.pm-st', el);
  row.onmouseenter = () => openStatusMenu(row);
  el.querySelectorAll<HTMLElement>('.pop-menu button:not(.pm-st)').forEach((b) => (b.onmouseenter = () => document.querySelector('.pop-sub')?.remove()));
}

// Подменю статусов справа от строки статуса (как на скриншоте Discord)
function openStatusMenu(row: HTMLElement) {
  if (document.querySelector('.pop-sub')) return;
  const cur = S.me?.status || 'online';
  const opt = (s: Status, hint = '') =>
    `<button class="${cur === s ? 'on' : ''}" data-act="setstatus" data-st="${s}">${statusDot(s)}<div><b>${ST_NAME[s]}</b>${hint ? `<span>${hint}</span>` : ''}</div></button>`;
  const el = document.createElement('div');
  el.className = 'pop-sub';
  el.innerHTML = `${opt('online')}<div class="pm-sep"></div>${opt('idle')}${opt('dnd', 'Входящие звонки будут без звука')}${opt('invisible', 'Вы будете казаться не в сети')}`;
  el.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (b) act(b);
  };
  document.body.append(el);
  const r = row.getBoundingClientRect();
  const left = r.right + 8 + el.offsetWidth < innerWidth ? r.right + 8 : r.left - el.offsetWidth - 8;
  el.style.left = Math.max(8, left) + 'px';
  el.style.top = Math.max(8, Math.min(r.top - 8, innerHeight - el.offsetHeight - 8)) + 'px';
}

async function setStatus(status: Status) {
  try {
    Object.assign(S.me!, await api('/api/me/status', { status }));
    renderMe();
  } catch (err) { toast((err as Error).message); }
}

// Всё, где видны свои имя, аватарка и статус (и свои копии в списках участников групп)
function renderMe() {
  if (!S.me) return;
  const { status: _s, ...me } = S.me;
  mergeUser(me);
  renderUserbar();
  renderFriends();
  renderMessages();
}

// Кнопки под чужим профилем: написать/позвонить другу или заявка в друзья + Заблокировать
function userActions(u: User) {
  const blocked = !!chatUx?.isUserBlocked(u.id);
  const blockBtn = `<button class="btn sec ${blocked ? '' : 'red'}" data-act="blockuser" data-id="${u.id}" title="${blocked ? 'Разблокировать пользователя' : 'Заблокировать пользователя'}">${ic('ban', 16)}</button>`;
  if (friend(u.id)) return `
    <div class="pc-btns">
      <button class="btn" data-act="open" data-id="${u.id}">${ic('chat', 18)}Написать</button>
      <button class="btn sec pc-call" data-act="call" data-id="${u.id}" title="Позвонить">${ic('phone', 18)}</button>
      ${blockBtn}
    </div>`;
  if (S.friends.incoming.some((x) => x.id === u.id))
    return `<div class="pc-btns"><button class="btn green" data-act="accept" data-id="${u.id}">${ic('check', 18)}Принять заявку в друзья</button>${blockBtn}</div>`;
  if (S.friends.outgoing.some((x) => x.id === u.id))
    return `<div class="pc-btns"><button class="btn sec" disabled>Запрос дружбы отправлен</button>${blockBtn}</div>`;
  return `<div class="pc-btns"><button class="btn" data-act="addfriend" data-id="${u.id}">${ic('addFriend', 18)}Добавить в друзья</button>${blockBtn}</div>`;
}

// «3 общих друга • 2 общие группы» с аватарками, как в Discord
function mutualLine(id: number) {
  const p = S.profiles.get(id);
  if (!p) return '';
  const fr = p.mutualFriends.map(friend).filter((u): u is User => !!u);
  const gr = p.mutualGroups.filter((g) => group(g));
  const parts = [];
  if (fr.length) parts.push(`<span class="pc-stack">${fr.slice(0, 3).map((u) => avatar(u, 16)).join('')}</span>${fr.length} ${plural(fr.length, 'общий друг', 'общих друга', 'общих друзей')}`);
  if (gr.length) parts.push(`${gr.length} ${plural(gr.length, 'общая группа', 'общие группы', 'общих групп')}`);
  return parts.length ? `<div class="pc-mut" data-act="fullprofile" data-id="${id}">${parts.join('<i>•</i>')}</div>` : '';
}

// Чужой профиль по щелчку на аватарку или имя
async function openUserPop(id: number, anchor: HTMLElement) {
  if (popToggled(anchor)) return;
  const u0 = userById(id);
  if (!u0) return;
  if (u0.music && u0.id !== S.me?.id) playProfileMusic(u0.music, u0.music_title, false);
  const place = placeFor(anchor);
  const draw = () => {
    const u = userById(id)!;
    return cardHtml(u, 'pop', mutualLine(id) + infoHtml(u) + '<div class="pc-sec" data-note-host></div>' + userActions(u)
      + `<button class="pc-full" data-act="fullprofile" data-id="${id}">Открыть полный профиль</button>`);
  };
  const mountNote = (container: HTMLElement) => {
    const nh = container.querySelector<HTMLElement>('[data-note-host]');
    if (nh && chatUx) nh.append(chatUx.renderUserNoteBox(id));
  };
  const el = showPop(anchor, draw(), place);
  mountNote(el);
  await loadProfile(id);
  if (!el.isConnected || !userById(id)) return;
  const u1 = userById(id)!;
  if (u1.music && u1.id !== S.me?.id && !profileAudioPlaying) playProfileMusic(u1.music, u1.music_title, false);
  el.innerHTML = draw();
  mountNote(el);
  placePop(el, anchor, place);
}

// Полный профиль: слева карточка, справа общие друзья и группы
async function openFullProfile(id: number) {
  const u0 = userById(id);
  if (!u0) return;
  if (u0.music && u0.id !== S.me?.id) playProfileMusic(u0.music, u0.music_title, false);
  let tab: 'friends' | 'groups' = 'friends';
  const draw = () => {
    const u = userById(id)!;
    const p = S.profiles.get(id);
    const fr = (p?.mutualFriends ?? []).map(friend).filter((x): x is User => !!x);
    const gr = (p?.mutualGroups ?? []).map(group).filter((g): g is Group => !!g);
    const rows = tab === 'friends'
      ? fr.map((x) => `<div class="pf-row" data-act="open" data-id="${x.id}">${avatar(x, 40, true)}<div><b>${esc(uname(x))}</b><span>${esc(x.username)}</span></div></div>`)
      : gr.map((g) => `<div class="pf-row" data-act="gopen" data-id="${g.id}">${gavatar(g, 40)}<div><b>${esc(gname(g))}</b><span>${g.members.length} ${plural(g.members.length, 'участник', 'участника', 'участников')}</span></div></div>`);
    const self = id === S.me?.id;
    return `
      <div class="fp-left">${cardHtml(u, 'full', (self ? '' : userActions(u)) + infoHtml(u) + (self ? '' : '<div class="pc-sec" data-note-host></div>'))}</div>
      <div class="fp-right">
        <nav class="fp-tabs">
          <button data-tab="friends" class="${tab === 'friends' ? 'sel' : ''}">Общие друзья${p ? ` — ${fr.length}` : ''}</button>
          <button data-tab="groups" class="${tab === 'groups' ? 'sel' : ''}">Общие группы${p ? ` — ${gr.length}` : ''}</button>
        </nav>
        <div class="fp-list">${rows.join('') || `<div class="fp-empty">${!p ? '<span class="spin"></span>' : self ? 'Это вы 🙂' : tab === 'friends' ? 'Нет общих друзей' : 'Нет общих групп'}</div>`}</div>
      </div>`;
  };
  const mountNote = (container: HTMLElement) => {
    if (id === S.me?.id || !chatUx) return;
    const nh = container.querySelector<HTMLElement>('[data-note-host]');
    if (nh) nh.append(chatUx.renderUserNoteBox(id));
  };
  const bg = showDlg('fullpf', draw());
  const dlg = $('.dlg', bg);
  mountNote(dlg);
  bg.onclick = (e) => {
    const t = e.target as HTMLElement;
    const tb = t.closest<HTMLElement>('[data-tab]');
    if (tb) { tab = tb.dataset.tab as typeof tab; dlg.innerHTML = draw(); mountNote(dlg); return; }
    const b = t.closest<HTMLElement>('[data-act]');
    if (!b || b.hasAttribute('disabled')) return;
    if (b.dataset.act !== 'accept' && b.dataset.act !== 'addfriend' && b.dataset.act !== 'blockuser') closeDlg();
    act(b).then(() => { if (bg.isConnected) { dlg.innerHTML = draw(); mountNote(dlg); } });
  };
  await loadProfile(id);
  if (bg.isConnected) { dlg.innerHTML = draw(); mountNote(dlg); }
}

// Свой статус — «пузырь» у аватарки
function customStatusDlg() {
  const bg = showDlg('cstatus', `
    <h3>Задать свой статус</h3>
    <p>Его видно в вашем профиле и в списках друзей.</p>
    <div class="cst-in"><input maxlength="128" placeholder="Чем заняты?" spellcheck="false" value="${esc(S.me?.custom || '')}">
      <button type="button" class="emo-btn" title="Выбрать эмодзи"><span class="emo">${EMO_BTN[0]}</span></button></div>
    <div class="dlg-btns"><button class="btn sec" data-r="clear">Очистить</button><span class="grow"></span><button class="btn sec" data-r="0">Отмена</button><button class="btn" data-r="1">Сохранить</button></div>`);
  const inp = $<HTMLInputElement>('input', bg);
  bindEmoji(inp, $('.emo-btn', bg));
  inp.focus();
  const save = async (custom: string) => {
    try {
      Object.assign(S.me!, await api('/api/me/profile', { custom }));
      closeDlg();
      renderMe();
    } catch (err) { toast((err as Error).message); }
  };
  inp.onkeydown = (e) => { if (e.key === 'Enter') save(inp.value); };
  $('[data-r="1"]', bg).onclick = () => save(inp.value);
  $('[data-r="clear"]', bg).onclick = () => save('');
  $('[data-r="0"]', bg).onclick = closeDlg;
}

// Участники группы: владелец, администраторы, в сети сверху; бейджи тегов и мута; управление для админов
function renderMembers(box: HTMLElement, g: Group) {
  const me = S.me!;
  const inCall = new Set(g.call);
  const myRole = myGroupRole(g);
  const canAdmin = isGroupAdmin(g, me.id);
  const canAdd = g.perms?.add_members !== false || canAdmin;
  const sorted = [...g.members].sort((a, b) => {
    if (a.id === g.owner) return -1;
    if (b.id === g.owner) return 1;
    const aAdmin = a.role === 'admin';
    const bAdmin = b.role === 'admin';
    if (aAdmin && !bAdmin) return -1;
    if (bAdmin && !aAdmin) return 1;
    return Number(stOf(b) !== 'offline') - Number(stOf(a) !== 'offline');
  });
  box.innerHTML = `
    <div class="pf mem">
      <div class="mem-header-row">
        <h4 class="mem-h">Участники — ${g.members.length}</h4>
        ${canAdmin ? `<button class="ibtn sm" data-act="gsettings" data-gid="${g.id}" title="Настройки группы">${ic('gear', 16)}</button>` : ''}
      </div>
      ${g.description ? `<div class="mem-desc">${esc(g.description)}</div>` : ''}
      <div class="mem-list">${sorted.map((u) => {
        const isOwner = g.owner === u.id;
        const isAdmin = u.role === 'admin' && !isOwner;
        const muted = isGroupMuted(g, u);
        const canManageTarget = canAdmin && u.id !== me.id && (g.owner === me.id || (myRole === 'admin' && !isOwner && !isAdmin));
        return `
        <div class="mem-row ${stOf(u) === 'offline' ? 'off' : ''}" data-act="user" data-id="${u.id}">
          ${avatar(u, 32, true)}
          <span class="mem-n">
            <span class="mem-n-top">
              <b>${esc(uname(u))}</b>
              ${isOwner ? `<span class="mem-own" title="Владелец группы">${ic('crown', 14)}</span>` : ''}
              ${isAdmin ? `<span class="mem-adm" title="Администратор группы">${ic('shield', 14)}</span>` : ''}
              ${u.tag ? `<span class="mem-tag" style="background:${esc(u.tag_color || '#5865f2')}">${esc(u.tag)}</span>` : ''}
              ${muted ? `<span class="mem-mute" title="В муте (${esc(groupMuteRemaining(u.muted_until))})">${ic('mute', 14)}</span>` : ''}
            </span>
            ${playing(u) ? `<small>${gameLine(u)}</small>` : u.custom && stOf(u) !== 'offline' ? `<small>${emojify(u.custom)}</small>` : ''}
          </span>
          ${inCall.has(u.id) ? `<span class="mem-call" title="В звонке">${ic('volume', 14)}</span>` : ''}
          ${canManageTarget ? `<button class="ibtn sm mem-opt" data-act="gmemopt" data-gid="${g.id}" data-uid="${u.id}" title="Управление участником">${ic('more', 16)}</button>` : ''}
        </div>`;
      }).join('')}
      </div>
      ${canAdd ? `<button class="pf-btn" data-act="gadd" data-id="${g.id}">${ic('addFriend', 18)}Добавить друзей</button>` : ''}
      ${canAdmin ? `<button class="pf-btn" data-act="gsettings" data-gid="${g.id}">${ic('gear', 18)}Настройки группы</button>` : ''}
      <button class="pf-btn red" data-act="gleave" data-gid="${g.id}">${ic('leave', 18)}Покинуть группу</button>
    </div>`;
}

// ---------- окна: выбор друзей для группы, подтверждение ----------
const MAX_GROUP = 50; // как на сервере
function closeDlg() {
  stopProfileMusic();
  document.querySelector('.dlg-bg')?.remove();
}
function showDlg(cls: string, html: string) {
  closeDlg();
  const bg = document.createElement('div');
  bg.className = 'dlg-bg ' + cls;
  bg.innerHTML = `<div class="dlg">${html}</div>`;
  bg.onmousedown = (e) => { if (e.target === bg) closeDlg(); };
  document.body.append(bg);
  return bg;
}

function confirmDlg(title: string, text: string, ok: string): Promise<boolean> {
  return new Promise((resolve) => {
    const bg = showDlg('confirm', `
      <h3>${esc(title)}</h3><p>${esc(text)}</p>
      <div class="dlg-btns"><button class="btn sec" data-r="0">Отмена</button><button class="btn red" data-r="1">${esc(ok)}</button></div>`);
    new MutationObserver((_, o) => { if (!bg.isConnected) { o.disconnect(); resolve(false); } }).observe(document.body, { childList: true });
    bg.querySelectorAll<HTMLElement>('[data-r]').forEach((b) => (b.onclick = () => { resolve(b.dataset.r === '1'); closeDlg(); }));
  });
}

// Выбор друзей: gid = 0 — новая группа (preset — уже отмеченные), иначе добавление в группу gid
function openPicker(gid: number, preset: number[] = []) {
  const g = gid ? group(gid) : undefined;
  if (gid && !g) return;
  const taken = new Set(g?.members.map((u) => u.id) ?? []);
  const room = MAX_GROUP - (g ? g.members.length : 1); // сколько ещё можно позвать
  const friends = S.friends.friends.filter((u) => !taken.has(u.id));
  const sel = new Set(preset.filter((id) => friends.some((u) => u.id === id)));
  const bg = showDlg('picker', `
    <h3>${g ? `Добавить в «${esc(gname(g))}»` : 'Выберите друзей'}</h3>
    <p class="pk-left"></p>
    <input class="pk-find" placeholder="Введите ник друга" spellcheck="false">
    <div class="pk-list"></div>
    <div class="dlg-btns"><button class="btn sec" data-r="0">Отмена</button><button class="btn" data-r="1"></button></div>`);
  const list = $('.pk-list', bg);
  const go = $<HTMLButtonElement>('[data-r="1"]', bg);
  const find = $<HTMLInputElement>('.pk-find', bg);
  const draw = () => {
    const left = room - sel.size;
    $('.pk-left', bg).textContent = left > 0 ? `Можно добавить ещё ${left} ${plural(left, 'друга', 'друзей', 'друзей')}.` : `Больше добавить нельзя: в группе не больше ${MAX_GROUP} участников.`;
    const f = find.value.trim().toLowerCase();
    const shown = friends.filter((u) => !f || u.username.toLowerCase().includes(f) || uname(u).toLowerCase().includes(f));
    list.innerHTML = shown.map((u) => `
      <label class="pk-row ${sel.has(u.id) ? 'on' : ''}">
        ${avatar(u, 32, true)}<span class="pk-n">${esc(uname(u))}</span>
        <input type="checkbox" data-id="${u.id}" ${sel.has(u.id) ? 'checked' : ''} ${!sel.has(u.id) && left <= 0 ? 'disabled' : ''}>
      </label>`).join('') || `<div class="muted">${friends.length ? 'Никого не нашлось' : g ? 'Все ваши друзья уже в группе' : 'Сначала добавьте друзей'}</div>`;
    go.textContent = g ? 'Добавить' : 'Создать группу';
    go.disabled = !sel.size;
  };
  list.onchange = (e) => {
    const cb = e.target as HTMLInputElement;
    const id = Number(cb.dataset.id);
    if (cb.checked) sel.add(id); else sel.delete(id);
    draw();
  };
  find.oninput = draw;
  find.focus();
  $('[data-r="0"]', bg).onclick = closeDlg;
  go.onclick = async () => {
    go.disabled = true;
    try {
      if (g) {
        await api('/api/groups/add', { group: g.id, users: [...sel] });
        closeDlg();
      } else {
        const ng: Group = await api('/api/groups/create', { users: [...sel] });
        closeDlg();
        if (!group(ng.id)) S.groups.push(ng);
        openGroup(ng.id);
      }
    } catch (err) {
      toast((err as Error).message);
      go.disabled = false;
    }
  };
  draw();
}

// Название группы правится прямо в шапке, как в Discord
function renameGroup(gid: number) {
  const g = group(gid);
  const b = document.querySelector<HTMLElement>('#topbar .tb-edit');
  if (!g || !b) return;
  const inp = document.createElement('input');
  inp.className = 'tb-name';
  inp.value = g.name;
  inp.maxLength = 100;
  inp.placeholder = gname({ ...g, name: '' });
  b.replaceWith(inp);
  inp.focus();
  inp.select();
  let done = false;
  const save = async (ok: boolean) => {
    if (done) return;
    done = true;
    const name = inp.value.trim();
    if (ok && name !== g.name) {
      try { await api('/api/groups/rename', { group: gid, name }); } catch (err) { toast((err as Error).message); }
    }
    renderTop();
  };
  inp.onkeydown = (e) => {
    if (e.key === 'Enter') save(true);
    if (e.key === 'Escape') { e.stopPropagation(); save(false); }
  };
  inp.onblur = () => save(true);
}

const TAG_COLORS = ['#5865f2', '#3ba55c', '#faa61a', '#ed4245', '#eb459e', '#00a8fc', '#9b59b6', '#1abc9c'];

async function uploadGroupIconFile(gid: number, blob: Blob) {
  let r: Response;
  try {
    r = await fetch(`${S.server}/api/groups/icon?group=${gid}`, {
      method: 'POST', body: blob, signal: AbortSignal.timeout(120000),
      headers: { Authorization: 'Bearer ' + S.token, 'Content-Type': blob.type },
    });
  } catch { throw new Error('Не удалось загрузить иконку: нет связи с сервером'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Не удалось загрузить иконку: HTTP ' + r.status);
  return data as Group;
}

type GroupBan = { grp: number; uid: number; banned_by: number; reason: string | null; created: number; username: string; display?: string; avatar?: string };

async function openGroupSettings(gid: number, initialTab: 'overview' | 'perms' | 'members' | 'bans' = 'overview') {
  const g0 = group(gid);
  if (!g0) return;
  let tab = initialTab;
  let memberSearch = '';
  let bans: GroupBan[] | null = null;
  let bansLoading = false;

  const isAdmin = isGroupAdmin(g0);
  const isOwner = g0.owner === S.me?.id;
  const canEditInfo = isAdmin || g0.perms?.change_info === true;

  let draftName = g0.name || '';
  let draftDesc = g0.description || '';
  let draftPerms: GroupPerms = {
    send_messages: g0.perms?.send_messages !== false,
    send_media: g0.perms?.send_media !== false,
    add_members: g0.perms?.add_members !== false,
    change_info: g0.perms?.change_info === true,
    pin_messages: g0.perms?.pin_messages !== false,
  };

  const bg = showDlg('gset-dlg', '<div class="gset-wrap"></div>');
  const dlg = $('.dlg', bg);

  const fetchBans = async () => {
    if (!isAdmin || bansLoading) return;
    bansLoading = true;
    try {
      bans = await api(`/api/groups/bans?group=${gid}`);
    } catch (err) {
      toast((err as Error).message);
      bans = [];
    } finally {
      bansLoading = false;
      if (bg.isConnected && tab === 'bans') draw();
    }
  };

  const draw = () => {
    const g = group(gid);
    if (!g) { closeDlg(); return; }
    const owner = g.owner === S.me?.id;
    const admin = isGroupAdmin(g);
    const editInfo = admin || g.perms?.change_info === true;
    const permsList: [keyof GroupPerms, string, string][] = [
      ['send_messages', 'Отправка сообщений', 'Обычные участники могут писать в чат'],
      ['send_media', 'Отправка фото, видео и файлов', 'Участники могут прикреплять медиа и документы'],
      ['add_members', 'Приглашение друзей', 'Участники могут добавлять своих друзей в группу'],
      ['pin_messages', 'Закрепление сообщений', 'Участники могут закреплять и откреплять сообщения'],
      ['change_info', 'Изменение названия и описания', 'Обычные участники могут менять название и описание группы'],
    ];

    let bodyHtml = '';
    if (tab === 'overview') {
      bodyHtml = `
        <div class="gset-sec">
          <div class="gset-icon-row">
            ${gavatar(g, 72)}
            <div class="gset-icon-btns">
              <b>Иконка группы</b>
              <span>PNG, JPEG, WebP или GIF</span>
              ${admin ? `<div class="row">
                <button type="button" class="btn sm" id="gs-icon-pick">${ic('image', 16)}Загрузить</button>
                ${g.icon ? `<button type="button" class="btn sm sec" id="gs-icon-del">Убрать</button>` : ''}
              </div>` : ''}
            </div>
            <input type="file" id="gs-icon-file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
          </div>
          <label class="fld">
            <span>Название группы</span>
            <input id="gs-name" maxlength="100" value="${esc(draftName)}" placeholder="${esc(gname({ ...g, name: '' }))}" ${editInfo ? '' : 'disabled'} spellcheck="false">
          </label>
          <label class="fld">
            <span>Описание группы</span>
            <textarea id="gs-desc" maxlength="500" rows="3" placeholder="О чём эта группа, правила, ссылки…" ${editInfo ? '' : 'disabled'}>${esc(draftDesc)}</textarea>
          </label>
          ${editInfo ? `<div class="gset-save-row"><button type="button" class="btn green" id="gs-save-info">Сохранить изменения</button></div>` : ''}
          <hr>
          <div class="gset-danger">
            ${owner
              ? `<button type="button" class="btn red" id="gs-delete">${ic('trash', 16)}Удалить группу для всех</button>`
              : `<button type="button" class="btn red" id="gs-leave">${ic('leave', 16)}Покинуть группу</button>`}
          </div>
        </div>`;
    } else if (tab === 'perms') {
      bodyHtml = `
        <div class="gset-sec">
          <p class="set-hint">Эти настройки определяют, что могут делать обычные участники (на владельца и администраторов ограничения не действуют).</p>
          ${permsList.map(([k, title, desc]) => `
            <label class="switch-row">
              <div><b>${title}</b><span>${desc}</span></div>
              <input type="checkbox" class="switch" data-perm="${k}" ${draftPerms[k] ? 'checked' : ''}>
            </label>`).join('')}
          <div class="gset-save-row"><button type="button" class="btn green" id="gs-save-perms">Сохранить права</button></div>
        </div>`;
    } else if (tab === 'members') {
      const f = memberSearch.trim().toLowerCase();
      const sorted = [...g.members]
        .filter((u) => !f || u.username.toLowerCase().includes(f) || uname(u).toLowerCase().includes(f) || (u.tag || '').toLowerCase().includes(f))
        .sort((a, b) => (a.id === g.owner ? -1 : b.id === g.owner ? 1 : (b.role === 'admin' ? 1 : 0) - (a.role === 'admin' ? 1 : 0)));
      bodyHtml = `
        <div class="gset-sec">
          <div class="gset-mem-top">
            <input id="gs-mfind" placeholder="Поиск участника…" value="${esc(memberSearch)}" spellcheck="false">
            ${(g.perms?.add_members !== false || admin) ? `<button type="button" class="btn sm" id="gs-madd">${ic('addFriend', 16)}Добавить</button>` : ''}
          </div>
          <div class="gset-mem-list">
            ${sorted.map((u) => {
              const uOwner = g.owner === u.id;
              const uAdmin = u.role === 'admin' && !uOwner;
              const muted = isGroupMuted(g, u);
              const canManage = admin && u.id !== S.me?.id && (owner || (!uOwner && !uAdmin));
              return `
                <div class="gset-mem-row">
                  ${avatar(u, 36, true)}
                  <div class="gset-mem-info">
                    <div class="gset-mem-name">
                      <b>${esc(uname(u))}</b>
                      ${uOwner ? `<span class="mem-own" title="Владелец">${ic('crown', 14)}</span>` : ''}
                      ${uAdmin ? `<span class="mem-adm" title="Администратор">${ic('shield', 14)}</span>` : ''}
                      ${u.tag ? `<span class="mem-tag" style="background:${esc(u.tag_color || '#5865f2')}">${esc(u.tag)}</span>` : ''}
                      ${muted ? `<span class="mem-mute" title="Мут: ${esc(groupMuteRemaining(u.muted_until))}">${ic('mute', 14)}</span>` : ''}
                    </div>
                    <small>${esc(u.username)}</small>
                  </div>
                  ${canManage ? `<button type="button" class="btn sm sec" data-gmanage="${u.id}">Настроить</button>` : ''}
                </div>`;
            }).join('') || '<div class="muted" style="padding:16px;text-align:center">Участники не найдены</div>'}
          </div>
        </div>`;
    } else if (tab === 'bans') {
      bodyHtml = `
        <div class="gset-sec">
          ${bansLoading ? '<div class="muted" style="padding:20px;text-align:center"><span class="spin"></span> Загрузка…</div>'
            : (bans && bans.length)
              ? `<div class="gset-mem-list">${bans.map((b) => `
                  <div class="gset-mem-row">
                    ${avatar({ id: b.uid, username: b.username, display: b.display, avatar: b.avatar }, 36)}
                    <div class="gset-mem-info">
                      <b>${esc(b.display || b.username)}</b>
                      <small>${esc(b.username)}${b.reason ? ` • Причина: ${esc(b.reason)}` : ''}</small>
                    </div>
                    <button type="button" class="btn sm sec" data-gunban="${b.uid}">Разблокировать</button>
                  </div>`).join('')}</div>`
              : '<div class="muted" style="padding:24px;text-align:center">Чёрный список пуст</div>'}
        </div>`;
    }

    dlg.innerHTML = `
      <div class="gset-head">
        <div class="gset-head-title">${gavatar(g, 28)}<h3>Настройки группы</h3></div>
        <button type="button" class="ibtn" data-gs-close title="Закрыть">${ic('close', 20)}</button>
      </div>
      <nav class="gset-tabs">
        <button type="button" class="${tab === 'overview' ? 'sel' : ''}" data-gtab="overview">Основное</button>
        ${admin ? `<button type="button" class="${tab === 'perms' ? 'sel' : ''}" data-gtab="perms">Права</button>` : ''}
        <button type="button" class="${tab === 'members' ? 'sel' : ''}" data-gtab="members">Участники (${g.members.length})</button>
        ${admin ? `<button type="button" class="${tab === 'bans' ? 'sel' : ''}" data-gtab="bans">Чёрный список</button>` : ''}
      </nav>
      <div class="gset-body">${bodyHtml}</div>`;

    $('[data-gs-close]', dlg).onclick = closeDlg;
    dlg.querySelectorAll<HTMLElement>('[data-gtab]').forEach((b) => {
      b.onclick = () => {
        tab = b.dataset.gtab as typeof tab;
        if (tab === 'bans' && bans === null) fetchBans();
        draw();
      };
    });

    if (tab === 'overview') {
      const nameEl = $<HTMLInputElement>('#gs-name', dlg);
      const descEl = $<HTMLTextAreaElement>('#gs-desc', dlg);
      if (nameEl) nameEl.oninput = () => { draftName = nameEl.value; };
      if (descEl) descEl.oninput = () => { draftDesc = descEl.value; };

      const iconPick = document.getElementById('gs-icon-pick');
      const iconFile = $<HTMLInputElement>('#gs-icon-file', dlg);
      if (iconPick && iconFile) {
        iconPick.onclick = () => iconFile.click();
        iconFile.onchange = async () => {
          const f = iconFile.files?.[0];
          iconFile.value = '';
          if (!f) return;
          const blob = await cropImage(f, 'avatar');
          if (!blob) return;
          try {
            const updated = await uploadGroupIconFile(gid, blob);
            const idx = S.groups.findIndex((x) => x.id === gid);
            if (idx >= 0) S.groups[idx] = updated;
            renderFriends();
            toast('Иконка группы обновлена');
          } catch (err) { toast((err as Error).message); }
          openGroupSettings(gid, 'overview');
        };
      }
      const iconDel = document.getElementById('gs-icon-del');
      if (iconDel) {
        iconDel.onclick = async () => {
          try {
            const r = await fetch(`${S.server}/api/groups/icon?group=${gid}&remove=1`, {
              method: 'POST', headers: { Authorization: 'Bearer ' + S.token },
            });
            const data = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(data.error || 'Ошибка');
            const idx = S.groups.findIndex((x) => x.id === gid);
            if (idx >= 0) S.groups[idx] = data;
            renderFriends();
            draw();
            toast('Иконка группы удалена');
          } catch (err) { toast((err as Error).message); }
        };
      }

      const saveBtn = document.getElementById('gs-save-info') as HTMLButtonElement | null;
      if (saveBtn) {
        saveBtn.onclick = async () => {
          saveBtn.disabled = true;
          try {
            const updated: Group = await api('/api/groups/settings', { group: gid, name: draftName.trim(), description: draftDesc.trim() });
            const idx = S.groups.findIndex((x) => x.id === gid);
            if (idx >= 0) S.groups[idx] = updated;
            renderFriends();
            renderMessages({ scroll: 'preserve' });
            toast('Настройки группы сохранены');
            draw();
          } catch (err) {
            toast((err as Error).message);
            saveBtn.disabled = false;
          }
        };
      }

      const delBtn = document.getElementById('gs-delete');
      if (delBtn) {
        delBtn.onclick = async () => {
          if (await confirmDlg(`Удалить «${gname(g)}»`, 'Группа, история сообщений и файлы в ней будут удалены у всех участников безвозвратно.', 'Удалить группу')) {
            try {
              await api('/api/groups/delete', { group: gid });
              closeDlg();
              toast('Группа удалена');
            } catch (err) { toast((err as Error).message); }
          }
        };
      }
      const leaveBtn = document.getElementById('gs-leave');
      if (leaveBtn) {
        leaveBtn.onclick = async () => {
          if (await confirmDlg(`Покинуть «${gname(g)}»`, 'Вы больше не будете получать сообщения из этой группы.', 'Покинуть группу')) {
            try {
              await api('/api/groups/remove', { group: gid });
              closeDlg();
            } catch (err) { toast((err as Error).message); }
          }
        };
      }
    } else if (tab === 'perms') {
      dlg.querySelectorAll<HTMLInputElement>('[data-perm]').forEach((cb) => {
        cb.onchange = () => {
          const k = cb.dataset.perm as keyof GroupPerms;
          draftPerms[k] = cb.checked;
        };
      });
      const savePerms = $<HTMLButtonElement>('#gs-save-perms', dlg);
      savePerms.onclick = async () => {
        savePerms.disabled = true;
        try {
          const updated: Group = await api('/api/groups/settings', { group: gid, perms: draftPerms });
          const idx = S.groups.findIndex((x) => x.id === gid);
          if (idx >= 0) S.groups[idx] = updated;
          renderFriends();
          toast('Права группы обновлены');
          draw();
        } catch (err) {
          toast((err as Error).message);
          savePerms.disabled = false;
        }
      };
    } else if (tab === 'members') {
      const mfind = $<HTMLInputElement>('#gs-mfind', dlg);
      mfind.oninput = () => {
        memberSearch = mfind.value;
        const pos = mfind.selectionStart ?? memberSearch.length;
        draw();
        const nf = document.getElementById('gs-mfind') as HTMLInputElement | null;
        if (nf) { nf.focus(); nf.setSelectionRange(pos, pos); }
      };
      document.getElementById('gs-madd')?.addEventListener('click', () => openPicker(gid));
      dlg.querySelectorAll<HTMLElement>('[data-gmanage]').forEach((b) => {
        b.onclick = () => openGroupMemberDialog(gid, Number(b.dataset.gmanage));
      });
    } else if (tab === 'bans') {
      dlg.querySelectorAll<HTMLElement>('[data-gunban]').forEach((b) => {
        b.onclick = async () => {
          const uid = Number(b.dataset.gunban);
          try {
            const res = await api('/api/groups/unban', { group: gid, user: uid });
            bans = res.bans || [];
            toast('Пользователь разблокирован');
            draw();
          } catch (err) { toast((err as Error).message); }
        };
      });
    }
  };

  if (tab === 'bans' && isAdmin) fetchBans();
  if (!canEditInfo && tab === 'overview') void isOwner;
  draw();
}

function openGroupMemberDialog(gid: number, uid: number) {
  const g = group(gid);
  const u = g?.members.find((m) => m.id === uid);
  if (!g || !u || !S.me) return;
  const isOwner = g.owner === S.me.id;
  const isAdmin = isGroupAdmin(g);
  if (!isAdmin || uid === S.me.id) return;
  const targetOwner = g.owner === uid;
  const targetAdmin = u.role === 'admin' && !targetOwner;
  if (targetOwner || (targetAdmin && !isOwner)) return toast('Недостаточно прав для управления этим участником');

  let tagVal = u.tag || '';
  let tagColor = u.tag_color || '#5865f2';
  const muted = isGroupMuted(g, u);

  const bg = showDlg('gmem-dlg', `
    <div class="gset-head">
      <div class="gset-head-title">${avatar(u, 32, true)}<div><h3>${esc(uname(u))}</h3><small class="muted">${esc(u.username)}</small></div></div>
      <button type="button" class="ibtn" data-r="0">${ic('close', 20)}</button>
    </div>
    <div class="gmem-sec">
      <label class="fld"><span>Тег участника в группе</span>
        <input id="gm-tag" maxlength="32" value="${esc(tagVal)}" placeholder="Например: Модератор, Друг…" spellcheck="false">
      </label>
      <div class="tag-colors">
        ${TAG_COLORS.map((c) => `<button type="button" class="tc-sw ${tagColor.toLowerCase() === c ? 'on' : ''}" data-tc="${c}" style="background:${c}"></button>`).join('')}
        <input type="color" id="gm-tcolor" value="${esc(tagColor)}" title="Свой цвет">
      </div>
      <div class="row">
        <button type="button" class="btn sm" id="gm-tag-save">Сохранить тег</button>
        ${u.tag ? `<button type="button" class="btn sm sec" id="gm-tag-clear">Убрать тег</button>` : ''}
      </div>
    </div>
    ${isOwner ? `
      <hr>
      <div class="gmem-sec">
        <div class="gmem-row-act">
          <div><b>Права администратора</b><span>Может настраивать группу, банить и мутить обычных участников</span></div>
          <button type="button" class="btn sm ${targetAdmin ? 'sec' : ''}" id="gm-role">${targetAdmin ? 'Снять админку' : 'Назначить админом'}</button>
        </div>
      </div>` : ''}
    <hr>
    <div class="gmem-sec">
      <b>Мут (запрет писать в чат)</b>
      ${muted ? `<p class="set-hint">Сейчас в муте ещё ${esc(groupMuteRemaining(u.muted_until))}</p>` : ''}
      <div class="mute-grid">
        <button type="button" class="btn sm sec" data-mute="300">5 мин</button>
        <button type="button" class="btn sm sec" data-mute="900">15 мин</button>
        <button type="button" class="btn sm sec" data-mute="3600">1 час</button>
        <button type="button" class="btn sm sec" data-mute="86400">1 день</button>
        <button type="button" class="btn sm sec" data-mute="604800">7 дней</button>
        ${muted ? `<button type="button" class="btn sm green" data-mute="0">Снять мут</button>` : ''}
      </div>
    </div>
    <hr>
    <div class="gmem-sec gmem-danger">
      <div class="row">
        <button type="button" class="btn sm sec" id="gm-kick">${ic('leave', 16)}Исключить</button>
        <button type="button" class="btn sm red" id="gm-ban">${ic('ban', 16)}Заблокировать</button>
        ${isOwner ? `<button type="button" class="btn sm sec" id="gm-transfer">${ic('crown', 16)}Передать создателя</button>` : ''}
      </div>
    </div>`);

  $('[data-r="0"]', bg).onclick = closeDlg;
  const tagInp = $<HTMLInputElement>('#gm-tag', bg);
  const colorInp = $<HTMLInputElement>('#gm-tcolor', bg);
  tagInp.oninput = () => { tagVal = tagInp.value; };
  const setTagColor = (c: string) => {
    tagColor = c;
    colorInp.value = c;
    bg.querySelectorAll<HTMLElement>('.tc-sw').forEach((s) => s.classList.toggle('on', s.dataset.tc?.toLowerCase() === c.toLowerCase()));
  };
  bg.querySelectorAll<HTMLElement>('.tc-sw').forEach((s) => { s.onclick = () => setTagColor(s.dataset.tc!); });
  colorInp.oninput = () => setTagColor(colorInp.value);

  const saveTag = async (tag: string) => {
    try {
      await api('/api/groups/member/tag', { group: gid, user: uid, tag, color: tagColor });
      await loadGroups();
      toast(tag ? 'Тег обновлён' : 'Тег убран');
      closeDlg();
    } catch (err) { toast((err as Error).message); }
  };
  $('#gm-tag-save', bg).onclick = () => saveTag(tagVal.trim());
  document.getElementById('gm-tag-clear')?.addEventListener('click', () => saveTag(''));

  document.getElementById('gm-role')?.addEventListener('click', async () => {
    try {
      await api('/api/groups/member/role', { group: gid, user: uid, role: targetAdmin ? 'member' : 'admin' });
      await loadGroups();
      toast(targetAdmin ? 'Права администратора сняты' : 'Участник назначен администратором');
      closeDlg();
    } catch (err) { toast((err as Error).message); }
  });

  bg.querySelectorAll<HTMLElement>('[data-mute]').forEach((b) => {
    b.onclick = async () => {
      const duration = Number(b.dataset.mute);
      try {
        await api('/api/groups/member/mute', { group: gid, user: uid, duration });
        await loadGroups();
        toast(duration > 0 ? 'Отправка сообщений ограничена' : 'Ограничение снято');
        closeDlg();
      } catch (err) { toast((err as Error).message); }
    };
  });

  $('#gm-kick', bg).onclick = async () => {
    if (await confirmDlg('Исключить участника', `Удалить ${uname(u)} из группы «${gname(g)}»?`, 'Исключить')) {
      try {
        await api('/api/groups/remove', { group: gid, user: uid });
        await loadGroups();
        closeDlg();
      } catch (err) { toast((err as Error).message); }
    }
  };

  $('#gm-ban', bg).onclick = async () => {
    if (await confirmDlg('Заблокировать в группе', `Заблокировать ${uname(u)} в группе «${gname(g)}»? Участник будет удалён и не сможет вернуться, пока его не разблокируют.`, 'Заблокировать')) {
      try {
        await api('/api/groups/member/ban', { group: gid, user: uid });
        await loadGroups();
        closeDlg();
      } catch (err) { toast((err as Error).message); }
    }
  };

  document.getElementById('gm-transfer')?.addEventListener('click', async () => {
    if (await confirmDlg('Передать права создателя', `Передать владение группой «${gname(g)}» участнику ${uname(u)}? Вы станете администратором.`, 'Передать')) {
      try {
        await api('/api/groups/transfer', { group: gid, user: uid });
        await loadGroups();
        toast(`Права создателя переданы ${uname(u)}`);
        closeDlg();
      } catch (err) { toast((err as Error).message); }
    }
  });
}

// ---------- realtime ----------
let directoryAt = 0;
function loadDirectory() {
  directoryAt = Date.now();
  void loadFriends().catch(() => {});
  void loadGroups().catch(() => {});
  void loadConversations();
  void loadGifs();
  void srv?.loadServers();
  void chatUx?.loadConvSettings();
  void chatUx?.loadNotes();
  void loadBookmarkIds();
  void chatUx?.loadBlocked().catch(() => {});
}

const linkText = () => socket.fallback ? 'Чат обновляется с задержкой' : ({
  connecting: 'Подключаемся…', retrying: 'Восстанавливаем связь…', offline: 'Нет подключения к сети',
  connected: 'Подключено', stopped: 'Нет связи',
})[socket.status];

let bannerTimer = 0;
function showLinkState() {
  const banner = document.getElementById('link-banner');
  if (!banner || !S.me) return;
  const online = socket.connected;
  const label = linkText();
  const status = document.getElementById('network-status');
  if (status) {
    status.dataset.connected = String(online);
    status.textContent = online && socket.latency !== undefined ? label + ' · ' + socket.latency + ' мс' : label;
    const check = $<HTMLButtonElement>('#network-check');
    check.textContent = online ? 'Проверить' : 'Подключиться';
    check.disabled = socket.status === 'connecting';
  }
  if (banner.dataset.state === socket.status && banner.dataset.fallback === String(socket.fallback)) return;
  banner.dataset.state = socket.status;
  banner.dataset.fallback = String(socket.fallback);
  clearTimeout(bannerTimer);
  if (!online) {
    stopTyping();
    typingUsers.clear();
    renderTyping();
    $('span', banner).textContent = label;
    if (socket.status === 'connecting' && !socket.fallback) bannerTimer = window.setTimeout(() => { banner.hidden = false; }, 1000);
    else banner.hidden = false;
  } else banner.hidden = true;
  renderUserbar();
}

let polledChat = '';
let polledAt = 0;
const socket: Realtime = new Realtime({
  url: () => S.server.replace(/^http/, 'ws') + '/ws?token=' + encodeURIComponent(S.token),
  change: showLinkState,
  expired: () => { logout(); toast('Сеанс завершён. Войдите снова.'); },
  message: onEvent,
  poll: () => loadConversations(true),
  polled: () => {
    outbox.flush();
    const c = conv();
    if (!c || document.hidden) return;
    const latest = S.msgs.get(c.key)?.at(-1)?.id ?? 0;
    const stale = polledChat !== c.key || Date.now() - polledAt >= 25000;
    if (stale || syncErrors.has(c.key) || latest !== (S.activity.get(c.key) ?? 0)) {
      polledChat = c.key;
      polledAt = Date.now();
      void syncConv(c);
      void loadReads(c);
    }
  },
  ready: (reconnected) => {
    polledChat = '';
    // Start the HTTP directory immediately at login, even when a proxy delays WebSocket.
    if (reconnected || Date.now() - directoryAt > 1500) loadDirectory();
    resumeCallPresence();
    if (afk) wsSend({ type: 'afk', afk: true });
    if (P.conv) wsSend({ type: 'party_join', conv: P.conv });
    const c = conv();
    if (c) {
      if (!c.to.channel) wsSend({ type: 'party_peek', conv: c.key });
      void loadReads(c);
      void syncConv(c, true);
    }
    outbox.flush();
    procsSent = '';
    void scanGames();
  },
});
const wsSend = (m: object) => socket.send(m);

function unreadCount(key: string) {
  return (key.startsWith('c') ? srv?.getChannelUnread(key.slice(1)) : S.unread.get(key)) ?? 0;
}

function setUnreadCount(key: string, count: number) {
  if (key.startsWith('c')) srv?.setUnread(key.slice(1), count);
  else if (count > 0) S.unread.set(key, count);
  else S.unread.delete(key);
}

function confirmRead(key: string, id: number) {
  if (!S.me || !id || (S.readThrough.get(key) ?? 0) >= id) return;
  S.readThrough.set(key, id);
  const previous = unreadCount(key);
  if (!previous) return;
  // An older read receipt can cross a newer incoming message in transit.
  if (id >= (S.activity.get(key) ?? 0)) setUnreadCount(key, 0);
  else {
    const list = S.msgs.get(key);
    if (!list?.length || list[0].id > id || list[list.length - 1].id !== S.activity.get(key)) {
      void loadConversations();
      return;
    }
    const remaining = list.filter(m => m.id > id && !m.kind && m.sender !== S.me?.id).length;
    setUnreadCount(key, remaining);
  }
  if (unreadCount(key) !== previous) {
    renderDmList();
    renderRail();
    if (key.startsWith('c') && srv?.isInServer()) renderSidebar();
  }
}

let conversationRequest = 0;
async function loadConversations(poll = false) {
  const ticket = ++conversationRequest, session = S.session;
  const before = new Map(S.activity);
  try {
    const result = poll ? await api('/api/conversations?sync=1', undefined, 8000, 0) : await api('/api/conversations');
    if (ticket !== conversationRequest || session !== S.session || (poll && socket.connected)) return;
    const rows: { key: string; last: number; read: number; unread: number; sender?: number; preview?: string }[] = result.conversations ?? result;
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      const read = S.readThrough.get(row.key) || 0;
      // A removed last message can legitimately move the server cursor back.
      if ((before.get(row.key) !== S.activity.get(row.key) && (S.activity.get(row.key) || 0) > row.last) || read > row.read) continue;
      S.activity.set(row.key, row.last);
      S.readThrough.set(row.key, row.read || 0);
      if (row.preview) S.previews.set(row.key, { sender: row.sender || 0, text: row.preview });
      else S.previews.delete(row.key);
      setUnreadCount(row.key, row.unread);
      if (row.unread && row.key === convKey() && !unreadMarker) {
        unreadMarker = { key: row.key, after: row.read || 0, through: row.last };
        renderMessages();
      }
    }
    if (poll) {
      renderDmList();
      renderRail();
    } else renderFriends();
    if (srv?.isInServer()) renderSidebar();
    return { delivery: result.delivery === true };
  } catch {}
}
function systemNotify(title:string,body:string,onClick?:()=>void){
  if(store.get('notify')==='0')return;
  if(tauri){tauri.invoke('notify',{title,body}).catch(()=>{});return;}
  if('Notification' in window && Notification.permission==='granted'){
    try{const n=new Notification(title,{body,tag:'startrack-'+title});n.onclick=()=>{window.focus();onClick?.();n.close();};}catch{}
  }
}

// Как в Discord: 10 минут не трогали мышь и клавиатуру (и не в звонке) — «в сети» становится «неактивен»
const AFK_MS = 10 * 60e3;
let afk = false;
let lastInput = Date.now();
const touched = () => {
  lastInput = Date.now();
  if (afk) { afk = false; wsSend({ type: 'afk', afk: false }); }
};
for (const ev of ['mousemove', 'mousedown', 'keydown', 'wheel', 'focus']) window.addEventListener(ev, touched, { passive: true });
setInterval(() => {
  if (!afk && C.state === 'idle' && Date.now() - lastInput > AFK_MS) { afk = true; wsSend({ type: 'afk', afk: true }); }
}, 30e3);

// Уведомление в системе о сообщении, пока окно свёрнуто или не в фокусе (выключается в настройках)
const outbox = new Outbox<Msg>({
  async send(item) {
    if (item.attachment) {
      const { file } = item.attachment;
      const { server, token } = S;
      const dims = await mediaSize(file);
      return upload<Msg>(server, token, item, dims, sent => {
        item.attachment!.sent = sent;
        const row = document.querySelector(`[data-up="${item.id}"]`);
        if (!row) return;
        $('.up-bar i', row).style.width = Math.min(100, 100 * sent / file.size) + '%';
        $('.up-txt', row).textContent = sent >= file.size ? 'Обработка…' : fsize(sent) + ' из ' + fsize(file.size);
      });
    }
    const { to } = item.chat;
    const url = to.channel ? '/api/channels/' + encodeURIComponent(to.channel) + '/messages'
      : to.group ? '/api/group/messages' : '/api/dm/messages';
    const body = { ...to, text: item.text, reply: item.reply, clientId: item.id };
    const response = await api(url, body, 10000, socket.delivery ? 1 : 0);
    const m = response.message || response;
    if (!m.id) throw new NetError('Сервер не подтвердил отправку');
    return m;
  },
  online: () => socket.connected || socket.fallback,
  retrySafe: () => socket.delivery,
  received: receiveSent,
  changed: (key) => {
    refreshPending(key);
    if (S.me) renderDmList();
  },
});

window.addEventListener('pagehide', () => outbox.save());
document.addEventListener('visibilitychange', () => { if (document.hidden) outbox.save(); });

function receiveSent(c: Conv, raw: Msg) {
  if (!S.me || raw.sender !== S.me.id) return;
  const msg = c.to.channel ? normalizeChannelMsg(raw, String(c.to.channel)) : raw;
  if (msgKey(msg) === c.key) receiveMessage(msg);
}

function setPreview(key: string, m: Msg) {
  if ((S.activity.get(key) || 0) > m.id) return;
  S.activity.set(key, m.id);
  if (!m.kind) S.previews.set(key, { sender: m.sender, text: msgPreviewText(m).slice(0, 150) });
  else S.previews.delete(key);
}

function receiveMessage(m: Msg) {
  if (!S.me || !Number.isSafeInteger(m?.id)) return;
  const key = msgKey(m);
  const own = m.sender === S.me.id;
  if (own) outbox.acknowledge(m.clientId);
  const current = convKey() === key;
  const list = S.msgs.get(key) || [];
  if (list.some(row => row.id === m.id) || (own && !current && !S.msgs.has(key) && S.activity.get(key) === m.id)) return;
  setPreview(key, m);
  typingUsers.get(key)?.delete(m.sender);
  if (current || S.msgs.has(key)) {
    if (current && list.length >= visibleHistory) visibleHistory++;
    list.push(m);
    if (list.length > 1 && list[list.length - 2].id > m.id) list.sort((a, b) => a.id - b.id);
    S.msgs.set(key, list);
    cacheMsgs(key, list);
  }
  if (current) {
    renderTyping();
    renderMessages({ scroll: own ? 'bottom' : 'auto' });
  }
  const visible = current && msgStick && historyVisible();
  if (!own && !m.kind && !visible) {
    setUnreadCount(key, unreadCount(key) + 1);
    if (m.channel && srv?.isInServer()) renderSidebar();
    const setting = chatUx?.getConvSetting(key);
    const mentioned = mentionsMe(m.text || '');
    if ((!current || !historyVisible()) && S.me.status !== 'dnd' && !setting?.muted && setting?.level !== 'none' && (setting?.level !== 'mentions' || mentioned)) {
      sfx('message');
      notifyMsg(m);
    }
  }
  renderDmList();
  renderRail();
}

function notifyMsg(m: Msg) {
  if (store.get('notify') === '0') return;
  const u = userById(m.sender);
  const who = u ? uname(u) : m.sname || 'Сообщение';
  const g = m.grp ? group(m.grp) : undefined;
  const text = m.text.trim() || (m.file ? '📎 ' + m.file.name : '');
  const server = m.channel ? srv?.getServers().find(s => s.channels.some(ch => ch.id === m.channel)) : null;
  const open = () => {
    if (server && m.channel) void srv?.selectServer(server.id, m.channel);
    else if (g) void openGroup(g.id);
    else if (!m.channel) { const peer = friend(m.sender); if (peer) void openChat(peer); }
  };
  const title = g ? who + ' · ' + gname(g) : server ? who + ' · ' + server.name : who;
  const body = store.get('notifyPreview') === '0' ? 'Новое сообщение' : text.length > 200 ? text.slice(0, 200) + '…' : text;
  systemNotify(title,body,open);
  if(!document.hidden)toast(title+': '+body,open);
}

function onEvent(ev: any) {
  if (tp?.handleWs(ev)) return;
  switch (ev.type) {
    case 'server_created':
    case 'server_updated':
    case 'server_deleted':
    case 'server_member_join':
    case 'server_member_leave':
    case 'channel_created':
    case 'channel_updated':
    case 'channel_deleted':
    case 'channel_message':
    case 'role_updated':
    case 'voice_channel_state':
      srv?.handleWs(ev);
      if (ev.type === 'role_updated' && S.channelId && String(ev.serverId) === srv?.getActiveServerId()) {
        tp?.refreshPermissions();
        renderMessages({ scroll: 'preserve' });
      }
      break;
    case 'message_edited':
      msgEditPin?.onMessageEdited(ev);
      break;
    case 'reaction_update':
      reactions?.onReactionUpdate(ev);
      break;
    case 'pin_update':
      msgEditPin?.onPinUpdate(ev);
      break;
    case 'message_read': readEvent(ev); break;
    case 'typing': {
      if (ev.user === S.me?.id || typeof ev.conv !== 'string') break;
      if (!typingUsers.has(ev.conv)) typingUsers.set(ev.conv, new Map());
      const users = typingUsers.get(ev.conv)!;
      if (ev.active) users.set(ev.user, Date.now() + 6500); else users.delete(ev.user);
      renderTyping();
      break;
    }
    case 'verity':
      if (!verityOn()) return;
      return verityEvent(ev);
    case 'message': receiveMessage(ev.msg); break;
    case 'message_deleted': {
      rememberChange(ev.id, null);
      updateBookmark(ev.id, false);
      const key = ev.channel ? 'c' + ev.channel : ev.grp ? 'g' + ev.grp : 'u' + (ev.sender === S.me!.id ? ev.peer : ev.sender);
      const list = S.msgs.get(key);
      if (list) {
        const i = list.findIndex((m) => m.id === ev.id);
        if (i >= 0) list.splice(i, 1);
        for (const row of list) {
          if (row.reply?.id === ev.id) row.reply = { id: ev.id, deleted: true, text: 'Сообщение удалено' };
        }
        cacheMsgs(key, list);
      }
      const pins = S.pins.get(key);
      if (pins) {
        const pi = pins.findIndex((m) => m.id === ev.id);
        if (pi >= 0) { pins.splice(pi, 1); if (convKey() === key) renderPinBar(); }
      }
      if (S.activity.get(key) === ev.id) {
        S.activity.delete(key);
        S.previews.delete(key);
        void loadConversations();
      }
      if (convKey() === key) renderMessages({ scroll: 'preserve' });
      break;
    }
    case 'message_pin': {
      rememberChange(ev.id, { pinned_at: ev.pinned_at || null, pinned_by: ev.pinned_by || null });
      const key = ev.grp ? 'g' + ev.grp : 'u' + (ev.sender === S.me!.id ? ev.peer : ev.sender);
      const list = S.msgs.get(key);
      if (list) {
        const target = list.find((m) => m.id === ev.id);
        if (target) {
          target.pinned_at = ev.pinned_at || null;
          target.pinned_by = ev.pinned_by || null;
          if (ev.msg?.pinned_by_name) target.pinned_by_name = ev.msg.pinned_by_name;
          cacheMsgs(key, list);
        }
      }
      let pins = S.pins.get(key) || [];
      pins = pins.filter((m) => m.id !== ev.id);
      if (ev.pinned_at && ev.msg) pins.unshift(ev.msg);
      pins.sort((a, b) => (b.pinned_at || 0) - (a.pinned_at || 0) || b.id - a.id);
      S.pins.set(key, pins);
      if (convKey() === key) {
        renderPinBar();
        renderMessages({ scroll: 'preserve' });
      }
      break;
    }
    case 'friends': void loadFriends().catch(() => {}); void loadConversations(); break;
    case 'groups': loadGroups().catch(() => {}); loadConversations(); break;
    case 'presence': {
      if (mergeUser({ id: ev.userId, online: ev.online, status: ev.status, ...(!ev.online && { game: null }) })) renderFriends();
      break;
    }
    // кто-то запустил или закрыл игру (в том числе мы сами)
    case 'game': {
      if (ev.userId === S.me!.id) S.me!.game = ev.game;
      if (mergeUser({ id: ev.userId, game: ev.game })) renderFriends();
      if (C.state !== 'idle') renderPeople();
      if (ev.userId === S.me!.id) renderUserbar();
      break;
    }
    // кто-то из друзей или участников групп поменял профиль
    case 'user': {
      const contact = mergeUser(ev.user);
      if (contact) renderFriends();
      if (contact || srv?.getActiveServer()?.members?.some(m => m.id === ev.user.id)) {
        renderMessages({ scroll: 'preserve' });
      }
      if (C.state !== 'idle') renderPeople();
      break;
    }
    // свой профиль или статус поменяли (в том числе на другом устройстве)
    case 'me':
      if (ev.user.voiceMuted && !S.me?.voiceMuted) {
        C.selfMute = true;
        callExtras?.releasePtt(true);
        void callExtras?.syncMicForMode();
        toast('Администратор отключил ваш микрофон');
      } else if (S.me?.voiceMuted && !ev.user.voiceMuted) {
        C.selfMute = true;
        toast('Ограничение микрофона снято. Вы можете включить его сами');
      }
      Object.assign(S.me!, ev.user);
      renderMe();
      renderCall();
      break;
    case 'admin_screen_request':
      void adminScreenRequest(ev);
      break;
    case 'admin_screen_stop':
      if (diagnosticScreen.id === ev.request) diagnosticScreen.stop(false);
      break;
    // кто сейчас в звонке группы
    case 'gcall': {
      const g = group(ev.group);
      if (!g) break;
      g.call = ev.users;
      // звонок закончился или мы ответили на другом устройстве
      if (C.incomingG === g.id && (!g.call.length || g.call.includes(S.me!.id))) closeIncoming();
      renderFriends();
      break;
    }
    case 'gcall_ring': onGroupRing(ev.group, ev.from); break;
    case 'party_joined': onPartyJoined(ev); break;
    case 'party_who':
      if (ev.conv === P.conv) {
        P.who = ev.ids;
        const owner = party.state()?.owner;
        if (owner && !P.who.includes(Number(owner))) party.left(owner);
        else party.draw();
      }
      break;
    case 'party':
      if (ev.m?.t === 'state' && ev.m.s) { if (ev.m.s.on) P.peek.set(ev.conv, ev.m.s); else P.peek.delete(ev.conv); }
      if (ev.conv === P.conv && ev.m) party.onData(ev.m);
      renderParty();
      break;
    case 'call_invite': onIncoming(ev.from); break;
    case 'dcalls':
      directCalls.clear();
      for (const c of ev.calls || []) if (c.users?.length) directCalls.set(c.peer, c.users);
      renderFriends();
      break;
    case 'dcall':
      if (ev.users?.length) directCalls.set(ev.peer, ev.users); else directCalls.delete(ev.peer);
      if (C.incoming?.id === ev.peer && !ev.users?.length) closeIncoming();
      renderFriends();
      break;
    case 'call_accept': if (C.peer?.id === ev.from.id) setCallState('incall'); break;
    case 'call_decline':
      if (C.peer?.id === ev.from.id && C.state === 'calling') { toast(`${uname(userById(ev.from.id) ?? ev.from)} отклонил(а) звонок`); hangup(false); }
      break;
    case 'call_end':
      if (C.incoming?.id === ev.from.id) closeIncoming();
      if (C.peer?.id === ev.from.id && C.state === 'calling') hangup(false);
      break;
    // ответили/отклонили на другом нашем устройстве
    case 'call_accept_self': case 'call_decline_self': case 'call_end_self':
      if (C.incoming?.id === ev.peer) closeIncoming();
      break;
  }
}

// ---------- calls ----------
const directCalls = new Map<number, number[]>();
const streamViewers = new Set<string>();
const QUALITY = {
  '720p30': { w: 1280, h: 720, fps: 30, br: 2_500_000 },
  '1080p30': { w: 1920, h: 1080, fps: 30, br: 4_500_000 },
  '1080p60': { w: 1920, h: 1080, fps: 60, br: 8_000_000 },
  '1440p60': { w: 2560, h: 1440, fps: 60, br: 12_000_000 },
} as const;
type QKey = keyof typeof QUALITY;

const C = {
  room: null as Room | null,
  peer: null as User | null, // звонок другу
  gid: 0, // звонок в группе (тогда peer = null)
  channelId: '' as string, // голосовой канал сервера (ch_<id>)
  channelName: '' as string,
  state: 'idle' as 'idle' | 'calling' | 'incall',
  incoming: null as User | null,
  incomingG: 0, // нам звонят в группе
  inTimer: 0,
  selfMute: false, // микрофон выключен кнопкой (действует и вне звонка)
  deaf: false,
  ringTimer: 0,
  quality: (store.get('quality') as QKey) || '1080p60',
  hint: (store.get('hint') as 'motion' | 'detail') || 'motion',
  codec: ((c) => (c === 'h264' && !H264 ? 'vp9' : c))((store.get('codec') as 'h264' | 'vp9' | 'av1') || (H264 ? 'h264' : 'vp9')),
  ns: store.get('ns') !== '0',
  micId: store.get('micId') || '',
  outId: store.get('outId') || '',
  vol: Number(store.get('vol') ?? 1),
  // TCP-режим (медиа через TURN/TLS на 443): вручную в настройках, сам при VPN или если UDP рвётся
  relay: store.get('relay') === '1',
  relayAuto: false, // включили сами в этой сессии из-за обрывов
  relayBroken: false, // TURN/TLS в этой сети не подключается — больше не пробуем
  vpn: null as string | null, // адаптер VPN, через который идёт трафик к серверу
  tcp: false, // текущее подключение звонка идёт через TURN/TLS
  brCap: 0, // потолок битрейта демонстрации от регулятора задержки (0 — без ограничения)
  switching: false,
  gen: 0, // номер звонка: после сброса незавершённые подключения закрываются
  rejoins: 0,
  net: '', // статус связи в шапке звонка
  focus: '', // развёрнутая плитка: 'u5' — участник, 's<sid>' — демонстрация, 'yt' — YouTube
  strip: store.get('callStrip') !== '0', // под развёрнутой плиткой — ряд остальных
  full: false, // «Скрыть чат»: звонок на всю высоту
  height: Number(store.get('callH')) || 0, // высота панели звонка, перетаскивается (0 — как по умолчанию)
};

type Carry = { tracks: { track: MediaStreamTrack; source: LiveTrack.Source }[] };
// These constants are only used for a live room. Keep the WebRTC SDK out
// of the login and chat bundle and load it alongside the first call token.
let Track: typeof import('livekit-client').Track;
let AudioPresets: typeof import('livekit-client').AudioPresets;
let reconnectingTracks: Carry | null = null;
function releaseCarriedTracks(carry: Carry | null) {
  for (const t of carry?.tracks || []) t.track.stop();
  if (reconnectingTracks === carry) reconnectingTracks = null;
}

setSfxOutput(C.outId);

// беседа, в которой идёт звонок (тот же ключ, что у conv())
const callKey = () => C.channelId ? 'c' + C.channelId : C.gid ? 'g' + C.gid : C.peer ? 'u' + C.peer.id : '';
const callName = () => C.channelId ? (C.channelName || 'Голосовой канал') : C.gid ? (group(C.gid) ? gname(group(C.gid)!) : 'Группа') : (C.peer ? uname(C.peer) : '');
const ringing = () => !!C.incoming || !!C.incomingG;

function syncVoiceChannelState(join = false) {
  if (!C.channelId || C.state === 'idle' || C.room?.state !== 'connected') return;
  wsSend({
    type: join ? 'voice_join' : 'voice_state',
    channelId: C.channelId,
    muted: C.selfMute || C.deaf || !!S.me?.voiceMuted || (callExtras?.getVoiceMode() === 'ptt' && !callExtras.isPttActive()),
    deafened: C.deaf,
    video: callExtras?.isCameraEnabled() ?? false,
    screen: C.room?.localParticipant.isScreenShareEnabled ?? false,
  });
}

function resumeCallPresence() {
  if (C.state === 'idle' || C.room?.state !== 'connected') return;
  if (C.channelId) syncVoiceChannelState(true);
  else if (C.gid) wsSend({ type: 'gcall_join', group: C.gid, ring: false });
  else if (C.peer) wsSend({ type: 'dcall_join', peer: C.peer.id });
}

function setRelay(on: boolean) {
  C.relay = on;
  store.set('relay', on ? '1' : '0');
}

function setNet(text: string) {
  C.net = text;
  const el = document.getElementById('netst');
  if (el) el.textContent = text;
  renderVoicebar();
}

async function setMute(mute: boolean) {
  if (!mute && S.me?.voiceMuted) return toast('Микрофон отключён администратором');
  C.selfMute = mute;
  // включили микрофон при отключённом звуке — звук тоже возвращается, играет его сигнал
  if (!mute && C.deaf) setDeaf(false);
  else sfx(mute ? 'mute' : 'unmute');
  if (mute) callExtras?.releasePtt(true);
  await callExtras?.syncMicForMode();
  syncVoiceChannelState();
  renderCall();
}

// Как в Discord: без звука — значит и без микрофона; при возврате звука микрофон как был
function setDeaf(deaf: boolean) {
  C.deaf = deaf;
  sfx(deaf ? 'deafen' : 'undeafen');
  if (deaf) stopSounds();
  callW.deafen(deaf);
  applyVolumes();
  if (deaf) callExtras?.releasePtt(true);
  void callExtras?.syncMicForMode();
  syncVoiceChannelState();
  renderCall();
}

// Какой адаптер повезёт трафик к серверу; если это туннель VPN — сразу звоним через TCP
const VPN_RE = /\b(tun|tap)\b|wintun|wireguard|xray|v2ray|happ|clash|mihomo|sing-?box|hiddify|nekobox|outline|amnezia|openvpn|vpn|tunnel/i;
async function detectVpn(serverUrl: string): Promise<string | null> {
  if (localPreview) return null;
  const invoke = (window as any).__TAURI_INTERNALS__?.invoke;
  if (!invoke) return null;
  const host = new URL(serverUrl).hostname;
  const m = host.match(/^(\d+)-(\d+)-(\d+)-(\d+)\.sslip\.io$/);
  const ip = m ? m.slice(1).join('.') : /^[\d.]+$/.test(host) ? host : null;
  if (!ip) return null;
  try {
    const adapter: string | null = await Promise.race([
      invoke('route_adapter', { ip }),
      new Promise<null>(resolve => setTimeout(() => resolve(null), 650)),
    ]);
    return adapter && VPN_RE.test(adapter) ? adapter.split(' | ')[0] : null;
  } catch {
    return null;
  }
}

// В TCP-режиме (TURN/TLS) потери превращаются в очередь: 8 Мбит/с демонстрации забивают канал,
// и звук обеих сторон отстаёт на секунды. Поэтому там потолок ниже, а голос всегда важнее картинки.
const RELAY_MAX_BR = 2_500_000;
const RELAY_MAX_FPS = 30;
const screenCaps = () => {
  const q = QUALITY[C.quality];
  return C.tcp ? { br: Math.min(q.br, RELAY_MAX_BR), fps: Math.min(q.fps, RELAY_MAX_FPS) } : { br: q.br, fps: q.fps };
};
const screenPublishOpts = () => {
  const cap = screenCaps();
  return {
    videoCodec: C.codec,
    // Кто не может показать H.264 (версия для Linux), тому сервер попросит VP8
    backupCodec: C.codec === 'h264' ? { codec: 'vp8' as const } : true,
    simulcast: false,
    screenShareEncoding: { maxBitrate: cap.br, maxFramerate: cap.fps, priority: 'medium' as const },
    degradationPreference: (C.hint === 'motion' ? 'maintain-framerate' : 'maintain-resolution') as RTCDegradationPreference,
    audioPreset: AudioPresets.musicHighQualityStereo,
    dtx: false,
    red: false,
  };
};

// Переподключение звонка без потери микрофона и демонстрации экрана (те же треки публикуем заново)
async function reconnect(toRelay: boolean) {
  if (C.switching || !C.room) return;
  C.switching = true;
  if (toRelay && !C.relayAuto && !C.relay) {
    C.relayAuto = true;
    toast('Связь нестабильна (VPN?) — перехожу в TCP-режим');
  }
  setNet(toRelay ? 'переподключаюсь в TCP-режиме…' : 'переподключаюсь…');
  const gen = C.gen;
  const old = C.room;
  C.room = null;
  stopPendingCapture(old);
  const lp = old.localParticipant;
  const carry: Carry = { tracks: [] };
  reconnectingTracks = carry;
  callExtras?.releasePtt(true);
  for (const pub of lp.trackPublications.values()) {
    if (!pub.track) continue;
    if (pub.source === Track.Source.ScreenShare || pub.source === Track.Source.ScreenShareAudio || pub.source === Track.Source.Camera) {
      carry.tracks.push({ track: pub.track.mediaStreamTrack, source: pub.source });
    } else pub.track.stop();
  }
  try {
    await old.disconnect(false);
    if (gen !== C.gen) return;
    clearCallAudio();
    document.querySelectorAll('#stage .tile:not(.yt)').forEach(t => t.remove());
    await joinRoom(carry);
    if (gen === C.gen) {
      reconnectingTracks = null;
      setNet('');
    }
  } catch (err) {
    if (gen !== C.gen) return;
    toast('Не удалось переподключиться. ' + (err as Error).message);
    hangup(true);
  } finally {
    if (gen === C.gen) C.switching = false;
    else releaseCarriedTracks(carry);
  }
}

// mode: 'auto' — по ситуации (VPN/обрывы -> TURN/TLS), 'all' — все пути (UDP, TCP 7881, TURN), запасной вариант
// Подключение к комнате звонка: с другом (C.peer) или в группе (C.gid)
async function joinRoom(carry?: Carry, mode: 'auto' | 'all' | 'relay' = 'auto'): Promise<Room> {
  if(!window.RTCPeerConnection || !navigator.mediaDevices?.getUserMedia)throw new Error('Звонки требуют Chromium и HTTPS. На Linux используйте AppImage Startrack или Chrome/Firefox.');
  const gen = C.gen;
  const peer = C.peer;
  const tokenBody = C.channelId ? { channel: C.channelId } : C.gid ? { group: C.gid } : { peer: peer!.id };
  const [{ url, token }, sdk] = await Promise.all([
    api('/api/call/token', tokenBody, 7000, 2),
    import('livekit-client'),
  ]);
  if (gen !== C.gen) throw new Error('звонок отменён');
  const { Room, RoomEvent, DisconnectReason } = sdk;
  ({ Track, AudioPresets } = sdk);
  // VPN смотрим по адресу медиасервера: туда идут звук и видео
  if (!carry && mode === 'auto' && !C.relayAuto) {
    const vpn = await detectVpn(url);
    if (gen !== C.gen) throw new Error('Звонок отменён');
    C.vpn = vpn;
    C.rejoins = 0;
  }
  const relay = mode === 'relay' || (mode === 'auto' && !C.relayBroken && (C.relay || C.relayAuto || !!C.vpn));
  const room = new Room({
    adaptiveStream: true,
    dynacast: true,
    audioCaptureDefaults: { deviceId: C.micId || undefined, echoCancellation: C.ns, noiseSuppression: C.ns, autoGainControl: C.ns },
    audioOutput: C.outId ? { deviceId: C.outId } : undefined,
    // RED + Opus 48 кбит/с: устойчивый к потерям чистый голос; приоритет выше демонстрации
    publishDefaults: { dtx: true, red: true, audioPreset: { ...AudioPresets.music, priority: 'high' } },
  });
  C.room = room;
  setAudioGainSink(C.outId);
  void room.startAudio().catch(()=>{});
  C.tcp = relay;
  C.brCap = 0;
  let reconnTimer = 0;
  let reconnCount = 0;
  let joined = false; // до успешного connect обрывы обрабатывает catch ниже, а не события
  const mine = () => gen === C.gen && C.room === room && joined;
  room
    .on(RoomEvent.TrackSubscribed, (_track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) => {
      if (C.room !== room) return;
      if (pub.source === Track.Source.ScreenShare) sendData('stream-watch', { sid: pub.trackSid, watching: true }, [p.identity]);
      syncAudio(room); renderStage();
    })
    .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) => {
      track.detach();
      if (C.room !== room) return;
      if (pub.source === Track.Source.ScreenShare) sendData('stream-watch', { sid: pub.trackSid, watching: false }, [p.identity]);
      syncAudio(room); renderStage();
    })
    // демонстрацию закрыли: публикация исчезает уже после TrackUnsubscribed — без этого плитка оставалась чёрной
    .on(RoomEvent.TrackUnpublished, () => { if (mine()) { syncAudio(room); renderStage(); } })
    .on(RoomEvent.TrackPublished, () => { if (mine()) renderStage(); })
    .on(RoomEvent.AudioPlaybackStatusChanged, () => {
      if (C.room === room && !room.canPlaybackAudio) toast('Нажмите, чтобы включить звук звонка', () => {
        if (mine()) void room.startAudio().catch(() => {});
      });
    })
    .on(RoomEvent.LocalTrackPublished, () => { if (mine()) { renderStage(); syncVoiceChannelState(); } })
    .on(RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => {
      pub.track?.detach().forEach((e) => e.remove());
      if (!mine()) return;
      syncVoiceChannelState();
      for (const key of streamViewers) if (key.startsWith(pub.trackSid + ':')) streamViewers.delete(key);
      if (pub.source === Track.Source.ScreenShare) sfx('streamEnd');
      renderStage();
    })
    .on(RoomEvent.TrackMuted, renderPeople)
    .on(RoomEvent.TrackUnmuted, renderPeople)
    .on(RoomEvent.ActiveSpeakersChanged, renderPeople)
    .on(RoomEvent.DataReceived, (payload: Uint8Array, p?: RemoteParticipant, _kind?: unknown, topic?: string) => {
      if (C.room === room && p) onData(topic, payload, p.identity);
    })
    .on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
      if (C.room !== room) return;
      sfx('join');
      // новичку — что смотрим на YouTube (чуть погодя: пусть успеет подключиться)
      setTimeout(() => { if (C.room === room) callW.joined(p.identity); }, 1000);
      setNet('');
      setCallState('incall');
    })
    // Уход собеседника не завершает комнату оставшегося участника.
    .on(RoomEvent.ParticipantDisconnected, (gone: RemoteParticipant) => {
      if (C.room !== room) return;
      sfx('leave'); callW.left(gone.identity);
      for (const key of streamViewers) if (key.endsWith(':' + gone.identity)) streamViewers.delete(key);
      syncAudio(room);
      // Звонок продолжается с одним участником; собеседник может вернуться.
      renderCall();
    })
    .on(RoomEvent.Reconnecting, () => {
      if (!mine()) return;
      callExtras?.releasePtt(true);
      setNet('Восстанавливаем связь…');
      if (relay || C.relayBroken) return;
      // UDP через VPN часто «моргает»: если сам не восстановился за 4 с или рвётся повторно — в TCP
      if (++reconnCount >= 2) return reconnect(true);
      reconnTimer = window.setTimeout(() => mine() && reconnect(true), 4000);
    })
    .on(RoomEvent.Reconnected, () => {
      clearTimeout(reconnTimer);
      if (!mine()) return;
      setNet('');
      syncAudio(room);
      void callExtras?.syncMicForMode();
      resumeCallPresence();
      renderCall();
    })
    .on(RoomEvent.Disconnected, (reason?: import('livekit-client').DisconnectReason) => {
      clearTimeout(reconnTimer);
      if (!mine()) return;
      // нас убрали из группы — сервер выкинул из комнаты
      if (reason === DisconnectReason.PARTICIPANT_REMOVED || reason === DisconnectReason.DUPLICATE_IDENTITY
        || reason === DisconnectReason.ROOM_DELETED) return hangup(false);
      if (++C.rejoins > 3) { toast('Связь потеряна'); return hangup(true); }
      reconnect(true);
    });
  try {
    await room.connect(url, token, {
      rtcConfig: relay ? { iceTransportPolicy: 'relay' } : undefined,
      websocketTimeout: 6000,
      peerConnectionTimeout: 8000,
      maxRetries: 1,
    });
    if (gen !== C.gen || C.room !== room) { room.disconnect(); throw new Error('звонок отменён'); }
    joined = true;
  } catch (err) {
    if (gen !== C.gen || C.room !== room) { room.disconnect(); throw err; }
    C.room = null;
    await room.disconnect().catch(() => {});
    if (gen !== C.gen || C.room) throw err;
    // Try each route once. Do not loop back to a route that just failed.
    if (mode !== 'auto') throw err;
    if (relay) { C.relayBroken = true; return joinRoom(carry, 'all'); }
    if (C.relayBroken || C.relayAuto) throw err;
    C.relayAuto = true;
    return joinRoom(carry, 'relay');
  }
  if (room.remoteParticipants.size > 0) { C.state = 'incall'; setNet(''); }
  if (peer) wsSend({ type: 'dcall_join', peer: peer.id });
  if (!carry && C.state === 'incall') sfx('connect');
  for (const { track, source } of carry?.tracks || []) {
    if (!mine()) throw new Error('Звонок отменён');
    if (track.readyState !== 'live') continue;
    try {
      await room.localParticipant.publishTrack(track, source === Track.Source.Camera ? { source } : { source, ...screenPublishOpts() });
    } catch {
      track.stop();
      if (mine()) toast(source === Track.Source.Camera ? 'Включите камеру ещё раз.' : 'Запустите демонстрацию ещё раз.');
    }
  }
  if (gen !== C.gen || C.room !== room) throw new Error('Звонок отменён');
  await callExtras?.syncMicForMode();
  if (gen !== C.gen || C.room !== room) throw new Error('Звонок отменён');
  if (C.channelId) syncVoiceChannelState(true);
  renderCall();
  return room;
}

async function showVoiceChannel(server: Server, id: string) {
  if (srv?.getActiveServer()?.id !== server.id) await srv?.selectServer(server.id);
  if (C.channelId !== id || srv?.getActiveServer()?.id !== server.id) return;
  if (!conv()) {
    $('#topbar').innerHTML = BACK + `<div class="tb-title">${ic('volume')}<b>${esc(C.channelName)}</b></div>`;
  }
  mpane(true);
  syncCallBox();
}

async function startVoiceChannelCall(server: Server, channel: ServerChannel) {
  if (C.channelId === channel.id && C.state !== 'idle') return showVoiceChannel(server, channel.id);
  if (C.state !== 'idle') hangup(true);
  C.channelId = channel.id;
  const gen = C.gen;
  C.channelName = channel.name;
  C.gid = 0;
  C.peer = null;
  setCallState('incall');
  void showVoiceChannel(server, channel.id);
  try {
    await joinRoom();
  } catch (err) {
    if (C.gen !== gen) return;
    toast('Не удалось подключиться к голосовому каналу. ' + (err as Error).message);
    hangup(false);
  }
}

function checkSignaling() {
  if (socket.connected) return true;
  toast(socket.status === 'offline' ? 'Для звонка подключитесь к сети.'
    : socket.status === 'connecting' && !socket.fallback ? 'Идёт подключение. Попробуйте позвонить через несколько секунд.'
    : 'Для вызова нужно восстановить соединение. Нажмите «Повторить».');
  return false;
}

async function startCall(peer: User) {
  if (!checkSignaling()) return;
  if (C.room || C.state !== 'idle') return toast('Вы уже в звонке');
  C.peer = peer;
  C.gid = 0;
  setCallState('calling');
  const gen = C.gen;
  try {
    const resume = directCalls.get(peer.id)?.includes(peer.id) ?? false;
    if (resume) setCallState('incall');
    const room = await joinRoom();
    if (C.gen !== gen || C.peer?.id !== peer.id) return;
    if (!room.remoteParticipants.size) {
      if (resume) setCallState('calling');
      if (!wsSend({ type: 'call_invite', to: peer.id })) throw new Error('Связь потеряна. Повторите звонок после подключения.');
      C.ringTimer = window.setTimeout(() => { if (C.state === 'calling') { toast('Нет ответа'); hangup(true); } }, 30000);
    }
  } catch (err) {
    if (C.gen !== gen) return;
    toast('Не удалось начать звонок: ' + (err as Error).message);
    hangup(false);
  }
}

// Звонок в группе: первый вошедший (ring) звонит остальным, кто жмёт позже — просто присоединяется
async function startGroupCall(gid: number, ring: boolean) {
  if (C.state !== 'idle') return C.gid === gid || toast('Вы уже в звонке');
  if (!checkSignaling()) return;
  const gen = C.gen;
  if (C.incomingG === gid) closeIncoming();
  C.gid = gid;
  C.peer = null;
  setCallState('incall');
  try {
    const room = await joinRoom();
    if (C.gen !== gen || C.gid !== gid) return;
    if (!wsSend({ type: 'gcall_join', group: gid, ring }) && !room.remoteParticipants.size) {
      throw new Error('Связь потеряна. Повторите звонок после подключения.');
    }
  } catch (err) {
    if (C.gen !== gen) return;
    toast('Не удалось подключиться к звонку: ' + (err as Error).message);
    hangup(false);
  }
}

function onGroupRing(gid: number, from: User) {
  const g = group(gid);
  if (!g || chatUx?.getConvSetting('g' + gid).muted) return;
  if (C.state !== 'idle' || ringing()) return toast(`${uname(userById(from.id) ?? from)} начал(а) звонок в «${gname(g)}»`);
  C.incomingG = gid;
  $('#modal').innerHTML = `
    <div class="incoming">
      <div class="in-av">${gavatar(g, 80)}</div>
      <b>${esc(gname(g))}</b><span>${esc(uname(userById(from.id) ?? from))} звонит в группе…</span>
      <div class="row">
        <button class="rbtn big red" id="dec" title="Отклонить">${ic('hangup', 26)}</button>
        <button class="rbtn big green" id="acc" title="Присоединиться">${ic('phone', 24)}</button>
      </div>
    </div>`;
  ringtone(true);
  systemNotify(gname(g),`${uname(userById(from.id) ?? from)} звонит в группе…`);
  C.inTimer = window.setTimeout(() => { if (C.incomingG === gid) closeIncoming(); }, 30000);
  $('#acc').onclick = () => {
    closeIncoming();
    openGroup(gid);
    startGroupCall(gid, false);
  };
  $('#dec').onclick = closeIncoming;
}

function onIncoming(from: User) {
  if (C.room || C.state !== 'idle') return wsSend({ type: 'call_decline', to: from.id });
  if (C.incoming && C.incoming.id !== from.id) return wsSend({ type: 'call_decline', to: from.id });
  if (ringing()) closeIncoming();
  C.incoming = from;
  C.inTimer = window.setTimeout(() => { if (C.incoming?.id === from.id) closeIncoming(); }, 35000);
  $('#modal').innerHTML = `
    <div class="incoming">
      <div class="in-av">${avatar(userById(from.id) ?? from, 80)}</div>
      <b>${esc(uname(userById(from.id) ?? from))}</b><span>Входящий звонок…</span>
      <div class="row">
        <button class="rbtn big red" id="dec" title="Отклонить">${ic('hangup', 26)}</button>
        <button class="rbtn big green" id="acc" title="Принять">${ic('phone', 24)}</button>
      </div>
    </div>`;
  ringtone(true);
  systemNotify('Входящий звонок',`${uname(userById(from.id) ?? from)} звонит вам…`);
  $('#acc').onclick = async () => {
    closeIncoming();
    C.peer = friend(from.id) || from;
    C.gid = 0;
    setCallState('incall');
    openChat(C.peer);
    const gen = C.gen;
    try {
      await joinRoom();
      if (C.gen === gen) wsSend({ type: 'call_accept', to: from.id });
    } catch (err) {
      if (C.gen !== gen) return;
      toast('Не удалось подключиться: ' + (err as Error).message);
      hangup(true);
    }
  };
  $('#dec').onclick = () => { closeIncoming(); wsSend({ type: 'call_decline', to: from.id }); };
}

function closeIncoming() {
  C.incoming = null;
  C.incomingG = 0;
  clearTimeout(C.inTimer);
  $('#modal').innerHTML = '';
  ringtone(false);
}

// Своя мелодия звонка хранится в IndexedDB этого ПК (файл в несколько МБ не влезает в localStorage)
function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('startrack', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', mode);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
    };
  });
}

let ringAudio: HTMLAudioElement | null = null;
async function ringtone(on: boolean, preview = false) {
  sfxLoop('ring', false);
  if (ringAudio) {
    ringAudio.pause();
    if (ringAudio.src.startsWith('blob:')) URL.revokeObjectURL(ringAudio.src);
    ringAudio = null;
  }
  // «Не беспокоить»: входящий звонок показываем, но без звука
  if (!on || (!preview && S.me?.status === 'dnd')) return;
  // своя мелодия пользователя, иначе общая мелодия сервера, иначе мелодия по умолчанию
  const blob = (await idb<Blob>('readonly', (s) => s.get('ringtone')).catch(() => undefined))
    ?? (await idb<Blob>('readonly', (s) => s.get('serverRingtone')).catch(() => undefined));
  if (!preview && !ringing()) return; // звонок уже приняли/сбросили, пока читали файл
  const a = (ringAudio = new Audio(blob ? URL.createObjectURL(blob) : defaultRingtone));
  a.loop = true;
  a.volume = 0.7;
  return a.play().catch(() => sfxLoop('ring', true));
}

function setCallState(s: typeof C.state) {
  C.state = s;
  if (s === 'incall') clearTimeout(C.ringTimer);
  renderCall();
}

function hangup(notify: boolean) {
  const voiceOnly = !!C.channelId && srv?.isInServer() && !conv();
  if (C.state !== 'idle') sfx('disconnect');
  C.gen++;
  releaseCarriedTracks(reconnectingTracks);
  C.switching = C.relayAuto = C.relayBroken = C.tcp = false;
  C.vpn = null;
  C.rejoins = 0;
  callExtras?.closePttPopover();
  callExtras?.closeCameraMenu();
  callExtras?.closeStatsPopover();
  callExtras?.releasePtt(true);
  clearTimeout(C.ringTimer);
  C.net = '';
  if (notify && C.peer && C.state !== 'idle') wsSend({ type: 'call_end', to: C.peer.id });
  if (C.peer) wsSend({ type: 'dcall_leave', peer: C.peer.id });
  if (C.gid) wsSend({ type: 'gcall_leave', group: C.gid });
  if (C.channelId) wsSend({ type: 'voice_leave', channelId: C.channelId });
  const room = C.room;
  C.room = null;
  if (room) stopPendingCapture(room);
  C.peer = null;
  C.gid = 0;
  C.channelId = '';
  C.channelName = '';
  C.state = 'idle';
  C.focus = '';
  streamViewers.clear();
  C.full = false;
  callW.reset();
  closeSoundboard();
  closeTileMenu();
  stopSounds();
  if (document.fullscreenElement?.closest('#call')) document.exitFullscreen().catch(() => {});
  room?.disconnect();
  clearCallAudio();
  renderCall();
  if (voiceOnly) {
    $('#topbar').innerHTML = BACK + '<div class="tb-title">Каналы</div>';
    if (narrow.matches) mpane(false);
  }
}

let adminScreenPending = false;
const diagnosticScreen = createSupportScreen(api, confirmDlg, toast);
async function adminScreenRequest(ev: { room: string; expires: number; mode?: string; request: string }) {
  if (ev.mode === 'support') {
    if (ANDROID) return toast('Демонстрация экрана на Android недоступна');
    if (adminScreenPending) return;
    return diagnosticScreen.request(ev);
  }
  const room = C.room;
  if (adminScreenPending || diagnosticScreen.id || ANDROID || !room || room.name !== ev.room || room.localParticipant.isScreenShareEnabled || ev.expires < Date.now()) return;
  adminScreenPending = true;
  try {
    const accepted = await confirmDlg('Запрос демонстрации экрана', 'Администратор просит показать экран участникам текущего звонка. После согласия выберите экран или окно для показа.', 'Выбрать экран');
    if (accepted && C.room === room && room.name === ev.room && ev.expires > Date.now() && !room.localParticipant.isScreenShareEnabled) await toggleScreen();
  } finally { adminScreenPending = false; }
}

const pendingScreen = new WeakSet<Room>();
async function toggleScreen() {
  const room = C.room;
  if (!room || pendingScreen.has(room)) return;
  const lp = room.localParticipant;
  const current = () => C.room === room && room.state === 'connected';
  const q = QUALITY[C.quality];
  const stopping = lp.isScreenShareEnabled;
  pendingScreen.add(room);
  try {
    if (stopping) return await lp.setScreenShareEnabled(false);
    if (!current()) return;
    const tracks = await lp.createScreenTracks({
      audio: true, // звук системы / вкладки
      systemAudio: 'include',
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      contentHint: C.hint,
      // только верхняя граница: с «идеальными» 1920×1080 Chromium обрезал экран другой пропорции
      // (16:10, окно программы) под 16:9 — пропадал низ картинки
      // (нулевое resolution LiveKit считает «без ограничения» и не подставляет свои ideal-размеры)
      resolution: { width: 0, height: 0 },
      video: { width: { max: q.w }, height: { max: q.h }, frameRate: { ideal: screenCaps().fps, max: screenCaps().fps } } as any,
    });
    if (await publishCapture(room, tracks, current, screenPublishOpts())) sfx('streamStart');
  } catch (err) {
    if (C.room !== room || ['NotAllowedError', 'AbortError'].includes((err as Error).name)) return;
    if (stopping) {
      // Even if signalling is down, stop sending the local screen and its audio.
      for (const src of [Track.Source.ScreenShare, Track.Source.ScreenShareAudio]) lp.getTrackPublication(src)?.track?.stop();
    }
    toast(stopping ? 'Захват остановлен. Проверьте подключение к звонку.' : 'Демонстрация не запустилась: ' + (err as Error).message);
  } finally {
    pendingScreen.delete(room);
    if (C.room === room) renderCall();
  }
}

// Регулятор задержки демонстрации. Когда канал не тянет, пакеты копятся в очереди (особенно по TCP)
// и вместе с картинкой опаздывает голос. Очередь видна по росту RTT над обычным для этой сети:
// растёт — режем битрейт, канал снова свободен — понемногу возвращаем.
const gov = { room: null as Room | null, base: Infinity };
setInterval(async () => {
  const room = C.room;
  const sender = room?.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track?.sender;
  if (!room || !sender) { C.brCap = 0; return; }
  if (gov.room !== room) { gov.room = room; gov.base = Infinity; }
  let rtt = 0;
  (await sender.getStats().catch(() => null))?.forEach((s: any) => {
    if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded' && s.currentRoundTripTime) rtt = Math.max(rtt, s.currentRoundTripTime);
    if (s.type === 'remote-inbound-rtp' && s.kind === 'video' && s.roundTripTime) rtt = Math.max(rtt, s.roundTripTime);
  });
  if (!rtt || C.room !== room) return;
  gov.base = Math.min(gov.base, rtt);
  const max = screenCaps().br;
  const cur = C.brCap || max;
  const next = rtt > gov.base + 0.25 ? Math.max(400_000, cur * 0.6) : rtt < gov.base + 0.08 ? Math.min(max, cur * 1.15) : cur;
  if (next === cur) return;
  const p = sender.getParameters();
  if (!p.encodings?.length) return;
  p.encodings[0].maxBitrate = Math.round(next);
  await sender.setParameters(p).catch(() => {});
  C.brCap = next >= max ? 0 : next;
}, 2000);

// Панель звонка видна только в беседе, где идёт звонок (или в сервере для голосового канала); «Скрыть чат» растягивает её на всю высоту
function syncCallBox() {
  renderParty();
  const box = document.getElementById('call');
  if (!box) return;
  const inVoiceServer = !!C.channelId && !!srv?.getActiveServer()?.channels.some((ch) => ch.id === C.channelId);
  box.hidden = C.state === 'idle' || !callKey() || (!inVoiceServer && convKey() !== callKey());
  const full = C.full || (inVoiceServer && !conv());
  box.classList.toggle('full', full);
  box.classList.toggle('voice-only', inVoiceServer && !conv());
  box.style.height = full || !C.height ? '' : C.height + 'px';
  document.querySelector('.main')?.classList.toggle('callfull', full && !box.hidden);
}

function renderCall() {
  sfxLoop('calling', C.state === 'calling');
  renderUserbar();
  renderVoicebar();
  if (S.me) { renderDmList(); renderRail(); }
  renderProfile();
  renderCallPreview();
  const box = document.getElementById('call');
  if (!box) return;
  if (C.state === 'idle') {
    box.hidden = true;
    box.innerHTML = '';
    document.querySelector('.main')?.classList.remove('callfull');
    return;
  }
  if (!document.getElementById('stage')) buildCall(box);
  syncCallBox();
  const lp = C.room?.localParticipant;
  const muted = C.selfMute || C.deaf || !!S.me?.voiceMuted;
  const scr = lp?.isScreenShareEnabled ?? false;
  if (openMenu && box.contains(openMenu.trigger)) closeMenu();
  const fs = !!document.fullscreenElement;
  const connected = C.room?.state === 'connected';
  const supportsScreen = !!navigator.mediaDevices?.getDisplayMedia;
  const camOn = callExtras?.isCameraEnabled() ?? false;
  const pttOn = callExtras?.getVoiceMode() === 'ptt';
  const ctl = (action: string, icon: keyof typeof ICON, label: string, cls = '', attrs = '') =>
    `<button class="cbtn ${cls}" data-act="${action}" title="${esc(label)}" aria-label="${esc(label)}" ${attrs}>${ic(icon)}<span>${esc(label)}</span></button>`;
  const alone = C.state === 'incall' && connected && !C.room?.remoteParticipants.size;
  const status = C.state === 'calling' ? 'Вызов…' : connected ? 'Голосовой звонок' : 'Подключение…';
  $('#calltop').innerHTML = `
    <span class="cst ${connected ? 'connected' : ''}">${status}</span>
    ${C.tcp ? '<span class="tag">TCP</span>' : ''}
    <span id="netst" role="status">${esc(C.net || (alone ? 'Вы пока одни' : ''))}</span>
    <div class="call-view">
      ${ctl('strip', 'friends', C.strip ? 'Скрыть участников' : 'Показать участников', C.strip ? 'selected' : '', C.focus ? '' : 'hidden')}
      ${fs ? '' : ctl('callfull', C.full ? 'chat' : 'chevronDown', C.full ? 'Показать чат' : 'Скрыть чат')}
      ${document.fullscreenEnabled ? ctl('callfs', fs ? 'fsExit' : 'fs', fs ? 'Выйти из полноэкранного режима' : 'Во весь экран') : ''}
    </div>`;
  $('#cctl').innerHTML = `
    <div class="cgroup">
      ${ctl('mic', muted ? 'micOff' : 'mic', muted ? 'Включить микрофон' : 'Выключить микрофон', muted ? 'off' : '', 'aria-pressed="' + muted + '"')}
      ${pttOn ? ctl('talk', 'mic', 'Удерживайте, чтобы говорить', callExtras?.isPttActive() ? 'on' : '', 'id="talk-btn"' + (muted || !connected ? ' disabled' : '')) : ''}
      ${ctl('deaf', C.deaf ? 'headsetOff' : 'headset', C.deaf ? 'Включить звук' : 'Отключить звук', C.deaf ? 'off' : '')}
      ${ctl('cam', camOn ? 'camera' : 'cameraOff', camOn ? 'Выключить камеру' : 'Включить камеру', camOn ? 'on' : '', 'id="cam-btn"' + (!connected ? ' disabled' : ''))}
      ${supportsScreen ? ctl('screen', 'screen', scr ? 'Остановить демонстрацию' : 'Демонстрация экрана', scr ? 'on' : '', !connected ? 'disabled' : '') : ''}
    </div>
    <div id="call-options" class="cgroup">
      ${ctl('ptt', 'keyboard', 'Режим микрофона', pttOn ? 'selected' : '')}
      ${ctl('cammenu', 'camera', 'Выбрать камеру', 'call-option-camera')}
      ${ctl('sb', 'soundboard', 'Звуковая панель')}
      ${ctl('yt', 'music', 'Смотреть вместе', callW.on() ? 'on' : '')}
      ${ctl('cstats', 'signal', 'Качество соединения')}
      ${ctl('settings', 'gear', 'Голос и видео', '', 'data-tab="voice"')}
    </div>
    ${ctl('call-more', 'more', 'Ещё действия', '', 'aria-expanded="false" aria-controls="call-options"')}
    ${ctl('hangup', 'hangup', 'Выйти из звонка', 'hang')}`;
  const talk = document.getElementById('talk-btn');
  if (talk) {
    talk.onpointerdown = event => {
      if (event.button !== 0) return;
      talk.setPointerCapture(event.pointerId);
      callExtras?.engagePtt();
    };
    talk.onlostpointercapture = () => callExtras?.releasePtt(true);
    talk.onkeydown = e => { if (e.key === ' ') { e.preventDefault(); callExtras?.engagePtt(); } };
    talk.onkeyup = e => { if (e.key === ' ') callExtras?.releasePtt(true); };
    talk.onblur = () => callExtras?.releasePtt(true);
  }
  const camBtn = document.getElementById('cam-btn');
  if (camBtn) {
    camBtn.oncontextmenu = (e) => {
      e.preventDefault();
      void callExtras?.openCameraMenu(camBtn);
    };
  }
  renderStage();
}

// Каркас панели звонка создаём один раз за звонок: плитки (видео, плеер YouTube) не пересоздаются
function buildCall(box: HTMLElement) {
  box.innerHTML = `<div class="call-top" id="calltop"></div><div id="stage"></div><div class="controls" id="cctl"></div>
    <div class="call-grip" title="Потяните, чтобы изменить высоту"></div>`;
  const stage = $('#stage');
  new ResizeObserver(() => {
    if (!stage.isConnected) return;
    box.classList.toggle('compact-controls', stage.clientWidth < 650);
    layoutStage();
  }).observe(stage);
  const tileOf = (e: Event) => {
    const t = e.target as HTMLElement;
    return t.closest('[data-act], .yt-bar, .yt-q, button, input') ? null : t.closest<HTMLElement>('.tile');
  };
  // щелчок — развернуть плитку (или свернуть обратно), двойной — во весь экран, правой кнопкой — меню
  stage.onclick = (e) => { const t = tileOf(e); if (t) setFocus(C.focus === t.dataset.key ? '' : t.dataset.key!); };
  stage.ondblclick = (e) => { const t = tileOf(e); if (t) toggleFullscreen(t); };
  stage.oncontextmenu = (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('.tile');
    if (!t || (e.target as HTMLElement).closest('input')) return;
    e.preventDefault();
    openTileMenu(t, e.clientX, e.clientY);
  };
  const grip = $('.call-grip', box);
  grip.onpointerdown = (e) => {
    if (C.full) return;
    grip.setPointerCapture(e.pointerId);
    const y0 = e.clientY, h0 = box.offsetHeight;
    const max = (box.parentElement?.clientHeight ?? innerHeight) - 160;
    grip.onpointermove = (m) => {
      C.height = Math.round(Math.max(200, Math.min(max, h0 + m.clientY - y0)));
      box.style.height = C.height + 'px';
    };
    grip.onpointerup = () => { grip.onpointermove = null; store.set('callH', String(C.height)); };
  };
}

function setFocus(key: string) {
  C.focus = key;
  renderCall();
}

function toggleFullscreen(el: HTMLElement) {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else el.requestFullscreen().catch(() => toast('Не удалось развернуть на весь экран'));
}
document.addEventListener('fullscreenchange', () => { if (C.state !== 'idle') renderCall(); });

// Плашка «Голос подключён» над панелью пользователя
function renderVoicebar() {
  const vb = document.getElementById('voicebar');
  if (!vb) return;
  if (C.state === 'idle' || !callKey()) { vb.hidden = true; vb.innerHTML = ''; return; }
  const scr = C.room?.localParticipant.isScreenShareEnabled ?? false;
  const st = C.state === 'calling' ? ['wait', 'Вызов…'] : C.net ? ['warn', 'Восстанавливаем связь'] : C.room?.state !== 'connected' ? ['wait', 'Подключение…'] : ['', 'Голос подключён'];
  vb.hidden = false;
  const vbAct = C.channelId ? 'data-act="vchannel"' : `data-act="${C.gid ? 'gopen' : 'open'}" data-id="${C.gid || C.peer!.id}"`;
  vb.innerHTML = `
    <div class="vb-row">
      <div class="vb-info" ${vbAct} title="Открыть беседу">
        <div class="vb-st ${st[0]}">${ic('signal', 16)}${st[1]}</div>
        <div class="vb-peer">${esc(callName())}${C.tcp ? ' • TCP' : ''}</div>
      </div>
      <button class="ibtn" data-act="cstats" title="Статистика соединения">${ic('signal', 18)}</button>
      <button class="ibtn" data-act="hangup" title="Отключиться">${ic('hangup')}</button>
    </div>
    <div class="vb-btns">
      <button class="vbtn ${callExtras?.isCameraEnabled() ? 'on' : ''}" data-act="cam" title="Камера">${ic(callExtras?.isCameraEnabled() ? 'camera' : 'cameraOff')}</button>
      ${typeof navigator.mediaDevices?.getDisplayMedia === 'function' ? `<button class="vbtn ${scr ? 'on' : ''}" data-act="screen" title="${scr ? 'Остановить демонстрацию' : 'Демонстрация экрана'}">${ic('screen')}</button>` : ''}
      <button class="vbtn" data-act="sb" title="Звуковая панель">${ic('soundboard')}</button>
      <button class="vbtn ${callW.on() ? 'on' : ''}" data-act="yt" title="Смотреть и слушать вместе: YouTube, Spotify, музыка">${ic('music')}</button>
      <button class="vbtn" data-act="settings" data-tab="voice" title="Настройки голоса">${ic('gear')}</button>
    </div>`;
}

// Громкость участника (голос) и его демонстрации — своя у каждого слушателя, 0..2 (до 200%, как в Discord)
const volKey = (id: string, stream: boolean) => (stream ? 'svol:' : 'uvol:') + id;
const userVol = (id: string, stream = false) => {
  const raw = store.get(volKey(id, stream));
  if (raw === null || raw === '') return 1;
  const n = Number(raw);
  return Math.max(0, Math.min(2, Number.isFinite(n) ? n : 1));
};
function applyVolumes() {
  document.querySelectorAll<HTMLAudioElement>('#audio audio').forEach((a) => applyAudioGain(a, C.vol * userVol(a.dataset.uid!, a.dataset.src === 'stream'), C.deaf));
}
function clearCallAudio(){document.querySelectorAll<HTMLAudioElement>('#audio audio').forEach(el=>{disconnectAudioGain(el);el.srcObject=null;el.remove();});}

// Ровно один <audio> на каждый подписанный удалённый аудиотрек; после переподключений лишние убираем
function syncAudio(room: Room) {
  if (C.room !== room) return;
  const box = $('#audio');
  const live = new Map<string, [RemoteTrack, string, boolean]>();
  for (const p of room.remoteParticipants.values())
    for (const pub of p.audioTrackPublications.values())
      if (pub.track && pub.isSubscribed) live.set(pub.trackSid, [pub.track as RemoteTrack, p.identity, pub.source === Track.Source.ScreenShareAudio]);
  box.querySelectorAll<HTMLAudioElement>('audio').forEach((el) => { if (!live.has(el.dataset.tsid!)) { disconnectAudioGain(el); el.srcObject = null; el.remove(); } });
  for (const [sid, [track, uid, stream]] of live) {
    if (box.querySelector(`[data-tsid="${sid}"]`)) continue;
    const el = track.attach() as HTMLAudioElement;
    el.dataset.tsid = sid;
    el.dataset.uid = uid;
    el.dataset.src = stream ? 'stream' : 'voice';
    el.muted = C.deaf;
    box.appendChild(el);
    applyAudioGain(el, C.vol * userVol(uid, stream), C.deaf);
  }
}

// ---------- плитки звонка: участники, демонстрации, YouTube ----------
type TileSpec = { key: string; kind: 'user' | 'stream' | 'yt'; p?: Participant; u?: User; pub?: TrackPublication; wait?: boolean };
const userOf = (p: Participant): User => userById(Number(p.identity)) ?? { id: Number(p.identity), username: p.name || p.identity };

function stageTiles(): TileSpec[] {
  const room = C.room;
  const out: TileSpec[] = [];
  if (callW.on()) out.push({ key: 'yt', kind: 'yt' });
  const parts = room ? [room.localParticipant, ...room.remoteParticipants.values()] : [];
  // демонстрации — и те, которые мы перестали смотреть (на плитке кнопка «Смотреть»)
  for (const p of parts)
    for (const pub of p.videoTrackPublications.values())
      if (pub.source === Track.Source.ScreenShare && (pub.track || p !== room!.localParticipant)) out.push({ key: 's' + pub.trackSid, kind: 'stream', p, pub });
  for (const p of parts) out.push({ key: 'u' + p.identity, kind: 'user', p, u: userOf(p) });
  // пока комната подключается — своя плитка; собеседник ещё не ответил — его плитка с пульсацией
  if (!room && S.me) out.push({ key: 'u' + S.me.id, kind: 'user', u: S.me });
  if (C.peer && C.state === 'calling' && !room?.remoteParticipants.size) out.push({ key: 'u' + C.peer.id, kind: 'user', u: C.peer, wait: true });
  return out;
}

function renderStage() {
  const stage = document.getElementById('stage');
  if (!stage) return;
  const specs = stageTiles();
  const have = new Map([...stage.children].map((el) => [(el as HTMLElement).dataset.key!, el as HTMLElement]));
  const keys = new Set(specs.map((s) => s.key));
  for (const [k, el] of have) if (!keys.has(k)) { el.querySelectorAll('video').forEach((v) => (v.srcObject = null)); el.remove(); have.delete(k); }
  specs.forEach((s, i) => {
    let el = have.get(s.key);
    if (!el) {
      el = document.createElement('div');
      el.className = 'tile ' + s.kind;
      el.dataset.key = s.key;
      stage.append(el);
      if (s.kind === 'yt') callW.mount(el);
      if (s.kind === 'stream') {
        el.innerHTML = '<div class="t-vid"></div><div class="t-label"></div><div class="t-tools"></div>';
      }
    }
    // порядок для раскладки: YouTube, демонстрации, участники. Сами элементы не переставляем —
    // перенос в DOM перезагрузил бы плеер YouTube
    el.dataset.ord = String(i);
    if (s.kind === 'user') drawUserTile(el, s);
    if (s.kind === 'stream') drawStreamTile(el, s);
  });
  if (C.focus && !keys.has(C.focus)) C.focus = '';
  const strip = document.querySelector<HTMLElement>('[data-act="strip"]');
  if (strip) strip.hidden = !C.focus;
  layoutStage();
}

function drawUserTile(el: HTMLElement, s: TileSpec) {
  const u = s.u!;
  const muted = s.p ? !s.p.isMicrophoneEnabled : false;
  const camPub = s.p ? [...s.p.videoTrackPublications.values()].find((p) => p.source === Track.Source.Camera && p.track && !p.isMuted) : undefined;
  const camTrack = camPub?.track;
  // перерисовываем, только если что-то поменялось: иначе гифка-аватарка начинала бы сначала
  const sig = [u.avatar, uname(u), u.banner, u.bcolor, muted, s.wait, !!camTrack].join('|');
  if (el.dataset.sig !== sig) {
    el.dataset.sig = sig;
    el.innerHTML = `<div class="t-bg" style="${bannerStyle(u)}"></div><div class="t-cam" ${camTrack ? '' : 'hidden'}></div><div class="t-av" ${camTrack ? 'hidden' : ''}>${avatar(u, 80)}</div>
      <div class="t-label">${muted ? `<span class="t-mute">${ic('micOff', 14)}</span>` : ''}<span>${esc(uname(u))}</span></div>`;
  }
  const camBox = el.querySelector<HTMLElement>('.t-cam');
  if (camBox) {
    const shown = camBox.querySelector('video') as (HTMLVideoElement & { lkTrack?: unknown }) | null;
    if (camTrack && shown?.lkTrack !== camTrack) {
      const v = Object.assign(camTrack.attach() as HTMLVideoElement, { lkTrack: camTrack });
      v.muted = true;
      v.playsInline = true;
      camBox.replaceChildren(v);
    } else if (!camTrack && shown) {
      shown.srcObject = null;
      camBox.replaceChildren();
    }
  }
  el.classList.toggle('speak', !!s.p?.isSpeaking);
  el.classList.toggle('wait', !!s.wait);
}

function drawStreamTile(el: HTMLElement, s: TileSpec) {
  const p = s.p!, pub = s.pub!;
  const mine = p === C.room?.localParticipant;
  const vid = $('.t-vid', el);
  const track = pub.track;
  const shown = vid.querySelector('video') as (HTMLVideoElement & { lkTrack?: unknown }) | null;
  if (track && shown?.lkTrack !== track) {
    const v = Object.assign(track.attach() as HTMLVideoElement, { lkTrack: track });
    v.muted = true;
    vid.replaceChildren(v);
  } else if (!track && !vid.querySelector('.t-ph')) {
    shown && (shown.srcObject = null);
    vid.innerHTML = `<div class="t-ph"><span>${esc(uname(userOf(p)))} показывает экран</span>
      <button class="btn" data-act="twatch" data-key="${s.key}" data-on="1">Смотреть демонстрацию</button></div>`;
  }
  const dim = pub.dimensions;
  const q = mine ? `${QUALITY[C.quality].h}p ${QUALITY[C.quality].fps} FPS` : dim?.height ? `${dim.height}p` : '';
  const sig = [uname(userOf(p)), q, !!track, s.key === C.focus].join('|');
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  $('.t-label', el).innerHTML = `${ic('screen', 16)}<span>${mine ? 'Ваша демонстрация' : esc(uname(userOf(p)))}</span>`;
  $('.t-tools', el).innerHTML = `${q && track ? `<span class="t-q">${q}</span>` : ''}<span class="t-live">В ЭФИРЕ</span>
    ${track ? `<button class="t-btn" data-act="tpip" data-key="${s.key}" title="Поверх всех окон">${ic('pip', 18)}</button>
    <button class="t-btn" data-act="tfs" data-key="${s.key}" title="Во весь экран">${ic('fs', 18)}</button>` : ''}
    <button class="t-btn" data-act="tmenu" data-key="${s.key}" title="Ещё">${ic('more', 18)}</button>`;
}

// Раскладка плиток: обычная — сетка 16:9 по центру; развёрнутая — большая плитка и ряд остальных снизу
function layoutStage() {
  const stage = document.getElementById('stage');
  if (!stage) return;
  const tiles = ([...stage.children] as HTMLElement[]).sort((a, b) => Number(a.dataset.ord) - Number(b.dataset.ord));
  const W = stage.clientWidth, H = stage.clientHeight, gap = 8;
  if (!W || !H || !tiles.length) return;
  const place = (t: HTMLElement, x: number, y: number, w: number, h: number) => {
    t.classList.remove('off');
    Object.assign(t.style, { left: x + 'px', top: y + 'px', width: Math.max(0, w) + 'px', height: Math.max(0, h) + 'px' });
  };
  const focus = tiles.find((t) => t.dataset.key === C.focus);
  stage.classList.toggle('focused', !!focus);
  tiles.forEach((t) => t.classList.toggle('big', t === focus));
  if (focus) {
    const rest = tiles.filter((t) => t !== focus);
    const sh = C.strip && rest.length ? Math.max(0, Math.floor(Math.min(150, H * 0.2, ((W - gap * (rest.length - 1)) / rest.length) * 9 / 16))) : 0;
    place(focus, 0, 0, W, H - (sh ? sh + gap : 0));
    const tw = Math.min((sh * 16) / 9, (W - gap * (rest.length - 1)) / rest.length);
    let x = (W - (tw * rest.length + gap * (rest.length - 1))) / 2;
    for (const t of rest) {
      if (!sh) { t.classList.add('off'); continue; }
      place(t, x, H - sh, tw, sh);
      x += tw + gap;
    }
    return;
  }
  const n = tiles.length;
  // Two people should occupy the available space on a phone. Use portrait tiles
  // for cameras only. Shared screens and video players keep their wide aspect.
  if (n <= 2 && tiles.every(t => t.classList.contains('user')) && W < 620) {
    const stack = n === 2 && H > W * 1.18;
    const width = stack ? W : (W - gap * (n - 1)) / n;
    const height = stack ? (H - gap) / n : H;
    tiles.forEach((t, i) => place(t, stack ? 0 : i * (width + gap), stack ? i * (height + gap) : 0, width, height));
    return;
  }
  let cols = 1, w = 0;
  for (let c = 1; c <= n; c++) {
    const rows = Math.ceil(n / c);
    const cw = Math.min((W - gap * (c - 1)) / c, ((H - gap * (rows - 1)) / rows) * 16 / 9);
    if (cw > w) { w = cw; cols = c; }
  }
  const h = (w * 9) / 16, rows = Math.ceil(n / cols);
  const y0 = (H - (rows * h + (rows - 1) * gap)) / 2;
  tiles.forEach((t, i) => {
    const r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols);
    const x0 = (W - (inRow * w + (inRow - 1) * gap)) / 2;
    place(t, x0 + (i % cols) * (w + gap), y0 + r * (h + gap), w, h);
  });
}

// события микрофона и «кто говорит» перерисовывают плитки
function renderPeople() { renderStage(); }

// Смотреть / не смотреть чужую демонстрацию (с её звуком)
function setWatching(key: string, on: boolean) {
  const sid = key.slice(1);
  for (const p of C.room?.remoteParticipants.values() ?? []) {
    if (![...p.videoTrackPublications.values()].some((x) => x.trackSid === sid)) continue;
    for (const pub of p.trackPublications.values())
      if (pub.source === Track.Source.ScreenShare || pub.source === Track.Source.ScreenShareAudio) (pub as RemoteTrackPublication).setSubscribed(on);
  }
  setTimeout(renderStage, 50);
}

const tileEl = (key: string) => [...(document.getElementById('stage')?.children ?? [])].find((t) => (t as HTMLElement).dataset.key === key) as HTMLElement | undefined;

async function tilePip(key: string) {
  const v = tileEl(key)?.querySelector('video');
  if (!v) return;
  try {
    if (document.pictureInPictureElement === v) await document.exitPictureInPicture();
    else await v.requestPictureInPicture();
  } catch { toast('Окно поверх других не открылось'); }
}

// Меню плитки (правая кнопка или «…»): громкость, смотреть ли демонстрацию, развернуть, профиль
function closeTileMenu() { document.querySelector('.t-menu')?.remove(); }
function openTileMenu(tile: HTMLElement, x: number, y: number) {
  closeTileMenu();
  const key = tile.dataset.key!;
  const room = C.room;
  const el = document.createElement('div');
  el.className = 't-menu';
  const item = (act: string, icon: keyof typeof ICON, text: string, extra = '') => `<button data-m="${act}" ${extra}>${ic(icon, 18)}<span>${text}</span></button>`;
  let html = '';
  let volId = '', volStream = false;
  if (key[0] === 'u') {
    const id = key.slice(1);
    if (id !== String(S.me?.id)) { volId = id; html += item('profile', 'account', 'Профиль'); }
  } else if (key[0] === 's') {
    const p = [...(room?.remoteParticipants.values() ?? [])].find((x) => [...x.videoTrackPublications.values()].some((v) => 's' + v.trackSid === key));
    if (p) {
      volId = p.identity;
      volStream = true;
      const on = [...p.videoTrackPublications.values()].some((v) => 's' + v.trackSid === key && v.isSubscribed);
      html += item('watch', on ? 'eyeOff' : 'eye', on ? 'Перестать смотреть' : 'Смотреть демонстрацию', `data-on="${on ? '' : '1'}"`);
      if (on) html += item('pip', 'pip', 'Поверх всех окон');
    }
  }
  html += item('focus', C.focus === key ? 'fsExit' : 'fs', C.focus === key ? 'Свернуть' : 'Развернуть') + item('fs', 'fs', 'Во весь экран');
  if (volId) html = `<label class="tm-vol"><span>${volStream ? 'Громкость демонстрации' : 'Громкость пользователя'}<b></b></span>
    <input type="range" min="0" max="200" value="${Math.round(userVol(volId, volStream) * 100)}"></label><div class="pm-sep"></div>` + html;
  el.innerHTML = html;
  (document.fullscreenElement ?? document.body).append(el);
  el.style.left = Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8)) + 'px';
  el.style.top = Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8)) + 'px';
  const range = el.querySelector<HTMLInputElement>('input');
  if (range) {
    const show = () => ($('.tm-vol b', el).textContent = range.value + '%');
    show();
    range.oninput = () => { store.set(volKey(volId, volStream), String(Number(range.value) / 100)); applyVolumes(); show(); };
    range.ondblclick = () => { range.value = '100'; store.set(volKey(volId, volStream), '1'); applyVolumes(); show(); };
  }
  el.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-m]');
    if (!b) return;
    closeTileMenu();
    switch (b.dataset.m) {
      case 'profile': { const t = tileEl(key); if (t) openUserPop(Number(key.slice(1)), t); return; }
      case 'watch': return setWatching(key, !!b.dataset.on);
      case 'pip': return void tilePip(key);
      case 'focus': return setFocus(C.focus === key ? '' : key);
      case 'fs': { const t = tileEl(key); if (t) toggleFullscreen(t); return; }
    }
  };
}

// Эмодзи звука из звуковой панели всплывает над плиткой того, кто его включил
function tileEmoji(identity: string, emoji: string) {
  const t = tileEl('u' + identity);
  if (!t || !emoji) return;
  const e = document.createElement('span');
  e.className = 't-emo';
  e.innerHTML = emojify(emoji);
  t.append(e);
  setTimeout(() => e.remove(), 2500);
}

// ---------- данные звонка: звуковая панель и YouTube через LiveKit ----------
function sendData(topic: string, m: object, to?: string[]) {
  C.room?.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(m)), { reliable: true, topic, destinationIdentities: to }).catch(() => {});
}
function onData(topic: string | undefined, payload: Uint8Array, from: string) {
  let m: any;
  try { m = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
  if (!m || typeof m !== 'object') return;
  if (topic === 'sb') return onSound(from, m);
  if (topic === 'yt') return callW.onData(m);
  if (topic === 'stream-watch') {
    const pub = C.room?.localParticipant.getTrackPublication(Track.Source.ScreenShare);
    if (!pub || m.sid !== pub.trackSid || typeof m.watching !== 'boolean' || !C.room?.remoteParticipants.has(from)) return;
    const key = pub.trackSid + ':' + from;
    if (!m.watching) streamViewers.delete(key);
    else if (!streamViewers.has(key)) { streamViewers.add(key); sfx('streamViewer'); }
  }
}

// ---------- смотрим и слушаем вместе ----------
// Названия для очереди: видео YouTube и треки Spotify — через сервер, музыка из чата — имя файла
const titles = new Map<string, string>();
async function mediaInfo(it: Item): Promise<string> {
  const key = it.src + ':' + it.id;
  if (titles.has(key)) return titles.get(key)!;
  let t = '';
  if (it.src === 'yt') t = (await api('/api/yt/info?v=' + it.id, undefined, 8000)).title || '';
  else if (it.src === 'sp') t = (await api('/api/sp/info?id=' + encodeURIComponent(it.id), undefined, 8000)).title || '';
  else if (it.id.startsWith('f:')) t = attById(it.id.slice(2))?.name.replace(/\.[^.]+$/, '') || '';
  if (t) titles.set(key, t);
  return t;
}
// Вход в Spotify / YouTube — окно в том же профиле WebView2 (только приложение для Windows)
const loginWin = tauri && !ANDROID && !localPreview && OS_NAME === 'Windows'
  ? (service: 'spotify' | 'youtube') => { tauri.invoke('login_window', { service }).catch(() => toast('Не удалось открыть окно входа')); }
  : undefined;
async function youtubeSource(id:string):Promise<{video:string;audio:string|null}>{
  const s=await api('/api/yt/source?v='+encodeURIComponent(id),undefined,45000);
  const url=(path:string)=>S.server+path+'&token='+encodeURIComponent(S.token);
  return {video:url(s.video),audio:s.audio?url(s.audio):null};
}
const nameOfId = (id: string) => { const u = userById(Number(id)); return u ? uname(u) : 'участник'; };

// В звонке: сообщения через LiveKit
const callW = createSession({
  me: () => C.room?.localParticipant.identity ?? String(S.me?.id ?? ''),
  leader: (except) => {
    const room = C.room;
    if (!room) return true;
    const ids = [room.localParticipant.identity, ...[...room.remoteParticipants.values()].map((p) => p.identity)].filter((i) => i !== except).map(Number);
    return Number(room.localParticipant.identity) === Math.min(...ids);
  },
  present: (id) => !!C.room && (C.room.localParticipant.identity === id || [...C.room.remoteParticipants.values()].some((p) => p.identity === id)),
  send: (m, to) => sendData('yt', m, to),
  myName: () => S.me ? uname(S.me) : '',
  nameOf: nameOfId,
  info: mediaInfo,
  fileUrl: (id) => fileUrl({ id } as Att),
  youtubeSource,
  toast,
  ic: (n, s) => ic(n as keyof typeof ICON, s),
  esc,
  changed: renderCall,
  login: loginWin,
  place: 'call',
});

function startWatch(item?: Item) {
  if (!C.room) return toast('Смотреть вместе в звонке можно, когда звонок идёт');
  if (convKey() !== callKey()) C.gid ? openGroup(C.gid) : C.peer && openChat(C.peer);
  if (callW.on()) { if (item) callW.enqueue(item); else setFocus('yt'); return; }
  callW.start(item);
}

// В беседе: те же плееры и очередь, сообщения пересылает сервер. Слушать можно в одной беседе за раз;
// музыка не останавливается, когда переходишь в другую беседу (внизу слева — строка «Слушаете вместе»)
const P = { conv: '', who: [] as number[], peek: new Map<string, WState>(), start: null as null | { item?: Item } };
const party = createSession({
  me: () => String(S.me?.id ?? ''),
  leader: (except) => {
    const ids = P.who.filter((i) => String(i) !== except);
    return !ids.length || S.me!.id === Math.min(...ids);
  },
  present: (id) => P.who.includes(Number(id)),
  send: (m) => wsSend({ type: 'party', conv: P.conv, m }),
  myName: () => S.me ? uname(S.me) : '',
  nameOf: nameOfId,
  info: mediaInfo,
  fileUrl: (id) => fileUrl({ id } as Att),
  youtubeSource,
  toast,
  ic: (n, s) => ic(n as keyof typeof ICON, s),
  esc,
  changed: () => { if (!party.on() && P.conv && !P.start) leaveParty(); else renderParty(); },
  leave: () => leaveParty(),
  login: loginWin,
  place: 'chat',
});

function joinParty(conv: string, item?: Item) {
  if (!conv) return;
  if (P.conv && P.conv !== conv) leaveParty();
  if (P.conv === conv) {
    if (item) party.on() ? party.enqueue(item) : party.start(item);
    else if (!party.on()) party.start();
    return renderParty();
  }
  P.conv = conv;
  P.who = [];
  P.start = { item };
  if (!socket.connected) { P.conv = ''; P.start = null; return toast('Нет связи с сервером'); }
  wsSend({ type: 'party_join', conv });
  renderParty();
}

function leaveParty() {
  if (!P.conv) return;
  wsSend({ type: 'party_leave', conv: P.conv });
  P.conv = '';
  P.who = [];
  P.start = null;
  party.reset();
  renderParty();
}

// сервер ответил на party_join: что уже играет и кто слушает
function onPartyJoined(ev: { conv: string; state: WState | null; ids: number[] }) {
  if (ev.conv !== P.conv) return;
  P.who = ev.ids;
  const want = P.start;
  P.start = null;
  const box = $('#partybox');
  if (ev.state) party.onData({ t: 'state', s: ev.state });
  if (!box.dataset.on) { box.dataset.on = '1'; party.mount(box); }
  if (want) {
    if (party.on()) { if (want.item) party.enqueue(want.item); }
    else party.start(want.item);
  } else if (!ev.state && party.on()) {
    // переподключились, а сервер про сессию забыл (перезапуск) — напоминаем
    wsSend({ type: 'party', conv: P.conv, m: { t: 'state', s: party.state() } });
  } else if (!party.on()) return leaveParty();
  renderParty();
}

// Панель над чатом: плеер, если слушаем в этой беседе, или приглашение присоединиться
function renderParty() {
  const sec = document.getElementById('party');
  if (!sec) return;
  const here = convKey();
  const box = $('#partybox'), ban = $('#partyban');
  if (!P.conv && box.dataset.on) { box.innerHTML = ''; box.className = ''; delete box.dataset.on; }
  const mine = !!P.conv && P.conv === here;
  box.hidden = !mine;
  const peek = !mine && here ? P.peek.get(here) : undefined;
  ban.hidden = !peek;
  if (peek) ban.innerHTML = `${ic('music', 18)}<span>В беседе смотрят и слушают вместе${peek.vid ? `: <b>${esc(peek.vid.title)}</b>` : ''}</span>
    <button class="btn sm" data-act="pjoin">Присоединиться</button>`;
  sec.hidden = box.hidden && ban.hidden;
  const bar = document.getElementById('partybar');
  if (bar) {
    const st = party.state();
    bar.hidden = !P.conv || mine;
    bar.innerHTML = bar.hidden ? '' : `<div class="pb-info" data-act="popen" title="Открыть беседу">${ic('music', 16)}<div><b>Слушаете вместе</b><span>${esc(st?.vid?.title || 'Ничего не играет')}</span></div></div>
      <button class="ibtn" data-act="pleave" title="Выйти">${ic('close', 18)}</button>`;
  }
  const tb = document.querySelector<HTMLElement>('[data-act="party"]');
  if (tb) tb.classList.toggle('on', mine);
}

// «Смотреть вместе» у ссылки в чате: идёт звонок в этой беседе — в звонок, иначе — в беседу
function together(item: Item) {
  if (C.room && callKey() === convKey()) return startWatch(item);
  joinParty(convKey(), item);
}

// ---------- звуковая панель ----------
const SB = {
  lists: new Map<number, SbSound[]>(), // свои звуки и звуки участников звонка, по id пользователя
  fav: new Set<string>((() => { try { return JSON.parse(store.get('sbFav') || '[]'); } catch { return []; } })()),
  used: (() => { try { return JSON.parse(store.get('sbUsed') || '{}'); } catch { return {}; } })() as Record<string, number>,
  last: 0, // когда сами включали звук (не чаще раза в 0.6 с)
  recent: new Map<string, number[]>(), // кто сколько звуков включал недавно — от спама
  filter: '',
};
const sbAll = () => [...BUILTIN, ...[...SB.lists.values()].flat()];
const toSb = (x: { id: number; uid: number; name: string; emoji: string; file: string; vol: number }): SbSound =>
  ({ id: 'f:' + x.id, uid: x.uid, name: x.name, emoji: x.emoji || '🔊', file: x.file, vol: x.vol });

async function loadSounds() {
  const ids = [S.me!.id, ...[...(C.room?.remoteParticipants.values() ?? [])].map((p) => Number(p.identity))];
  try {
    const list: Parameters<typeof toSb>[0][] = await api('/api/sounds?users=' + ids.join(','), undefined, 8000);
    SB.lists = new Map(ids.map((id) => [id, list.filter((x) => x.uid === id).map(toSb)]));
    for (const s of sbAll()) preload(S.server, s);
  } catch {}
}

function sbPlay(s: SbSound) {
  if (!C.room) return toast('Звуковая панель работает в звонке');
  if (C.deaf) return toast('Включите звук, чтобы пользоваться звуковой панелью');
  if (Date.now() - SB.last < 600) return;
  SB.last = Date.now();
  const m = { id: s.id, file: s.file, vol: s.vol, emoji: s.emoji };
  sendData('sb', m);
  onSound(C.room.localParticipant.identity, m);
  SB.used[s.id] = (SB.used[s.id] || 0) + 1;
  store.set('sbUsed', JSON.stringify(SB.used));
}

function onSound(from: string, m: { id?: unknown; file?: unknown; vol?: unknown; emoji?: unknown }) {
  if (typeof m.id !== 'string') return;
  const now = Date.now();
  const times = (SB.recent.get(from) ?? []).filter((t) => now - t < 3000);
  if (times.length >= 4) return; // не больше 4 звуков за 3 секунды от одного человека
  times.push(now);
  SB.recent.set(from, times);
  tileEmoji(from, String(m.emoji ?? '').slice(0, 16));
  if (!C.deaf) playSound(S.server, { id: m.id, file: typeof m.file === 'string' ? m.file : undefined, vol: Number(m.vol ?? 1) }).catch(() => {});
}

function closeSoundboard() {
  document.querySelector('.sb-pop')?.remove();
  preview(null);
  document.querySelectorAll('[data-act="sb"]').forEach((b) => b.classList.remove('sel'));
}
async function openSoundboard(anchor: HTMLElement) {
  if (document.querySelector('.sb-pop')) return closeSoundboard();
  if (!C.room) return toast('Звуковая панель работает в звонке');
  const el = document.createElement('div');
  el.className = 'sb-pop';
  el.innerHTML = `
    <div class="sb-top"><div class="sb-find">${ic('search', 18)}<input placeholder="Найдите подходящий звук" spellcheck="false" value="${esc(SB.filter)}"></div>
      <label class="sb-vol" title="Громкость звуковой панели (только у вас)">${ic('volume', 20)}<input type="range" min="0" max="100" value="${Math.round(sbVol * 100)}"></label></div>
    <div class="sb-mid"><nav class="sb-nav"></nav><div class="sb-list"></div></div>`;
  // в полноэкранном режиме видно только развёрнутый элемент — панель кладём в него
  (document.fullscreenElement ?? document.body).append(el);
  anchor.classList.add('sel');
  // над кнопкой, а если сверху мало места — под ней
  const r = anchor.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(r.left + r.width / 2 - el.offsetWidth / 2, innerWidth - el.offsetWidth - 8)) + 'px';
  const above = r.top - 18, below = innerHeight - r.bottom - 18;
  if (above >= 300 || above >= below) { el.style.bottom = innerHeight - r.top + 10 + 'px'; el.style.maxHeight = above + 'px'; }
  else { el.style.top = r.bottom + 10 + 'px'; el.style.maxHeight = below + 'px'; }
  const find = $<HTMLInputElement>('.sb-find input', el);
  find.focus();
  find.oninput = () => { SB.filter = find.value.trim().toLowerCase(); drawSoundboard(); };
  $<HTMLInputElement>('.sb-vol input', el).oninput = (e) => setSbVol(Number((e.target as HTMLInputElement).value) / 100);
  el.onclick = (e) => {
    const t = e.target as HTMLElement;
    const nav = t.closest<HTMLElement>('.sb-nav [data-sec]');
    if (nav) {
      const sec = el.querySelector<HTMLElement>(`.sb-sec[data-sec="${nav.dataset.sec}"]`);
      return sec && $('.sb-list', el).scrollTo({ top: sec.offsetTop, behavior: 'smooth' });
    }
    if (t.closest('[data-sbadd]')) return soundDlg();
    const id = t.closest<HTMLElement>('[data-sid]')?.dataset.sid;
    const s = id ? sbAll().find((x) => x.id === id) : undefined;
    if (!s) return;
    if (t.closest('.sb-star')) {
      if (SB.fav.has(s.id)) SB.fav.delete(s.id); else SB.fav.add(s.id);
      store.set('sbFav', JSON.stringify([...SB.fav]));
      return drawSoundboard();
    }
    if (t.closest('.sb-edit')) return soundDlg(s);
    if (t.closest('.sb-prev')) return void playSound(S.server, s).catch(() => toast('Не удалось проиграть звук'));
    sbPlay(s);
  };
  drawSoundboard();
  await loadSounds();
  drawSoundboard();
}

function drawSoundboard() {
  const el = document.querySelector<HTMLElement>('.sb-pop');
  if (!el || !S.me) return;
  const f = SB.filter;
  const match = (s: SbSound) => !f || s.name.toLowerCase().includes(f);
  const all = sbAll();
  const btn = (s: SbSound) => `
    <div class="sb-s" data-sid="${s.id}" title="${esc(s.name)}"><span class="emo">${emojify(s.emoji)}</span><span class="sb-n">${esc(s.name)}</span>
      <span class="sb-acts"><button class="sb-prev" title="Прослушать (только у вас)">${ic('play', 14)}</button>
      ${s.uid === S.me!.id ? `<button class="sb-edit" title="Изменить">${ic('edit', 14)}</button>` : ''}
      <button class="sb-star ${SB.fav.has(s.id) ? 'on' : ''}" title="${SB.fav.has(s.id) ? 'Убрать из избранного' : 'В избранное'}">${ic(SB.fav.has(s.id) ? 'star' : 'starOutline', 14)}</button></span></div>`;
  const secs: { key: string; nav: string; title: string; list: SbSound[]; add?: boolean }[] = [];
  const favs = all.filter((s) => SB.fav.has(s.id));
  if (favs.length) secs.push({ key: 'fav', nav: ic('star', 22), title: 'Избранное', list: favs });
  const used = all.filter((s) => SB.used[s.id]).sort((a, b) => SB.used[b.id] - SB.used[a.id]).slice(0, 6);
  if (used.length && !f) secs.push({ key: 'used', nav: ic('clock', 22), title: 'Часто используемые', list: used });
  secs.push({ key: 'st', nav: ic('logo', 22), title: 'Звуки Startrack', list: BUILTIN });
  secs.push({ key: 'me', nav: avatar(S.me, 28), title: 'Мои звуки', list: SB.lists.get(S.me.id) ?? [], add: true });
  for (const [uid, list] of SB.lists) {
    if (uid === S.me.id || !list.length) continue;
    const u = userById(uid) ?? { id: uid, username: list[0].name };
    secs.push({ key: 'u' + uid, nav: avatar(u, 28), title: 'Звуки ' + uname(u), list });
  }
  $('.sb-nav', el).innerHTML = secs.map((s) => `<button data-sec="${s.key}" title="${esc(s.title)}">${s.nav}</button>`).join('');
  const html = secs.map((s) => {
    const list = s.list.filter(match);
    if (!list.length && !(s.add && !f)) return '';
    return `<div class="sb-sec" data-sec="${s.key}"><h5>${esc(s.title)}</h5><div class="sb-grid">${list.map(btn).join('')}${
      s.add && !f ? `<button class="sb-s add" data-sbadd>${ic('plus', 18)}<span class="sb-n">Добавить звук</span></button>` : ''}</div></div>`;
  }).join('');
  $('.sb-list', el).innerHTML = html || '<div class="sb-none">Ничего не нашлось</div>';
}

// Добавление своего звука (или изменение: edit). Длинный файл обрезаем до 5 секунд — кусок выбирается на волне
function soundDlg(edit?: SbSound) {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); // окна не видно поверх полного экрана
  let buf: AudioBuffer | null = null;
  let start = 0;
  let emoji = edit?.emoji || '🔊';
  const bg = showDlg('sound', `
    <h3>${edit ? 'Изменить звук' : 'Добавить звук'}</h3>
    ${edit ? '' : `<p>Звук услышат все в звонке. Подойдёт MP3, WAV, OGG и другие — длиннее ${SB_MAX_SEC} с обрежем.</p>
    <div class="row"><button class="btn sec" data-r="file">${ic('upload', 18)}Выбрать файл…</button><span class="sd-file"></span></div>
    <input type="file" accept="audio/*" hidden>
    <div class="sd-wave" hidden><canvas></canvas><div class="sd-sel"></div></div>
    <div class="sd-cut" hidden><span>Начало</span><input type="range" min="0" step="0.01" value="0"><b></b></div>`}
    <div class="sd-row">
      <button type="button" class="sd-emo" title="Эмодзи"><span class="emo">${emojify(emoji)}</span></button>
      <label class="fld grow"><span>Название</span><input class="sd-name" maxlength="32" spellcheck="false" value="${esc(edit?.name ?? '')}"></label>
    </div>
    <label class="fld"><span>Громкость</span><input type="range" class="sd-vol" min="0" max="100" value="${Math.round((edit?.vol ?? 1) * 100)}"></label>
    <div class="dlg-btns">${edit ? '<button class="btn lnk sd-del" data-r="del">Удалить</button><span class="grow"></span>' : ''}
      <button class="btn sec" data-r="prev">${ic('play', 18)}Прослушать</button><button class="btn sec" data-r="0">Отмена</button>
      <button class="btn" data-r="1" ${edit ? '' : 'disabled'}>${edit ? 'Сохранить' : 'Загрузить'}</button></div>`);
  const nameEl = $<HTMLInputElement>('.sd-name', bg);
  const volEl = $<HTMLInputElement>('.sd-vol', bg);
  const ok = $<HTMLButtonElement>('[data-r="1"]', bg);
  const emoBtn = $('.sd-emo', bg);
  emoBtn.onclick = () => openEmojiPicker(emoBtn, (u) => { emoji = u; emoBtn.innerHTML = `<span class="emo">${emojify(u)}</span>`; });
  const len = () => buf ? Math.min(SB_MAX_SEC, buf.duration - start) : 0;
  const drawWave = () => {
    const wave = bg.querySelector<HTMLElement>('.sd-wave');
    if (!wave || !buf) return;
    const cv = $<HTMLCanvasElement>('canvas', wave);
    const w = wave.clientWidth, h = 64, dpr = devicePixelRatio || 1;
    cv.width = w * dpr;
    cv.height = h * dpr;
    const ctx = cv.getContext('2d')!;
    ctx.scale(dpr, dpr);
    const data = buf.getChannelData(0);
    const per = Math.max(1, Math.floor(data.length / w));
    ctx.fillStyle = '#b5bac1';
    for (let x = 0; x < w; x++) {
      let peak = 0;
      for (let i = x * per; i < (x + 1) * per && i < data.length; i += 4) peak = Math.max(peak, Math.abs(data[i]));
      const bh = Math.max(1, peak * h);
      ctx.fillRect(x, (h - bh) / 2, 1, bh);
    }
    const sel = $('.sd-sel', wave);
    sel.style.left = (start / buf.duration) * 100 + '%';
    sel.style.width = (len() / buf.duration) * 100 + '%';
    const cut = bg.querySelector<HTMLElement>('.sd-cut b');
    if (cut) cut.textContent = `${start.toFixed(1)}–${(start + len()).toFixed(1)} с`;
  };
  if (!edit) {
    const file = $<HTMLInputElement>('input[type=file]', bg);
    const cut = $<HTMLInputElement>('.sd-cut input', bg);
    $('[data-r="file"]', bg).onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files?.[0];
      file.value = '';
      if (!f) return;
      if (f.size > 100e6) return toast('Файл больше 100 МБ');
      $('.sd-file', bg).textContent = 'Открываю…';
      try { buf = await decodeFile(f); } catch { buf = null; }
      if (!bg.isConnected) return;
      if (!buf) { $('.sd-file', bg).textContent = ''; ok.disabled = true; return toast('Не удалось открыть звук — выберите другой файл'); }
      $('.sd-file', bg).textContent = `${f.name} • ${buf.duration.toFixed(1)} с`;
      if (!nameEl.value) nameEl.value = f.name.replace(/\.[^.]+$/, '').slice(0, 32);
      start = 0;
      $('.sd-wave', bg).hidden = false;
      $('.sd-cut', bg).hidden = buf.duration <= SB_MAX_SEC;
      cut.max = String(Math.max(0, buf.duration - SB_MAX_SEC));
      cut.value = '0';
      ok.disabled = false;
      drawWave();
    };
    cut.oninput = () => { start = Number(cut.value); drawWave(); };
    // щелчок по волне — начало куска с этого места
    $('.sd-wave', bg).onclick = (e) => {
      if (!buf || buf.duration <= SB_MAX_SEC) return;
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      start = Math.max(0, Math.min(buf.duration - SB_MAX_SEC, ((e.clientX - r.left) / r.width) * buf.duration - SB_MAX_SEC / 2));
      cut.value = String(start);
      drawWave();
    };
  }
  $('[data-r="prev"]', bg).onclick = () => {
    const vol = Number(volEl.value) / 100;
    if (edit) return void playSound(S.server, { ...edit, vol }).catch(() => {});
    if (!buf) return toast('Сначала выберите файл');
    preview(buf, start, len(), vol);
  };
  $('[data-r="0"]', bg).onclick = closeDlg;
  bg.querySelector<HTMLElement>('[data-r="del"]')?.addEventListener('click', async () => {
    if (!edit || !(await confirmDlg(`Удалить «${edit.name}»`, 'Звук пропадёт из звуковой панели у всех.', 'Удалить'))) return;
    try { SB.lists.set(S.me!.id, (await api('/api/sounds/delete', { id: Number(edit.id.slice(2)) })).map(toSb)); } catch (err) { toast((err as Error).message); }
    drawSoundboard();
  });
  ok.onclick = async () => {
    const name = nameEl.value.trim();
    if (!name) { nameEl.focus(); return toast('Дайте звуку название'); }
    const vol = Number(volEl.value) / 100;
    ok.disabled = true;
    try {
      if (edit) {
        SB.lists.set(S.me!.id, (await api('/api/sounds/edit', { id: Number(edit.id.slice(2)), name, emoji, vol })).map(toSb));
      } else {
        if (!buf) return;
        const wav = await cutWav(buf, start, len());
        const qs = new URLSearchParams({ name, emoji, vol: String(vol) });
        const r = await fetch(`${S.server}/api/sounds/upload?${qs}`, {
          method: 'POST', body: wav, signal: AbortSignal.timeout(60000),
          headers: { Authorization: 'Bearer ' + S.token, 'Content-Type': 'audio/wav' },
        }).catch(() => { throw new Error('Нет связи с сервером'); });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'Не удалось загрузить звук: HTTP ' + r.status);
        SB.lists.set(S.me!.id, data.map(toSb));
      }
      preview(null);
      closeDlg();
      toast(edit ? 'Звук сохранён' : `Звук «${name}» добавлен`);
      drawSoundboard();
    } catch (err) {
      toast((err as Error).message);
      ok.disabled = false;
    }
  };
  if (edit) nameEl.focus();
}

// ---------- настройки ----------
const sections = {
  account: ['Учётная запись', 'account'],
  profile: ['Профиль', 'edit'],
  security: ['Безопасность', 'shield'],
  appearance: ['Внешний вид', 'palette'],
  messages: ['Чат и уведомления', 'chat'],
  voice: ['Голос и видео', 'headset'],
  sounds: ['Звуки', 'volume'],
  assistant: ['ИИ-помощник', 'logo'],
} as const;
type SetTab = keyof typeof sections;
let settingsOpener: HTMLElement | null = null;
let setTab: SetTab = 'account';
let ringPreview = false;
let devices: ReturnType<typeof bindDevices> | undefined;

function openSettings(tab: SetTab) {
  if (!S.me) return;
  const select = document.querySelector<HTMLSelectElement>('#settings-section');
  if (setTab !== tab && profDirty()) {
    if (select) select.value = setTab;
    return shakeSavebar();
  }
  if (setTab !== tab) {
    dropDraft();
    if (ringPreview && !ringing()) ringtone(false);
    ringPreview = false;
  }
  setTab = tab;
  if (select) select.value = tab;
  // окно настроек уже открыто — меняем только содержимое вкладки, без повторной анимации появления
  if (document.querySelector('#layer .settings')) {
    document.querySelectorAll<HTMLElement>('#layer .set-nav .sn[data-set]').forEach((b) => b.classList.toggle('sel', b.dataset.set === tab));
    document.querySelector<HTMLElement>('.set-nav-in .sn.sel')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    document.querySelector('.set-body')?.scrollTo(0, 0);
    return renderSettingsTab();
  }
  settingsOpener = document.activeElement as HTMLElement;
  closeMenu();
  chatUx?.closePopovers();
  const tabs = Object.keys(sections) as SetTab[];
  const navBtn = (t: SetTab) => `<button class="sn ${setTab === t ? 'sel' : ''}" data-set="${t}">${ic(sections[t][1], 19)}${sections[t][0]}</button>`;
  $('#layer').innerHTML = `
    <div class="settings" role="dialog" aria-label="Настройки" aria-modal="true">
      <nav class="set-nav" aria-label="Разделы настроек">
        <label class="set-handheld">
          ${ic('gear')}
          <select id="settings-section" aria-label="Раздел настроек">
            ${tabs.map(t => `<option value="${t}" ${setTab === t ? 'selected' : ''}>${sections[t][0]}</option>`).join('')}
          </select>
          ${ic('chevronDown', 18)}
        </label>
        <div class="set-nav-in">
          <div class="set-me">${avatar(S.me, 40)}<div><b>${esc(uname(S.me))}</b><span>Startrack ${__APP_VERSION__}</span></div></div>
          <h5>Личные настройки</h5>
          ${tabs.slice(0,3).map(navBtn).join('')}
          <h5>Приложение</h5>
          ${tabs.slice(3).map(navBtn).join('')}
          <hr>
          <button class="sn danger" data-set="logout">${ic('leave', 19)}Выйти</button>
        </div>
      </nav>
      <div class="set-body">
        <div class="set-content" id="setc"></div>
        <button class="set-close" data-set="close" title="Закрыть" aria-label="Закрыть настройки">${ic('close', 18)}<span>Esc</span></button>
      </div>
    </div>`;
  const picker = $<HTMLSelectElement>('#settings-section');
  picker.onchange = () => openSettings(picker.value as SetTab);
  $('#root').inert = true;
  const activeTab = $('.set-nav-in .sn.sel');
  (picker.offsetWidth ? picker : activeTab).focus({ preventScroll: true });
  activeTab.scrollIntoView({ block: 'nearest' });
  $('#layer').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-set]');
    if (!b) return;
    const t = b.dataset.set!;
    if (t === 'close') return closeSettings();
    if (t === 'logout') {
      if (profDirty()) return shakeSavebar();
      void confirmDlg('Выйти из Startrack?', 'Для повторного входа потребуется пароль. Неотправленные сообщения будут удалены.', 'Выйти')
        .then(ok => { if (ok) logout(); });
      return;
    }
    if (t !== setTab) openSettings(t as SetTab);
  };
  renderSettingsTab();
}

// force — закрыть, даже если в профиле есть несохранённые изменения (выход из аккаунта)
function closeSettings(force = false) {
  if (!force && profDirty()) return shakeSavebar();
  dropDraft();
  devices?.destroy();
  devices = undefined;
  if (ringPreview && !ringing()) ringtone(false);
  ringPreview = false;
  $('#layer').innerHTML = '';
  $('#layer').onclick = null;
  $('#root').inert = false;
  if (S.me && conv()) observeMessages();
  if (!force && settingsOpener?.isConnected) settingsOpener.focus({ preventScroll: true });
  settingsOpener = null;
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.querySelector('.pop')) closePop();
  else if (document.querySelector('.gif-pop')) closeGifPicker();
  else if (document.querySelector('.t-menu')) closeTileMenu();
  else if (document.querySelector('.dlg-bg')) closeDlg();
  else if (document.querySelector('.sb-pop')) closeSoundboard();
  else if (document.querySelector('.lightbox')) closeViewer();
  else if (document.querySelector('.settings')) closeSettings();
});

function bindDesktopSettings() {
  const game = document.getElementById('gameson') as HTMLInputElement | null;
  if (game) game.onchange = () => { store.set('games', game.checked ? '1' : '0'); scanGames(); };
  const desktop = document.getElementById('deskprefs');
  if (!desktop) return;
  tauri.invoke('desktop_prefs').then((p: { tray: boolean; autostart: boolean }) => {
    if (!desktop.isConnected) return;
    desktop.innerHTML = `
      <label class="switch-row"><div><b>Сворачивать в трей при закрытии</b><span>Startrack продолжит принимать сообщения и звонки.</span></div>
        <input type="checkbox" class="switch" id="trayon" ${p.tray ? 'checked' : ''}></label>
      <label class="switch-row"><div><b>Запускать вместе с ${OS_NAME === 'Windows' ? 'Windows' : 'системой'}</b><span>При входе в систему Startrack откроется в трее.</span></div>
        <input type="checkbox" class="switch" id="autoon" ${p.autostart ? 'checked' : ''}></label>`;
    const bind = (id: string, cmd: string) => {
      const field = $<HTMLInputElement>(id, desktop);
      field.onchange = async () => {
        field.disabled = true;
        try {
          const result = await tauri.invoke(cmd, { on: field.checked });
          if (typeof result === 'boolean') field.checked = result;
        } catch (e) { field.checked = !field.checked; toast(String(e)); }
        finally { field.disabled = false; }
      };
    };
    bind('#trayon', 'set_tray');
    bind('#autoon', 'set_autostart');
  }, () => {}); // Older desktop builds have no preferences command.
}

function renderSettingsTab() {
  devices?.destroy();
  devices = undefined;
  const box = document.getElementById('setc');
  if (!box || !S.me) return;
  const me = S.me;
  box.dataset.section = setTab;
  if (setTab === 'profile') return renderProfileEditor(box);
  if (setTab === 'account') {
    box.innerHTML = `
      <h2>Учётная запись</h2>
      <div class="acct">
        <div class="acct-banner" style="${bannerStyle(me)}"></div>
        <div class="acct-head">
          ${avatar(me, 80, true)}
          <div class="acct-id"><b>${esc(uname(me))}</b><span>@${esc(me.username)}</span></div>
        </div>
        <div class="acct-head-btns">
          <button class="btn" data-set="profile">${ic('edit', 16)}Изменить профиль</button>
          <button class="btn sec" data-set="security">${ic('lock', 16)}Сменить пароль</button>
        </div>
      </div>
      <div class="acct-details">
        <div class="acct-f"><h4>Имя пользователя</h4><span>${esc(me.username)}</span></div>
        <div class="acct-f"><h4>ID пользователя</h4><span>${me.id}</span></div>
        <button class="btn sec" id="copy-user" title="Скопировать имя пользователя">${ic('copy', 16)}Скопировать ник</button>
      </div>
      <h3>Подключение</h3>
      <div class="network-card">
        <div><b id="network-status" role="status"></b><span>${esc(S.server)}</span></div>
        <button class="btn sec" id="network-check">Проверить</button>
      </div>
      ${tauri && !ANDROID && !localPreview ? `
        <h3>На этом устройстве</h3>
        <label class="switch-row"><div><b>Показывать, во что я играю</b><span>Друзьям будут видны игра и время в игре.</span></div>
          <input type="checkbox" class="switch" id="gameson" ${store.get('games') !== '0' ? 'checked' : ''}></label>
        <div id="deskprefs"></div>` : ''}
      <hr>
      <button class="btn sec btn-exit" data-set="logout">${ic('leave', 17)}Выйти на этом устройстве</button>`;
    showLinkState();
    $('#copy-user').onclick = async () => {
      try { await navigator.clipboard.writeText(me.username); toast('Ник скопирован'); }
      catch { toast('Нет доступа к буферу обмена. Выделите и скопируйте ник вручную.'); }
    };
    $('#network-check').onclick = () => {
      if (socket.connected && socket.canProbe) {
        $('#network-status').textContent = 'Проверяем связь…';
        socket.probe();
      } else socket.retryNow();
    };
    bindDesktopSettings();
    return;
  }
  if (setTab === 'security') {
    box.innerHTML = `
      <h2>Безопасность</h2>
      <div class="sec-card">
        <h3>Смена пароля</h3>
        <p class="set-hint">После смены пароля на других устройствах потребуется войти заново.</p>
        <form class="sec-form" id="secForm" novalidate autocomplete="off">
          <label class="fld">
            <span>Текущий пароль <i>*</i></span>
            <input type="password" id="oldPass" autocomplete="current-password" placeholder="Введите ваш текущий пароль">
          </label>
          <label class="fld">
            <span>Новый пароль <i>*</i></span>
            <input type="password" id="newPass" autocomplete="new-password" placeholder="Не менее 6 символов">
          </label>
          <label class="fld">
            <span>Повторите новый пароль <i>*</i></span>
            <input type="password" id="repPass" autocomplete="new-password" placeholder="Повторите новый пароль">
          </label>
          <div class="sec-msg err" id="secErr" hidden></div>
          <div class="sec-msg ok" id="secOk" hidden></div>
          <div class="sec-actions">
            <button type="submit" class="btn" id="secSubmit">Сохранить новый пароль</button>
          </div>
        </form>
      </div>
      <h3>Заблокированные пользователи</h3>
      <div id="block-list" class="settings-list" aria-live="polite">Загружаем список…</div>`;
    const list = $('#block-list', box);
    const load = async () => {
      if (!chatUx) return;
      try {
        const blocked = await chatUx.loadBlocked();
        if (!list.isConnected) return;
        list.innerHTML = blocked.length ? blocked.map(user => `
          <div class="blocked-user">
            ${avatar(user, 36)}<div><b>${esc(uname(user))}</b><span>@${esc(user.username)}</span></div>
            <button class="btn sec" data-unblock="${user.id}">Разблокировать</button>
          </div>`).join('') : '<p class="set-hint">Заблокированных пользователей нет.</p>';
        list.querySelectorAll<HTMLButtonElement>('[data-unblock]').forEach(btn => {
          btn.onclick = async () => {
            btn.disabled = true;
            try {
              const id = Number(btn.dataset.unblock);
              if (chatUx?.isUserBlocked(id)) await chatUx.toggleBlockUser(id);
              await load();
            } catch (error) { btn.disabled = false; toast((error as Error).message); }
          };
        });
      } catch {
        list.innerHTML = '<span>Не удалось загрузить список.</span> <button class="btn sec">Повторить</button>';
        $('button', list).onclick = load;
      }
    };
    void load();
    const form = $<HTMLFormElement>('#secForm', box);
    const errBox = $('#secErr', box);
    const okBox = $('#secOk', box);
    const submitBtn = $<HTMLButtonElement>('#secSubmit', box);
    form.onsubmit = async (e) => {
      e.preventDefault();
      errBox.hidden = true;
      okBox.hidden = true;
      const oldPass = $<HTMLInputElement>('#oldPass', box).value;
      const newPass = $<HTMLInputElement>('#newPass', box).value;
      const repPass = $<HTMLInputElement>('#repPass', box).value;
      if (!oldPass) {
        errBox.textContent = 'Введите текущий пароль';
        errBox.hidden = false;
        return;
      }
      if (newPass.length < 6) {
        errBox.textContent = 'Новый пароль должен содержать минимум 6 символов';
        errBox.hidden = false;
        return;
      }
      if (newPass === oldPass) {
        errBox.textContent = 'Новый пароль должен отличаться от текущего';
        errBox.hidden = false;
        return;
      }
      if (newPass !== repPass) {
        errBox.textContent = 'Новые пароли не совпадают';
        errBox.hidden = false;
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = 'Сохранение…';
      try {
        const res = await api('/api/me/password', { oldPassword: oldPass, newPassword: newPass });
        if (res.token) {
          S.token = res.token;
          store.set('token', res.token);
          socket.retryNow();
        }
        okBox.textContent = 'Пароль успешно изменён!';
        okBox.hidden = false;
        form.reset();
        toast('Пароль успешно обновлён');
      } catch (err) {
        errBox.textContent = (err as Error).message || 'Не удалось сменить пароль';
        errBox.hidden = false;
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Сохранить новый пароль';
      }
    };
    return;
  }
  if (setTab === 'messages') {
    const toggle = (key: string, title: string, hint: string, enabled = store.get(key) !== '0') => `
      <label class="switch-row">
        <div><b>${title}</b><span>${hint}</span></div>
        <input class="switch" type="checkbox" data-pref="${key}" ${enabled ? 'checked' : ''}>
      </label>`;
    box.innerHTML = `
      <h2>Чат и уведомления</h2>
      <h3>Сообщения</h3>
      ${toggle('enterSends', 'Отправлять по Enter', 'Shift + Enter всегда переносит строку. Ctrl + Enter отправляет сообщение при любом режиме.', enterSends())}
      ${toggle('chatPreviews', 'Показывать текст в списке чатов', 'Если выключить, под именем будет виден только статус или число участников.')}
      <div id="ux-appearance"></div>
      <h3>Уведомления</h3>
      ${toggle('notify', 'Всплывающие уведомления', 'О новых сообщениях и звонках на этом устройстве.')}
      ${toggle('notifyPreview', 'Показывать текст в уведомлении', 'Если выключить, текст сообщения и имя вложения будут скрыты.')}
      <div id="notification-permission"></div>
      <p class="set-hint">Уведомления отдельной беседы можно изменить с помощью колокольчика в её меню.</p>
      <button type="button" class="btn sec" id="chat-shortcuts">${ic('keyboard', 18)}Горячие клавиши</button>`;
    $('#chat-shortcuts', box).onclick = () => quickSwitcher?.openShortcuts();
    chatUx?.renderAppearanceControls($('#ux-appearance', box));
    const permission = $('#notification-permission', box);
    const update = () => {
      const enabled = store.get('notify') !== '0';
      $<HTMLInputElement>('[data-pref="notifyPreview"]', box).disabled = !enabled;
      permission.innerHTML = '';
      if (tauri || !enabled) return;
      if (!('Notification' in window)) { permission.textContent = 'В этом браузере системные уведомления недоступны.'; return; }
      if (Notification.permission === 'granted') { permission.textContent = 'Браузер разрешил уведомления.'; return; }
      if (Notification.permission === 'denied') { permission.textContent = 'Разрешите уведомления для этого сайта в настройках браузера.'; return; }
      permission.innerHTML = '<button class="btn sec" id="notifyperm">Разрешить уведомления в браузере</button>';
      $('#notifyperm', box).onclick = async () => {
        try { await Notification.requestPermission(); update(); }
        catch { toast('Не удалось запросить разрешение браузера.'); }
      };
    };
    box.querySelectorAll<HTMLInputElement>('[data-pref]').forEach(input => {
      input.onchange = () => {
        const key = input.dataset.pref!;
        store.set(key, input.checked ? '1' : '0');
        if (key === 'chatPreviews') renderDmList();
        if (key === 'enterSends') document.querySelector('#send textarea')?.setAttribute('enterkeyhint', input.checked ? 'send' : 'enter');
        if (key === 'notify') update();
      };
    });
    update();
    return;
  }
  if (setTab === 'appearance') {
    const cur = curTheme();
    const curObj = THEMES.find((x) => x.id === cur) || THEMES[0];
    const isCustom = cur === 'custom';
    let cust = { c1: '#4a00e0', c2: '#8e2de2', mode: 'dark' };
    try {
      const saved = store.get('customTheme');
      if (saved) cust = { ...cust, ...JSON.parse(saved) };
    } catch {}

    box.innerHTML = `
      <h2>Внешний вид</h2>
      <h3>Цветовые темы</h3>

      <div class="theme-status-card">
        <div>
          <b>${esc(curObj.name)}</b>
          <span>${curObj.desc || (curObj.light || curObj.mode === 'light' ? 'Светлая тема оформления' : 'Тёмная тема оформления')}</span>
        </div>
        ${cur !== DEFAULT_THEME ? `<button class="btn sec" id="themeReset">По умолчанию</button>` : ''}
      </div>

      <div class="swatch-grid">
        ${THEMES.map((t) => {
          const sel = t.id === cur;
          const bg = t.id === 'custom' 
            ? `linear-gradient(135deg, ${cust.c1}, ${cust.c2})` 
            : (t.gradient || t.baseBg || '#2c2d32');
          return `
            <button type="button" class="swatch-item ${sel ? 'sel' : ''} ${t.id === 'custom' ? 'swatch-custom' : ''}"
                    data-tid="${t.id}" aria-label="${esc(t.name)}" aria-pressed="${sel}"
                    ${t.id === DEFAULT_THEME || t.id === 'vice-city' ? '' : `style="background:${bg};"`}>
              ${t.id === 'custom' ? `
                <span class="swatch-icon">${ic('palette', 26)}</span>
              ` : ''}
              ${sel ? `<span class="swatch-check">${ic('check', 14)}</span>` : ''}
              <span class="swatch-name">${esc(t.name)}</span>
            </button>
          `;
        }).join('')}
      </div>

      ${isCustom ? `
        <div class="custom-theme-box">
          <h4>Настройка своей темы</h4>
          <div class="custom-theme-row">
            <label class="custom-color-pick">
              <span>Цвет 1:</span>
              <input type="color" id="custC1" value="${cust.c1}">
            </label>
            <label class="custom-color-pick">
              <span>Цвет 2:</span>
              <input type="color" id="custC2" value="${cust.c2}">
            </label>
            <label class="custom-color-pick">
              <span>Режим:</span>
              <select id="custMode">
                <option value="dark" ${cust.mode === 'dark' ? 'selected' : ''}>Тёмный интерфейс</option>
                <option value="light" ${cust.mode === 'light' ? 'selected' : ''}>Светлый интерфейс</option>
              </select>
            </label>
          </div>
        </div>
      ` : ''}

      <h3>Анимация и оформление</h3>
      <label class="switch-row">
        <div>
          <b>Уменьшить движение</b>
          <span>Убрать анимации и плавные переходы. Если они отключены в системе, Startrack учтёт это автоматически.</span>
        </div>
        <input type="checkbox" class="switch" id="less-motion" ${store.get('lessMotion') === '1' ? 'checked' : ''}>
      </label>
      <label class="switch-row">
        <div>
          <b>Маскот Нова</b>
          <span>Показывать Нову на пустых экранах и в начале новых бесед.</span>
        </div>
        <input type="checkbox" class="switch" id="mascot_toggle" ${mascotOn() ? 'checked' : ''}>
      </label>
    `;
    const motion = $<HTMLInputElement>('#less-motion', box);
    motion.onchange = () => { store.set('lessMotion', motion.checked ? '1' : '0'); setMotion(); };

    box.querySelectorAll<HTMLButtonElement>('[data-tid]').forEach((c) => {
      c.onclick = (event) => {
        const id = c.dataset.tid!;
        applyTheme(id);
        renderSettingsTab();
        if (event.detail === 0) box.querySelector<HTMLButtonElement>(`[data-tid="${id}"]`)?.focus();
      };
    });

    const mToggle = document.getElementById('mascot_toggle') as HTMLInputElement | null;
    if (mToggle) {
      mToggle.onchange = () => {
        store.set('mascot', mToggle.checked ? '1' : '0');
        renderChat();
      };
    }

    const rst = document.getElementById('themeReset');
    if (rst) rst.onclick = () => {
      applyTheme(DEFAULT_THEME);
      renderSettingsTab();
      box.querySelector<HTMLButtonElement>(`[data-tid="${DEFAULT_THEME}"]`)?.focus();
    };

    if (isCustom) {
      const updateCust = () => {
        const c1 = (document.getElementById('custC1') as HTMLInputElement).value;
        const c2 = (document.getElementById('custC2') as HTMLInputElement).value;
        const mode = (document.getElementById('custMode') as HTMLSelectElement).value;
        store.set('customTheme', JSON.stringify({ c1, c2, mode }));
        applyTheme('custom');
        const custSwatch = box.querySelector<HTMLElement>('[data-tid="custom"]');
        if (custSwatch) custSwatch.style.background = `linear-gradient(135deg, ${c1}, ${c2})`;
      };
      const c1El = document.getElementById('custC1') as HTMLInputElement;
      const c2El = document.getElementById('custC2') as HTMLInputElement;
      const mEl = document.getElementById('custMode') as HTMLSelectElement;
      if (c1El) c1El.oninput = updateCust;
      if (c2El) c2El.oninput = updateCust;
      if (mEl) mEl.onchange = updateCust;
    }
    return;
  }
  if (setTab === 'assistant') {
    const on = verityOn();
    const pers = verityPersonality();
    box.innerHTML = `
      <h2>${pers ? 'Чат-бот Верити™' : 'ИИ-помощник Startrack'}</h2>
      <p class="set-hint">${pers ? 'Персонаж из Minecraft и умный помощник на базе нейросети прямо в Startrack.' : 'Интеллектуальный виртуальный помощник на базе нейросети прямо в Startrack.'}</p>

      <div class="v-settings-card">
        <div class="v-settings-top">
          <div class="v-settings-avatar">${pers ? verityFace(on ? 'smile' : 'neutral', 64) : aiAvatar(64)}</div>
          <div class="v-settings-desc">
            <b>${pers ? 'Верити™ — персонаж-помощник' : 'Нейтральный ИИ-помощник'}</b>
            <p>${pers ? 'Жёлтый смайлик из сериала по Minecraft с живым характером. Умеет отвечать на любые вопросы: помощь по учёбе, программирование, игры, советы или просто беседа.' : 'Умный виртуальный ассистент. Отвечает на любые вопросы по учёбе, программированию, играм, технологиям и мессенджеру.'}</p>
            <div class="v-settings-badge ${on ? 'on' : 'off'}">
              <span class="status-dot"></span> ${on ? (pers ? 'Включён — Личность Верити' : 'Включён — Нейтральный режим') : 'Скрыт из интерфейса'}
            </div>
          </div>
        </div>

        <label class="switch-row v-settings-switch">
          <div>
            <b>Отображать ${pers ? 'Верити' : 'ИИ-помощника'} в списке личных сообщений</b>
            <span>Доступ к чат-боту в левой панели мессенджера</span>
          </div>
          <input type="checkbox" class="switch" id="verity_main_toggle" ${on ? 'checked' : ''}>
        </label>

        ${on ? `
          <label class="switch-row" style="margin-top:14px; padding-top:14px; border-top:1px solid var(--line2);">
            <div>
              <b>Личность Верити (персонаж из Minecraft)</b>
              <span>Эмоции, живые реакции на тон общения и розыгрыши (выключите для нейтрального режима без имени Верити)</span>
            </div>
            <input type="checkbox" class="switch" id="verity_pers_toggle" ${pers ? 'checked' : ''}>
          </label>
        ` : ''}
      </div>

      ${on && pers ? `
        <div class="v-settings-details">
          <h3>О характере Верити</h3>
          <p class="set-hint">Личность включена: Верити реагирует на тон ваших сообщений, меняет лица и может подшучивать над собеседником. Помогает по делу, честно и держит достоинство.</p>
        </div>
      ` : on ? `
        <div class="v-settings-details">
          <h3>Нейтральный режим активен</h3>
          <p class="set-hint">Личность отключена: ассистент отвечает как классический дружелюбный и полезный ИИ, без сарказма, без упоминания Верити, смены настроения и розыгрышей.</p>
        </div>
      ` : `
        <div class="v-settings-empty">
          <p class="set-hint">Чат-бот полностью скрыт из боковой панели.</p>
        </div>
      `}

      ${on ? `
        <div class="v-settings-actions" style="margin-top:20px;">
          <h3>Что умеет</h3>
          <p class="set-hint">Можно прислать ему фото, видео, аудио, документы и ссылки — он посмотрит и сам сходит по ссылке, а свежее найдёт в интернете.</p>
          ${!ANDROID && tauri && !localPreview ? `
          <div id="vPcSec" hidden>
          <h3 style="margin-top:24px;">Доступ к компьютеру</h3>
          <p class="set-hint">${pers ? 'Верити может' : 'Ассистент может'} работать на этом компьютере как ассистент-программист: писать и запускать код, выполнять команды, открывать программы, файлы и сайты. В своей рабочей папке он хозяйничает сам, а всё остальное делает только после «Разрешить» в системном окне.</p>
          <div class="v-pc-modes" id="vPcModes">
            <label><input type="radio" name="vpc" value="off"><span><b>Выключен</b>Только переписка: ничего на компьютере не делает</span></label>
            <label><input type="radio" name="vpc" value="ask"><span><b>Спрашивать</b>Каждое действие вне рабочей папки — с твоего разрешения</span></label>
            <label><input type="radio" name="vpc" value="auto"><span><b>Без вопросов</b>Делает всё, о чём попросишь, сразу. Только если доверяешь</span></label>
          </div>
          <p class="set-hint" id="vPcWs"></p>
          </div>` : ''}

          <h3 style="margin-top:24px;">Управление беседой</h3>
          <p class="set-hint">Если вы хотите начать диалог с чистого листа, можно сбросить историю сообщений.</p>
          <button class="btn sec" id="vSettingsClear">${ic('trash', 16)} ${pers ? 'Очистить историю с Верити' : 'Очистить историю переписки'}</button>
        </div>
      ` : ''}
    `;

    const toggle = document.getElementById('verity_main_toggle') as HTMLInputElement | null;
    if (toggle) {
      toggle.onchange = () => {
        const checked = toggle.checked;
        store.set('verity', checked ? '1' : '0');
        if (!checked) {
          if (verityOpen()) {
            closeVerity();
            goHome();
          }
          stopPranks();
          toast(pers ? 'Чат-бот Верити скрыт' : 'ИИ-помощник скрыт');
        } else {
          toast(pers ? 'Чат-бот Верити включён в личных сообщениях' : 'ИИ-помощник включён в личных сообщениях');
        }
        renderFriends();
        renderChat();
        renderSettingsTab();
      };
    }

    const persToggle = document.getElementById('verity_pers_toggle') as HTMLInputElement | null;
    if (persToggle) {
      persToggle.onchange = () => {
        const checked = persToggle.checked;
        store.set('verity_pers', checked ? '1' : '0');
        if (!checked) stopPranks();
        toast(checked ? 'Личность Верити включена' : 'Личность Верити выключена (нейтральный режим)');
        renderFriends();
        renderChat();
        renderSettingsTab();
      };
    }

    const modes = document.getElementById('vPcModes');
    if (modes) {
      const show = (m: string) => modes.querySelectorAll<HTMLInputElement>('input').forEach((i) => { i.checked = i.value === m; });
      pcInfo().then((pc) => {
        if (!pc) return;
        document.getElementById('vPcSec')!.hidden = false;
        show(pc.mode);
        const ws = document.getElementById('vPcWs')!;
        ws.innerHTML = `Рабочая папка: <code>${esc(pc.workspace)}</code> <button class="btn sec" id="vPcOpen">Открыть</button>`;
        ws.querySelector('#vPcOpen')!.addEventListener('click', () => tauri.invoke('reveal_file', { path: pc.workspace }).catch(() => {}));
      });
      modes.onchange = async (e) => {
        const want = (e.target as HTMLInputElement).value as 'off' | 'ask' | 'auto';
        try {
          const got = await setPcMode(want);
          show(got);
          toast(got === 'off' ? (pers ? 'Верити больше не трогает компьютер' : 'Ассистент больше не трогает компьютер') : got === 'ask' ? (pers ? 'Верити будет спрашивать разрешение' : 'Ассистент будет спрашивать разрешение') : want === got ? (pers ? 'Верити работает без вопросов' : 'Ассистент работает без вопросов') : 'Оставил как было');
        } catch (err) { toast(String(err)); pcInfo().then((pc) => pc && show(pc.mode)); }
      };
    }

    const clr = document.getElementById('vSettingsClear');
    if (clr) {
      clr.onclick = async () => {
        const title = pers ? 'Очистить переписку с Верити' : 'Очистить переписку с ассистентом';
        const msg = pers ? 'Верити забудет всю историю разговора.' : 'Вся история диалога с ИИ-помощником будет очищена.';
        if (await confirmDlg(title, msg, 'Очистить')) {
          clearVerity();
          toast('История переписки очищена');
        }
      };
    }
    return;
  }
  if (setTab === 'sounds') {
    const name = store.get('ringName');
    const server = !!store.get('srvRingVer');
    box.innerHTML = `
      <h2>Звуки</h2>
      <h3>Мелодия входящего звонка</h3>
      <div class="ring-card">
        <span class="ring-ic">${ic('bell', 22)}</span>
        <div><b>${name ? esc(name) : server ? 'Мелодия сервера' : 'Стандартная (Glass Bell)'}</b>
          <span>${name ? 'Своя мелодия на этом устройстве' : server ? 'Общая мелодия, загружена с сервера' : 'Мелодия Startrack (Glass Bell Arpeggio)'}</span></div>
        <button class="rbtn" id="rplay" title="Прослушать">${ic(ringPreview ? 'stop' : 'play')}</button>
      </div>
      <div class="row">
        <button class="btn" id="rpick">Выбрать файл…</button>
        <button class="btn sec" id="rdef" ${name ? '' : 'disabled'}>По умолчанию</button>
      </div>
      <input type="file" id="rfile" accept="audio/*" hidden>
      <hr>
      <h3>Звуки приложения</h3>
      <label class="fld sfx-vol"><span>Громкость звуков</span><input type="range" id="sfxvol" min="0" max="100" value="${Math.round(sfxVol * 100)}"></label>
      ${(Object.keys(SFX_GROUPS) as SfxGroup[]).map((g) => `
        <div class="switch-row sfx-row"><div><b>${SFX_GROUPS[g].title}</b><span>${SFX_GROUPS[g].hint}</span></div>
          <button class="rbtn" data-sfx="${g}" title="Прослушать">${ic('play')}</button>
          <input type="checkbox" class="switch" data-sfxon="${g}" ${sfxOn(g) ? 'checked' : ''}></div>`).join('')}`;
    $<HTMLInputElement>('#sfxvol').onchange = (e) => { setSfxVol(Number((e.target as HTMLInputElement).value) / 100); sfx('message', true); };
    box.querySelectorAll<HTMLElement>('[data-sfx]').forEach((b) => (b.onclick = () => {
      const all = SFX_GROUPS[b.dataset.sfx as SfxGroup].sounds;
      all.forEach((x, i) => setTimeout(() => sfx(x, true), i * 700));
    }));
    box.querySelectorAll<HTMLInputElement>('[data-sfxon]').forEach((c) => (c.onchange = () => setSfxOn(c.dataset.sfxon as SfxGroup, c.checked)));
    $('#rplay').onclick = () => {
      if (ringing()) return;
      ringPreview = !ringPreview;
      ringtone(ringPreview, true);
      $('#rplay').innerHTML = ic(ringPreview ? 'stop' : 'play');
    };
    $('#rpick').onclick = () => $('#rfile').click();
    $<HTMLInputElement>('#rfile').onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      if (file.size > 30e6) return toast('Файл больше 30 МБ');
      await idb('readwrite', (s) => s.put(file, 'ringtone'));
      store.set('ringName', file.name);
      toast('Мелодия звонка сохранена');
      if (!ringing()) ringtone(false);
      ringPreview = false;
      renderSettingsTab();
    };
    $('#rdef').onclick = async () => {
      await idb('readwrite', (s) => s.delete('ringtone'));
      store.set('ringName', '');
      toast(store.get('srvRingVer') ? 'Мелодия сервера' : 'Стандартная мелодия');
      if (!ringing()) ringtone(false);
      ringPreview = false;
      renderSettingsTab();
    };
    return;
  }

  const opt = (o: Record<string, string>, v: string) =>
    Object.entries(o).map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');
  box.innerHTML = `
    <h2>Голос и видео</h2>
    <div class="grid2">
      <label class="fld"><span>Микрофон</span><select id="smic"><option>Загрузка…</option></select></label>
      <label class="fld"><span>Динамики</span><select id="sout"><option>Загрузка…</option></select></label>
      <label class="fld"><span>Громкость звука</span><input type="range" id="svol" min="0" max="100" value="${Math.round(C.vol * 100)}"></label>
    </div>
    <div class="mictest">
      <button class="btn" id="smt">Проверка микрофона</button>
      <div class="meter" id="meter">${'<i></i>'.repeat(48)}</div>
    </div>
    <p class="set-hint">Для проверки наденьте наушники. Вы услышите свой голос и увидите уровень сигнала.</p>
    <hr>
    <h3>Камера</h3>
    <div class="device-camera">
      <label class="fld"><span>Видеовход</span><select id="scam"><option>Загрузка…</option></select></label>
      <button class="btn" id="sct" aria-controls="camera-preview">Проверка камеры</button>
    </div>
    <video id="camera-preview" muted playsinline hidden aria-label="Предпросмотр с камеры"></video>
    <p class="set-hint">Во время проверки видео видите только вы.</p>
    <hr>
    <h3>Обработка голоса</h3>
    <label class="radio"><input type="radio" name="prof" value="1" ${C.ns ? 'checked' : ''}><div><b>Изоляция голоса</b><span>Только ваш голос: шумоподавление, эхоподавление и автоусиление</span></div></label>
    <label class="radio"><input type="radio" name="prof" value="0" ${C.ns ? '' : 'checked'}><div><b>Студия</b><span>Чистый звук: открытый микрофон без обработки</span></div></label>
    <hr>
    <h3>Режим микрофона</h3>
    <div id="ce-ptt-settings"></div>
    <hr>
    <h3>Демонстрация экрана</h3>
    <div class="grid3">
      <label class="fld"><span>Качество</span><select id="sq">${opt({ '720p30': '720p 30 FPS', '1080p30': '1080p 30 FPS', '1080p60': '1080p 60 FPS', '1440p60': '1440p 60 FPS' }, C.quality)}</select></label>
      <label class="fld"><span>Режим</span><select id="sh">${opt({ motion: 'Плавность (игры, видео)', detail: 'Чёткость (текст, код)' }, C.hint)}</select></label>
      <label class="fld"><span>Кодек</span><select id="sc">${opt({ ...(H264 ? { h264: 'H.264 (аппаратный)' } : {}), vp9: 'VP9', av1: 'AV1' }, C.codec)}</select></label>
    </div>
    <hr>
    <h3>Соединение</h3>
    <label class="switch-row"><div><b>TCP-режим (для VPN)</b><span>Медиа через TLS-туннель: стабильно за VPN, чуть больше задержка. При VPN включается сам.</span></div>
      <input type="checkbox" class="switch" id="srelay" ${C.relay ? 'checked' : ''}></label>`;

  const bind = (id: string, key: 'quality' | 'hint' | 'codec') =>
    ($<HTMLSelectElement>(id).onchange = (e) => {
      (C as any)[key] = (e.target as HTMLSelectElement).value;
      store.set(key, (C as any)[key]);
    });
  bind('#sq', 'quality'); bind('#sh', 'hint'); bind('#sc', 'codec');
  $<HTMLInputElement>('#svol').oninput = (e) => {
    C.vol = Number((e.target as HTMLInputElement).value) / 100;
    store.set('vol', String(C.vol));
    applyVolumes();
    devices?.setVolume();
  };
  box.querySelectorAll<HTMLInputElement>('input[name=prof]').forEach((r) => (r.onchange = () => {
    C.ns = r.value === '1';
    store.set('ns', C.ns ? '1' : '0');
    const t = C.room?.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
    t?.restartTrack({ deviceId: C.micId || undefined, echoCancellation: C.ns, noiseSuppression: C.ns, autoGainControl: C.ns })
      .catch(() => toast('Не удалось применить настройки микрофона в этом звонке.'));
    devices?.refreshMic();
  }));
  $<HTMLInputElement>('#srelay').onchange = (e) => {
    const on = (e.target as HTMLInputElement).checked;
    if (on && C.room) { setRelay(true); return reconnect(true); }
    setRelay(on);
    if (C.room) toast('Применится со следующего звонка');
  };
  devices = bindDevices(box, {
    current: kind => kind === 'videoinput' ? callExtras?.getSelectedCameraId() || '' : kind === 'audioinput' ? C.micId : C.outId,
    async change(kind, id) {
      if (kind === 'videoinput') return callExtras?.setCameraDevice(id);
      const key = kind === 'audioinput' ? 'micId' : 'outId';
      if (C.room && !await C.room.switchActiveDevice(kind, id, !!id)) throw new Error();
      C[key] = id;
      store.set(key, id);
      if (key === 'outId') { setSfxOutput(id); setAudioGainSink(id); }
    },
    volume: () => C.vol,
    noiseSuppression: () => C.ns,
    toast,
  });
  const pttHost = document.getElementById('ce-ptt-settings');
  if (pttHost && callExtras) callExtras.renderPttSettings(pttHost);
}

// ---------- редактор профиля ----------
// Черновик: что поменяли, но ещё не сохранили. Картинка: { blob, url } — новая, null — убрать, undefined — как было
type Img = { blob: Blob; url: string } | null | undefined;
type Draft = { display: string; pronouns: string; bio: string; custom: string; bcolor: string; avatar: Img; banner: Img };
let draft: Draft | null = null;
const BANNER_COLORS = ['', '#5865f2', '#3ba55c', '#faa61a', '#ed4245', '#eb459e', '#00a8fc', '#9b59b6', '#1abc9c', '#2b2d31'];
const TEXT_FIELDS = ['display', 'pronouns', 'bio', 'custom', 'bcolor'] as const;

const newDraft = (): Draft => ({ ...Object.fromEntries(TEXT_FIELDS.map((k) => [k, S.me![k] || ''])) as Pick<Draft, typeof TEXT_FIELDS[number]>, avatar: undefined, banner: undefined });
function dropDraft() {
  for (const img of [draft?.avatar, draft?.banner]) if (img) URL.revokeObjectURL(img.url);
  draft = null;
}
const profDirty = () => !!draft && !!S.me && (draft.avatar !== undefined || draft.banner !== undefined
  || TEXT_FIELDS.some((k) => draft![k] !== (S.me![k] || '')));
function shakeSavebar() {
  const bar = document.querySelector<HTMLElement>('.savebar');
  if (!bar) return;
  bar.classList.remove('shake');
  void bar.offsetWidth; // перезапуск анимации
  bar.classList.add('shake');
}

// Как будет выглядеть профиль после сохранения
function draftUser(): User {
  const d = draft!;
  const img = (i: Img, cur?: string) => i === undefined ? cur : i?.url ?? '';
  return { ...S.me!, display: d.display.trim(), pronouns: d.pronouns.trim(), bio: d.bio.trim(), custom: d.custom.trim(), bcolor: d.bcolor,
    avatar: img(d.avatar, S.me!.avatar), banner: img(d.banner, S.me!.banner) };
}
function drawPreview() {
  const box = document.getElementById('pf-preview');
  if (!box || !draft) return;
  const u = draftUser();
  box.innerHTML = cardHtml(u, 'preview', infoHtml(u) + '<div class="pc-btns"><button class="btn" tabindex="-1">Пример кнопки</button></div>');
  const bar = document.querySelector<HTMLElement>('.savebar')!;
  bar.hidden = !profDirty();
  document.querySelectorAll<HTMLElement>('.pfe-sw').forEach((s) => s.classList.toggle('on', s.dataset.c === draft!.bcolor));
  $<HTMLButtonElement>('#pf-avdel').disabled = !u.avatar;
  $<HTMLButtonElement>('#pf-bndel').disabled = !u.banner;
  $('#pf-bio-n').textContent = String(190 - draft.bio.length);
}

function renderProfileEditor(box: HTMLElement) {
  draft ??= newDraft();
  const d = draft;
  const me = S.me!;
  box.innerHTML = `
    <h2>Профиль</h2>
    <div class="pfe" id="pfedit">
      <div class="pfe-form">
        <label class="fld"><span>Отображаемое имя</span><input id="pf-display" maxlength="32" placeholder="${esc(me.username)}" spellcheck="false"></label>
        <label class="fld"><span>Местоимения</span><input id="pf-pronouns" maxlength="40" placeholder="Добавьте местоимения" spellcheck="false"></label>
        <hr>
        <div class="fld"><span>Аватар</span>
          <p class="set-hint">PNG, JPEG, WebP или анимированный GIF — его тоже можно обрезать.</p>
          <div class="row"><button class="btn" id="pf-av">Сменить аватар</button><button class="btn lnk" id="pf-avdel">Удалить аватар</button></div></div>
        <hr>
        <div class="fld"><span>Баннер профиля</span>
          <div class="row"><button class="btn" id="pf-bn">${ic('image', 18)}Загрузить картинку</button><button class="btn lnk" id="pf-bndel">Убрать картинку</button></div></div>
        <div class="fld"><span>Цвет баннера</span>
          <div class="pfe-colors">${BANNER_COLORS.map((c) => `<button class="pfe-sw ${c ? '' : 'auto'}" data-c="${c}" style="background:${c || avColor(me.id)}" title="${c ? c : 'По умолчанию'}"></button>`).join('')}
            <label class="pfe-sw pick" title="Свой цвет">${ic('edit', 16)}<input type="color" id="pf-color"></label></div></div>
        <hr>
        <div class="fld"><span>Свой статус</span>
          <div class="cst-in"><input id="pf-custom" maxlength="128" placeholder="Чем заняты?" spellcheck="false"><button type="button" class="emo-btn" title="Выбрать эмодзи"><span class="emo">${EMO_BTN[0]}</span></button></div></div>
        <div class="fld"><span>Обо мне</span>
          <p class="set-hint">Пара слов о себе — увидят все, кто откроет ваш профиль.</p>
          <div class="pfe-bio"><textarea id="pf-bio" maxlength="190" rows="4" placeholder="Опишите себя в трёх эмодзи"></textarea>
            <button type="button" class="emo-btn" title="Выбрать эмодзи"><span class="emo">${EMO_BTN[0]}</span></button><small id="pf-bio-n"></small></div></div>
      </div>
      <div class="pfe-prev"><h5>Предпросмотр</h5><div id="pf-preview"></div></div>
    </div>
    <input type="file" id="pf-file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
    <div class="savebar" hidden><span>Есть несохранённые изменения</span>
      <button class="btn lnk" id="pf-reset">Сбросить</button><button class="btn green" id="pf-save">Сохранить</button></div>`;
  for (const k of ['display', 'pronouns', 'custom', 'bio'] as const) {
    const el = $<HTMLInputElement>('#pf-' + k);
    el.value = d[k];
    el.addEventListener('input', () => { d[k] = el.value; drawPreview(); });
  }
  bindEmoji($<HTMLInputElement>('#pf-custom'), $('.cst-in .emo-btn', box));
  bindEmoji($<HTMLTextAreaElement>('#pf-bio'), $('.pfe-bio .emo-btn', box));
  box.querySelectorAll<HTMLElement>('.pfe-sw[data-c]').forEach((s) => (s.onclick = () => { d.bcolor = s.dataset.c!; drawPreview(); }));
  const color = $<HTMLInputElement>('#pf-color');
  color.value = d.bcolor || avColor(me.id);
  color.oninput = () => { d.bcolor = color.value; drawPreview(); };
  // картинки: выбрать файл -> обрезать -> в черновик
  const file = $<HTMLInputElement>('#pf-file');
  let kind: 'avatar' | 'banner' = 'avatar';
  const setImg = (k: 'avatar' | 'banner', img: Img) => {
    const old = d[k];
    if (old) URL.revokeObjectURL(old.url);
    d[k] = img === null && !me[k] ? undefined : img; // убрать то, чего и не было, — не изменение
    drawPreview();
  };
  $('#pf-av').onclick = () => { kind = 'avatar'; file.click(); };
  $('#pf-bn').onclick = () => { kind = 'banner'; file.click(); };
  $('#pf-avdel').onclick = () => setImg('avatar', null);
  $('#pf-bndel').onclick = () => setImg('banner', null);
  file.onchange = async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    const blob = await cropImage(f, kind);
    if (blob) setImg(kind, { blob, url: URL.createObjectURL(blob) });
  };
  $('#pf-reset').onclick = () => { dropDraft(); renderSettingsTab(); };
  $('#pf-save').onclick = saveProfile;
  drawPreview();
}

async function uploadImage(blob: Blob, kind: 'avatar' | 'banner') {
  let r: Response;
  try {
    r = await fetch(`${S.server}/api/me/image?kind=${kind}`, {
      method: 'POST', body: blob, signal: AbortSignal.timeout(120000),
      headers: { Authorization: 'Bearer ' + S.token, 'Content-Type': blob.type },
    });
  } catch { throw new Error('Не удалось загрузить картинку: нет связи с сервером'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Не удалось загрузить картинку: HTTP ' + r.status);
  return data as User;
}

async function saveProfile() {
  const d = draft;
  const btn = document.querySelector<HTMLButtonElement>('#pf-save');
  if (!d || !btn) return;
  btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span>';
  try {
    for (const k of ['avatar', 'banner'] as const) {
      const img = d[k];
      if (img) { Object.assign(S.me!, await uploadImage(img.blob, k)); URL.revokeObjectURL(img.url); d[k] = undefined; }
    }
    const body: Record<string, unknown> = Object.fromEntries(TEXT_FIELDS.map((k) => [k, d[k]]));
    for (const k of ['avatar', 'banner'] as const) if (d[k] === null) body[k] = null;
    Object.assign(S.me!, await api('/api/me/profile', body));
    dropDraft();
    renderMe();
    const head = document.querySelector('#layer .set-me');
    if (head) head.innerHTML = `${avatar(S.me!, 40)}<div><b>${esc(uname(S.me!))}</b><span>Startrack ${__APP_VERSION__}</span></div>`;
    openSettings('profile');
    toast('Профиль сохранён');
  } catch (err) {
    toast((err as Error).message);
    btn.disabled = false;
    btn.textContent = 'Сохранить';
    drawPreview();
  }
}

// Обрезка картинки, как в Discord: двигаем мышью, масштаб — ползунком или колесом.
// Аватарка — квадрат 512×512 (показывается кругом), баннер — 1500×600.
// Анимированный GIF обрезаем покадрово и собираем обратно поменьше (gw×gh), чтобы влез в 8 МБ.
const CROP = { avatar: { w: 300, h: 300, ow: 512, oh: 512, gw: 256, gh: 256 }, banner: { w: 480, h: 192, ow: 1500, oh: 600, gw: 600, gh: 240 } };
const MAX_IMAGE = 8 * 1048576; // как на сервере
async function cropImage(file: File, kind: 'avatar' | 'banner'): Promise<Blob | null> {
  if (!/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(file.type)) { toast('Нужна картинка: PNG, JPEG, WebP или GIF'); return null; }
  const anim = file.type === 'image/gif' ? await decodeGif(file) : null;
  // старый WebView без разбора GIF по кадрам — отправляем как есть, чтобы не пропала анимация
  if (file.type === 'image/gif' && !anim && !('ImageDecoder' in window)) {
    if (file.size <= MAX_IMAGE) return file;
    toast('GIF больше 8 МБ'); return null;
  }
  let src: CanvasImageSource, sw: number, sh: number, url = '';
  if (anim) { src = anim.first; sw = anim.w; sh = anim.h; }
  else {
    url = URL.createObjectURL(file);
    const img = new Image();
    const ok = await new Promise<boolean>((r) => { img.onload = () => r(true); img.onerror = () => r(false); img.src = url; });
    if (!ok || !img.naturalWidth) { URL.revokeObjectURL(url); toast('Не удалось открыть картинку'); return null; }
    src = img; sw = img.naturalWidth; sh = img.naturalHeight;
  }
  const c = CROP[kind];
  return new Promise((resolve) => {
    const bg = showDlg('crop', `
      <h3>Изменить изображение</h3>
      ${anim ? `<p>Анимированный GIF — анимация сохранится (${anim.count} ${plural(anim.count, 'кадр', 'кадра', 'кадров')}).</p>` : ''}
      <div class="crop-box ${kind}" style="--cw:${c.w}px;--ch:${c.h}px;aspect-ratio:${c.w}/${c.h}"><canvas></canvas><div class="crop-mask"></div></div>
      <div class="crop-zoom">${ic('image', 16)}<input type="range" min="1" max="4" step="0.01" value="1">${ic('image', 24)}</div>
      <div class="dlg-btns"><button class="btn lnk" data-r="reset">Сбросить</button><span class="grow"></span><button class="btn sec" data-r="0">Отмена</button><button class="btn" data-r="1">Применить</button></div>`);
    const cv = $<HTMLCanvasElement>('canvas', bg);
    const zoomEl = $<HTMLInputElement>('input', bg);
    const dpr = devicePixelRatio || 1;
    cv.width = c.w * dpr;
    cv.height = c.h * dpr;
    const base = Math.max(c.w / sw, c.h / sh); // «cover»: картинка всегда закрывает рамку
    let zoom = 1, x = 0, y = 0; // сдвиг центра картинки от центра рамки, в пикселях рамки
    const clamp = () => {
      const w = sw * base * zoom, h = sh * base * zoom;
      x = Math.max(-(w - c.w) / 2, Math.min((w - c.w) / 2, x));
      y = Math.max(-(h - c.h) / 2, Math.min((h - c.h) / 2, y));
    };
    const paint = (ctx: CanvasRenderingContext2D, k: number, img: CanvasImageSource = src) => {
      const s = base * zoom * k;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, (c.w * k) / 2 + x * k - (sw * s) / 2, (c.h * k) / 2 + y * k - (sh * s) / 2, sw * s, sh * s);
    };
    const draw = () => {
      clamp();
      const ctx = cv.getContext('2d')!;
      ctx.clearRect(0, 0, cv.width, cv.height);
      paint(ctx, dpr);
    };
    const setZoom = (z: number) => { zoom = Math.max(1, Math.min(4, z)); zoomEl.value = String(zoom); draw(); };
    zoomEl.oninput = () => setZoom(Number(zoomEl.value));
    cv.onwheel = (e) => { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); };

    // Перетаскивание одним пальцем / мышью и масштабирование двумя пальцами (pinch-to-zoom) с учётом реального размера холста
    const pts = new Map<number, { x: number; y: number }>();
    let pinchDist = 0, pinchZoom = 1;
    const scaleOf = () => c.w / (cv.clientWidth || c.w);
    cv.onpointerdown = (e) => {
      cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        pinchZoom = zoom;
      }
    };
    cv.onpointermove = (e) => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY };
      pts.set(e.pointerId, cur);
      const sc = scaleOf();
      if (pts.size === 1) {
        x += (cur.x - prev.x) * sc;
        y += (cur.y - prev.y) * sc;
        draw();
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        x += ((cur.x - prev.x) * 0.5) * sc;
        y += ((cur.y - prev.y) * 0.5) * sc;
        setZoom(pinchZoom * (dist / pinchDist));
      }
    };
    const endPtr = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinchDist = 0;
    };
    cv.onpointerup = endPtr;
    cv.onpointercancel = endPtr;

    draw();
    let done = false;
    const finish = (b: Blob | null) => {
      if (done) return;
      done = true;
      if (url) URL.revokeObjectURL(url);
      anim?.close();
      resolve(b);
      closeDlg();
    };
    new MutationObserver((_, o) => { if (!bg.isConnected) { o.disconnect(); finish(null); } }).observe(document.body, { childList: true });
    $('[data-r="0"]', bg).onclick = () => finish(null);
    $('[data-r="reset"]', bg).onclick = () => { x = 0; y = 0; setZoom(1); };
    $('[data-r="1"]', bg).onclick = async () => {
      if (anim) {
        const btn = $<HTMLButtonElement>('[data-r="1"]', bg);
        btn.disabled = true;
        cv.onpointerdown = cv.onwheel = zoomEl.oninput = null;
        try {
          // не влезло в 8 МБ — пробуем меньше
          for (let k = 1; k > 0.3; k *= 0.75) {
            const w = Math.round(c.gw * k), h = Math.round(c.gh * k);
            const gifBlob = await encodeGif(anim, w, h, (ctx, img) => paint(ctx, w / c.w, img),
              (p) => { if (done) throw new Error('cancel'); btn.textContent = `Обработка ${Math.round(p * 100)}%`; });
            if (gifBlob.size <= MAX_IMAGE) return finish(gifBlob);
          }
          toast('Гифка слишком большая даже после сжатия — возьмите покороче');
        } catch {
          if (!done) toast('Не удалось обработать GIF');
        }
        return finish(null);
      }
      const out = document.createElement('canvas');
      out.width = c.ow;
      out.height = c.oh;
      paint(out.getContext('2d')!, c.ow / c.w);
      out.toBlob((b) => b ? finish(b) : out.toBlob(finish, 'image/png'), 'image/webp', 0.9);
    };
  });
}

// ---------- обновления ----------
// Как в Discord: при запуске проверяем релиз на GitHub; есть новее — сразу скачиваем и ставим.
// Не успели проверить за несколько секунд — пускаем в приложение, а найденное обновление
// покажем зелёной кнопкой в левой панели. Пока приложение открыто, проверяем каждые 3 минуты
// и когда окно снова в фокусе; проверка не прошла (сеть, VPN) — повторяем через минуту.
const U = { version: '', notes: '', apk: '' };
let updTimer = 0;
let updBusy = false;
let updLast = 0;

// Скачанный файл: приложение (download.rs) сообщает, куда его сохранило
let pendingOpen = ''; // «Открыть в плеере» у видео: после скачивания открываем файл системной программой
(window as any).__stDownload = (path: string | null, ok: boolean) => {
  if (!ok || !path) return toast('Не удалось скачать файл');
  if (pendingOpen && path.split(/[\\/]/).pop()!.startsWith(pendingOpen.replace(/\.[^.]+$/, ''))) {
    pendingOpen = '';
    return void tauri.invoke('open_path', { path }).catch(() => tauri.invoke('reveal_file', { path }).catch(() => {}));
  }
  toast(`Сохранено в «Загрузки»: ${path.split(/[\\/]/).pop()} — нажмите, чтобы показать в папке`,
    () => tauri.invoke('reveal_file', { path }).catch(() => {}));
};

// Все внешние ссылки (на вложения и сайты) открываем в системном браузере
if (tauri) document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
  if (!a || !/^https?:/.test(a.href) || new URL(a.href).origin === location.origin) return;
  e.preventDefault();
  tauri.invoke('open_url', { url: a.href }).catch(() => toast('Не удалось открыть ссылку'));
}, true);

if (!ANDROID && tauri) document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-ext]');
  if (!a || !/^https:/.test(a.href)) return;
  e.preventDefault();
  tauri.invoke('open_url', { url: a.href }).catch(() => toast('Не удалось открыть ссылку'));
}, true);

// Телефон: новую версию ищем среди релизов на GitHub (APK), ставит её сам Android из браузера
const versionNum = (v: string) => v.replace(/^v/, '').split('.').map(Number);
const newer = (a: string, b: string) => {
  const [x, y] = [versionNum(a), versionNum(b)];
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
async function checkApk(): Promise<[string, string] | null> {
  const r = await fetch('https://api.github.com/repos/cubestalkertube-creator/startrack/releases/latest', { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(String(r.status));
  const rel = await r.json();
  const apk = rel.assets?.find((a: { name: string }) => a.name.endsWith('.apk'));
  if (!apk || !newer(rel.tag_name, __APP_VERSION__)) return null;
  U.apk = apk.browser_download_url;
  return [rel.tag_name.replace(/^v/, ''), rel.body || ''];
}

async function checkUpdate() {
  if (!tauri || localPreview || import.meta.env.DEV || U.version || updBusy) return !!U.version;
  updBusy = true;
  updLast = Date.now();
  clearTimeout(updTimer);
  let ok = false;
  try {
    const r: [string, string] | null = ANDROID ? await checkApk() : await tauri.invoke('update_check');
    ok = true;
    if (!ANDROID) store.set('availableUpdate', r?.[0] || '');
    if (r) { [U.version, U.notes] = r; renderRail(); }
  } catch {}
  updBusy = false;
  if (!U.version) updTimer = window.setTimeout(checkUpdate, ok ? 3 * 60e3 : 60e3);
  return !!U.version;
}
window.addEventListener('focus', () => { if (Date.now() - updLast > 60e3) checkUpdate(); });

const bootScreen = (body: string) => `<div class="auth-bg"><div class="boot">${ic('logo', 64)}${body}</div></div>`;
const mb = (n: number) => (n / 1048576).toFixed(1);

// Скачивает и ставит обновление; box — куда рисовать экран загрузки. onSkip — что делать, если отказались.
async function installUpdate(box: HTMLElement, onSkip = () => { box.innerHTML = ''; }) {
  if (U.apk) {
    toast(`Скачиваю Startrack ${U.version} — откройте загруженный файл, чтобы установить`);
    return void tauri.invoke('open_url', { url: U.apk }).catch(() => toast('Не удалось открыть ссылку'));
  }
  box.innerHTML = bootScreen(`
    <div class="upd-box">
      <b>Загрузка обновления ${esc(U.version)}</b>
      <div class="upd-bar"><i></i></div>
      <span class="upd-txt">Подключаюсь…</span>
    </div>`);
  const bar = $('.upd-bar i', box);
  const txt = $('.upd-txt', box);
  const timer = setInterval(async () => {
    const [done, total]: [number, number] = await tauri.invoke('update_progress').catch(() => [0, 0]);
    if (!done) return;
    if (total) bar.style.width = `${Math.min(100, (done / total) * 100)}%`;
    txt.textContent = done >= total && total ? 'Устанавливаю…' : `${mb(done)}${total ? ' из ' + mb(total) : ''} МБ`;
  }, 200);
  try {
    // при успехе приложение закрывается, установщик ставит новую версию и запускает её
    await tauri.invoke('update_install');
  } catch (err) {
    clearInterval(timer);
    box.innerHTML = bootScreen(`
      <div class="upd-box">
        <b>Не удалось обновиться</b>
        <span class="err">${esc(String(err))}</span>
        <div class="upd-btns"><button class="btn" id="updRetry">Повторить</button><button class="btn sec" id="updSkip">Пропустить</button></div>
      </div>`);
    $('#updRetry', box).onclick = () => {
      U.version = '';
      checkUpdate().then(found => found ? installUpdate(box, onSkip) : onSkip());
    };
    $('#updSkip', box).onclick = onSkip;
  }
}

// ---------- boot ----------
let bootAttempt = 0;
let bootRetry = 0;
function enter() {
  clearTimeout(bootRetry);
  if (!S.token) {
    outbox.clear();
    return renderAuth();
  }
  const attempt = ++bootAttempt;
  const reset = () => {
    bootAttempt++;
    clearTimeout(bootRetry);
    outbox.clear();
    S.token = '';
    store.set('token', '');
    store.set('tokenServer', '');
    renderAuth();
  };
  $('#root').innerHTML = bootScreen('<div class="status"><span class="spin"></span>Подключаемся к серверу…</div><button class="btn lnk" id="change-account">Другой аккаунт</button>');
  $('#change-account').onclick = reset;
  const retry = (err: any) => {
    if (attempt !== bootAttempt) return;
    if (err.status === 401 || err.status === 403) {
      reset();
      return renderAuth(err.status === 401 ? 'Сеанс завершён. Войдите снова.' : err.message);
    }
    $('#root').innerHTML = bootScreen(`<div class="boot-error" role="status">${esc(err.message)}</div>
      <button class="btn" id="retry-login">Повторить подключение</button>
      <button class="btn lnk" id="change-account">Другой аккаунт</button>`);
    $('#retry-login').onclick = enter;
    $('#change-account').onclick = reset;
    if (navigator.onLine) bootRetry = window.setTimeout(enter, Math.min(30000, 1200 * 2 ** Math.min(attempt, 5)));
  };
  if (!navigator.onLine) return retry(new NetError('Нет подключения к сети. Продолжим, когда оно появится.'));
  api('/api/me', undefined, 8000, 0).then(me => {
    if (attempt === bootAttempt) {
      bootAttempt = 0;
      start(me);
    }
  }, retry);
}
window.addEventListener('online', () => { if (S.token && !S.me && document.getElementById('retry-login')) enter(); });

async function boot() {
  if (!tauri || localPreview || import.meta.env.DEV) return enter();
  if (ANDROID) {
    void checkUpdate();
    return enter();
  }

  const known = store.get('availableUpdate');
  const checking = checkUpdate();
  // A previously announced desktop update may install before this session.
  // Revalidate it through the updater, never trust local storage as a source.
  if (known && newer(known, __APP_VERSION__) && navigator.onLine) {
    $('#root').innerHTML = bootScreen('<div class="status"><span class="spin"></span>Проверка обновления…</div>');
    const found = await Promise.race([checking, new Promise<boolean>(r => setTimeout(() => r(false), 1800))]);
    if (found) return installUpdate($('#root'), enter);
    return enter();
  }

  // Start authentication immediately. A late result only updates the sidebar,
  // so it cannot take over an active session, call or sign-in form.
  enter();
  const starting = document.getElementById('change-account');
  if (starting && await checking && starting.isConnected && !document.getElementById('retry-login')) {
    bootAttempt++;
    return installUpdate($('#root'), enter);
  }
}
void boot();

// только для тестов в dev-сборке
if (import.meta.env.DEV) (window as any).__st = { C, S, reconnect, onIncoming, ringPlaying: () => !!ringAudio && !ringAudio.paused };
