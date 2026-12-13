import './style.css';
import './vice-city.css';
import defaultRingtone from './assets/ringtone.mp3';
import novaWave from './assets/nova_wave.png';
import novaHelper from './assets/nova_helper.png';
import novaCall from './assets/nova_call.png';
import novaSleep from './assets/nova_sleep.png';
import {
  AudioPresets, DisconnectReason, Room, RoomEvent, Track,
  type LocalTrackPublication, type Participant, type RemoteParticipant, type RemoteTrack, type RemoteTrackPublication, type TrackPublication,
} from 'livekit-client';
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
import { initChatTools, resetChatTools, stopComposerTools, replyId, clearReply, replyMarkup, messageTools, receiptMarkup, bindComposerTools, bindMessageTools, observeMessages, loadReads, readEvent } from './chat-tools';
import { applyAudioGain, disconnectAudioGain, setAudioGainSink } from './voice-gain';
import { renderMarkdown, bindMarkdownInteractions } from './markdown';
import { initQuickSwitcher, type QuickSwitcherApi, type QuickSwitcherItem } from './quick-switcher';
import { initChatUx, type ChatUxApi } from './chat-ux';
import { initReactions, type ReactionsApi, type Reaction } from './reactions';
import { initMsgEditPin, type MsgEditPinApi, type ForwardTarget } from './msg-edit-pin';
import { initSearch, type SearchApi } from './search';
import { initServers, type ServersController, type Server, type ServerChannel } from './servers';
import { initThreadsPolls, type ThreadsPollsApi, type Poll } from './threads-polls';
import { initCallExtras, type CallExtrasApi } from './call-extras';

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
type Upload = { key: number; conv: string; name: string; size: number; sent: number; xhr: XMLHttpRequest; cancelled?: boolean };
type Tab = 'online' | 'all' | 'pending' | 'add';
declare const __APP_VERSION__: string; // версия из package.json (vite.config.ts)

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
const mascotOn = () => store.get('mascot') !== '0';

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

const DEFAULT_THEME = 'vice-city';

const THEMES: ThemeDef[] = [
  { id: DEFAULT_THEME, name: 'Вайс-Сити', desc: 'Розово-персиковый закат, пальмы и неоновые огни в духе GTA VI' },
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

// Один раз включаем «Вайс-Сити» и для клиентов, которые уже сохранили другую тему.
if (store.get('viceCityThemeApplied') !== '1') {
  store.set('theme', DEFAULT_THEME);
  store.set('viceCityThemeApplied', '1');
}
applyTheme(curTheme());

// Телефон (APK для Android): узкая раскладка, без демонстрации экрана и автообновления установщиком
const ANDROID = /Android/i.test(navigator.userAgent);
if (ANDROID) document.documentElement.classList.add('android');
// Версия для Linux (Chromium из CEF) не умеет H.264 — ни показать, ни отправить
const H264 = typeof RTCRtpReceiver !== 'undefined' && (RTCRtpReceiver.getCapabilities?.('video')?.codecs.some((c) => /h264/i.test(c.mimeType)) ?? true);
const OS_NAME = /Windows/.test(navigator.userAgent) ? 'Windows' : 'системы';

const S = {
  server: !tauri && /^https?:$/.test(location.protocol) && !import.meta.env.DEV ? location.origin : store.get('server') || 'https://185-218-0-111.sslip.io',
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
  ws: null as WebSocket | null,
  tab: 'online' as Tab, // вкладка на странице «Друзья»
  filter: '', // поиск по списку бесед
  showProfile: store.get('profile') !== '0',
  uploads: [] as Upload[],
  profiles: new Map<number, Profile>(), // загруженные профили (общие друзья и группы)
  gifs: [] as FavGif[], // избранные гифки
};

// ---------- иконки и аватарки ----------
const ICON = {
  code: 'M8.7 6.3 3 12l5.7 5.7 1.4-1.4L5.8 12l4.3-4.3zM15.3 6.3l-1.4 1.4 4.3 4.3-4.3 4.3 1.4 1.4L21 12z',
  minus: 'M5 11h14v2H5z',
  logo: 'M12 4l2.16 5.61 6 .28-4.69 3.75 1.64 5.81L12 16.13l-5.11 3.32 1.64-5.81L3.84 9.89l6-.28z',
  friends: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
  addFriend: 'M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  gamepad: 'M21 6H3c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-10 7H8v3H6v-3H3v-2h3V8h2v3h3v2zm4.5 2c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm4-3c-.83 0-1.5-.67-1.5-1.5S18.67 9 19.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  timer: 'M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61l1.42-1.42c-.43-.51-.9-.99-1.41-1.41l-1.42 1.42C16.07 4.74 14.12 4 12 4c-4.97 0-9 4.03-9 9s4.02 9 9 9 9-4.03 9-9c0-2.12-.74-4.07-1.97-5.61zM12 20c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z',
  phone: 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z',
  hangup: 'M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08c-.18-.17-.29-.42-.29-.7 0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28-.79-.74-1.69-1.36-2.67-1.85-.33-.16-.56-.5-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z',
  mic: 'M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z',
  micOff: 'M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17c0-.06.02-.11.02-.17V5c0-1.66-1.34-3-3-3S9 3.34 9 5v.18l5.98 5.99zM4.27 3L3 4.27l6.01 6.01V11c0 1.66 1.33 3 2.99 3 .22 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.76 0-5.3-2.1-5.3-5.1H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c.91-.13 1.77-.45 2.54-.9L19.73 21 21 19.73 4.27 3z',
  headset: 'M12 1c-4.97 0-9 4.03-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2c0-3.87 3.13-7 7-7s7 3.13 7 7v2h-4v8h3c1.66 0 3-1.34 3-3v-7c0-4.97-4.03-9-9-9z',
  headsetOff: 'M12 4c3.87 0 7 3.13 7 7v2h-2.92L21 17.92V11c0-4.97-4.03-9-9-9-1.95 0-3.76.62-5.23 1.68l1.44 1.44C9.3 4.41 10.6 4 12 4zM2.27 1.72L1 3l3.33 3.32C3.49 7.68 3 9.29 3 11v7c0 1.66 1.34 3 3 3h3v-8H5v-2c0-1.17.29-2.26.79-3.22L15 17v4h3c.3 0 .59-.06.86-.14L21 23l1.27-1.27-20-20.01z',
  gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  screen: 'M20 18c1.1 0 1.99-.9 1.99-2L22 6c0-1.11-.9-2-2-2H4c-1.11 0-2 .89-2 2v10c0 1.1.89 2 2 2H0v2h24v-2h-4zm-7-3.53v-2.19c-2.78 0-4.61.85-6 2.72.56-2.67 2.11-5.33 6-5.87V7l4 3.73-4 3.74z',
  account: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z',
  chat: 'M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  signal: 'M2 22h3v-4H2zm5 0h3v-8H7zm5 0h3V10h-3zm5 0h3V4h-3z',
  volume: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
  bell: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
  play: 'M8 5v14l11-7z',
  pause: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z',
  stop: 'M6 6h12v12H6z',
  download: 'M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z',
  attach: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 11h-4v4h-2v-4H7v-2h4V7h2v4h4v2z',
  file: 'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z',
  music: 'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z',
  crown: 'M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z',
  leave: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
  arrowIn: 'M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z',
  arrowOut: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  chevron: 'M9.29 6.71a1 1 0 0 0 0 1.41L13.17 12l-3.88 3.88a1 1 0 1 0 1.42 1.41l4.59-4.59a1 1 0 0 0 0-1.41L10.7 6.7a1 1 0 0 0-1.41.01z',
  copy: 'M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z',
  star: 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  starOutline: 'M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z',
  upload: 'M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z',
  soundboard: 'M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4h2v-4h1l5 3V6L8 9H4zm11.5 3c0-1.33-.58-2.53-1.5-3.35v6.69c.92-.81 1.5-2.01 1.5-3.34z',
  youtube: 'M10 15l5.19-3L10 9v6m11.56-7.83c.13.47.22 1.1.28 1.9.07.8.1 1.49.1 2.09L22 12c0 2.19-.16 3.8-.44 4.83-.25.9-.83 1.48-1.73 1.73-.47.13-1.33.22-2.65.28-1.3.07-2.49.1-3.59.1L12 19c-4.19 0-6.8-.16-7.83-.44-.9-.25-1.48-.83-1.73-1.73-.13-.47-.22-1.1-.28-1.9-.07-.8-.1-1.49-.1-2.09L2 12c0-2.19.16-3.8.44-4.83.25-.9.83-1.48 1.73-1.73.47-.13 1.33-.22 2.65-.28 1.3-.07 2.49-.1 3.59-.1L12 5c4.19 0 6.8.16 7.83.44.9.25 1.48.83 1.73 1.73z',
  fs: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
  fsExit: 'M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z',
  pip: 'M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98V5c0-1.1-.9-2-2-2zm0 16.01H3V4.98h18v14.03z',
  chevronDown: 'M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z',
  chevronUp: 'M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z',
  more: 'M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  reply: 'M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z',
  eye: 'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z',
  eyeOff: 'M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78l3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z',
  search: 'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  clock: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
  skip: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
  queue: 'M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z',
  image: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z',
  shield: 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
  palette: 'M12 2C6.49 2 2 6.49 2 12c0 4.41 3.59 8 8 8 .55 0 1-.45 1-1 0-.24-.09-.46-.24-.63-.16-.17-.26-.41-.26-.67 0-.55.45-1 1-1h1.5c4.14 0 7.5-3.36 7.5-7.5C20.5 5.51 16.69 2 12 2zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 8 6.5 8 8 8.67 8 9.5 7.33 11 6.5 11zm3-4C8.67 7 8 6.33 8 5.5S8.67 4 9.5 4s1.5.67 1.5 1.5S10.33 7 9.5 7zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 4 14.5 4s1.5.67 1.5 1.5S15.33 7 14.5 7zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 8 17.5 8s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  pin: 'M16 12V4h1V2H7v2h1v8l-2 2v2h5v6l1 1 1-1v-6h5v-2l-2-2z',
  thread: 'M21 6h-2v9H6v2c0 .55.45 1 1 1h11l4 4V7c0-.55-.45-1-1-1zm-4 6V3c0-.55-.45-1-1-1H3c-.55 0-1 .45-1 1v14l4-4h10c.55 0 1-.45 1-1z',
  inbox: 'M19 3H4.99c-1.11 0-1.98.89-1.98 2L3 19c0 1.1.88 2 1.99 2H19c1.1 0 2-.9 2-2V5c0-1.11-.9-2-2-2zm0 12h-4c0 1.66-1.35 3-3 3s-3-1.34-3-3H4.99V5H19v10z',
  poll: 'M5 9.2h3V19H5zM10.6 5h2.8v14h-2.8zm5.6 8H19v6h-2.8z',
  camera: 'M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z',
  cameraOff: 'M21 6.5l-4 4V7c0-.55-.45-1-1-1H9.82L21 17.18V6.5zM3.27 2L2 3.27 4.73 6H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.21 0 .39-.08.54-.18L19.73 21 21 19.73 3.27 2z',
  bellOff: 'M20 18.69L7.84 6.14 5.27 3.49 4 4.76l2.8 2.8v.01c-.52.99-.8 2.16-.8 3.42v5l-2 2v1h13.73l2 2L21 19.72l-1-1.03zM12 22c1.11 0 2-.89 2-2h-4c0 1.11.89 2 2 2zm6-7.32V11c0-3.08-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68c-.15.03-.29.08-.42.12-.1.03-.2.07-.3.11h-.01c-.01 0-.01 0-.02.01-.23.09-.46.2-.68.31 0 0-.01 0-.01.01L18 14.68z',
  ptt: 'M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1 1.93c-3.94-.49-7-3.85-7-7.93h2c0 3.31 2.69 6 6 6s6-2.69 6-6h2c0 4.08-3.06 7.44-7 7.93V19h4v2H8v-2h4v-3.07z',
  tag: 'M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58.55 0 1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41 0-.55-.23-1.06-.59-1.42zM5.5 7C4.67 7 4 6.33 4 5.5S4.67 4 5.5 4 7 4.67 7 5.5 6.33 7 5.5 7z',
  ban: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8 0-1.85.63-3.55 1.69-4.9L16.9 18.31C15.55 19.37 13.85 20 12 20zm6.31-3.1L7.1 5.69C8.45 4.63 10.15 4 12 4c4.42 0 8 3.58 8 8 0 1.85-.63 3.55-1.69 4.9z',
  chevronLeft: 'M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  chevronRight: 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
  mute: 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27l4.73 4.73H4v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73 4.27 3zM12 4L9.91 6.09 12 8.18V4z',
};
const ic = (n: keyof typeof ICON, s = 20) =>
  `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;

const AV_COLORS = ['#5865f2', '#3ba55c', '#faa61a', '#ed4245', '#eb459e', '#00a8fc', '#9b59b6', '#757e8a'];
const avColor = (id: number) => AV_COLORS[(Number.isFinite(id) ? id : 0) % AV_COLORS.length];
// аватарка/баннер на сервере или ещё не сохранённая картинка из редактора профиля (blob:)
const imgUrl = (name: string) => name.startsWith('blob:') ? name : `${S.server}/api/avatars/${name}`;
// как в Discord: везде отображаемое имя, ник — в профиле
const uname = (u: User) => u.display || u.username;
const ST_NAME: Record<Status, string> = { online: 'В сети', idle: 'Неактивен', dnd: 'Не беспокоить', invisible: 'Невидимый', offline: 'Не в сети' };
// Свой статус — выбранный (пока нет связи с сервером — «не в сети»), чужой — какой прислал сервер
function stOf(u: User): Status {
  if (u.id === S.me?.id) return S.ws?.readyState === WebSocket.OPEN ? S.me.status || 'online' : 'offline';
  return u.status || (u.online ? 'online' : 'offline');
}
// status — показать значок статуса в углу
function avatar(u: User, size: number, status = false) {
  const inner = u.avatar ? `<img src="${esc(imgUrl(u.avatar))}" alt="" draggable="false">` : esc(([...u.username][0] || '?').toUpperCase());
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
let bookmarkedIds = new Set<string>();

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

// Сетевая ошибка (сервер недоступен), а не ответ сервера с ошибкой
class NetError extends Error {}

// retries: сколько раз повторить при сетевой ошибке (через VPN соединение иногда «залипает»)
async function api(path: string, body?: unknown, timeoutMs = 15000, retries = 0): Promise<any> {
  let r: Response;
  try {
    r = await fetch(S.server + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.token },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (retries > 0) return api(path, body, timeoutMs, retries - 1);
    const timeout = (err as Error).name === 'TimeoutError';
    throw new NetError(timeout
      ? `Сервер не ответил за ${timeoutMs / 1000} секунд.`
      : `Не удалось связаться с сервером (${(err as Error).message}).`);
  }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && S.me) logout();
  if (!r.ok) throw Object.assign(new Error(data.error || 'Ошибка сервера: HTTP ' + r.status), { status: r.status });
  return data;
}

async function apiDelete(path: string, timeoutMs = 15000): Promise<any> {
  const r = await fetch(S.server + path, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer ' + S.token },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && S.me) logout();
  if (!r.ok) throw Object.assign(new Error(data.error || 'Ошибка сервера: HTTP ' + r.status), { status: r.status });
  return data;
}

const NET_HINT = 'Проверьте интернет. Если включён VPN, прокси или антивирус с веб-защитой — попробуйте отключить его или добавить Startrack в исключения.';

// ---------- auth ----------
let authMode: 'login' | 'register' = 'login';

function renderAuth(error = '') {
  const reg = authMode === 'register';
  $('#root').innerHTML = `
    <div class="auth-bg">
    <form class="auth" novalidate>
      <div class="auth-logo">${ic('logo', 28)}Startrack</div>
      <h1>${reg ? 'Создать учётную запись' : 'С возвращением!'}</h1>
      <p class="hint">${reg ? 'Придумайте ник и пароль — и можно звать друзей.' : 'Мы так рады видеть вас снова!'}</p>
      <label><span>Ник <i>*</i></span><input name="username" autocomplete="username" maxlength="32" spellcheck="false" placeholder="${reg ? '2–32 символа: буквы, цифры, _ . -' : ''}"></label>
      <label><span>Пароль <i>*</i></span><input name="password" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" placeholder="${reg ? 'не меньше 6 символов' : ''}"></label>
      ${reg ? '<label><span>Повторите пароль <i>*</i></span><input name="password2" type="password" autocomplete="new-password"></label>' : ''}
      ${reg ? `
        <label class="tos-check-row">
          <input type="checkbox" name="tos_agreed" id="authTosAgreed">
          <span>Согласен с <a class="tos-link" id="authTosLink">Пользовательским соглашением</a> <i>*</i></span>
        </label>
      ` : ''}
      <button class="submit">${reg ? 'Продолжить' : 'Вход'}</button>
      <div class="status"></div>
      <div class="err">${esc(error)}</div>
      <p class="alt">${reg
        ? '<a data-mode="login">Уже зарегистрированы?</a>'
        : 'Нужна учётная запись? <a data-mode="register">Зарегистрироваться</a>'}</p>
      <details><summary>Подключение <span class="srv"><span class="dot"></span><span class="srvtxt">проверяю…</span></span></summary>
        <label>Адрес сервера<input name="server" value="${esc(S.server)}" spellcheck="false"></label>
        <button type="button" class="btn sec sm" id="chk">Проверить связь</button>
      </details>
    </form>
    </div>`;
  const f = $<HTMLFormElement>('.auth');
  const status = (text: string) => ($('.status', f).innerHTML = text ? `<span class="spin"></span>${esc(text)}` : '');
  const fail = (text: string) => { status(''); $('.err', f).textContent = text; };
  const serverInput = () => String(new FormData(f).get('server')).trim().replace(/\/+$/, '');

  f.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => (b.onclick = () => {
    authMode = b.dataset.mode as typeof authMode;
    renderAuth();
  }));
  $('#chk', f).onclick = () => { S.server = serverInput(); store.set('server', S.server); checkServer(); };
  $('#authTosLink', f)?.addEventListener('click', (e) => {
    e.preventDefault();
    openTosModal({ mandatory: false });
  });
  checkServer();
  $<HTMLInputElement>('input[name=username]', f).focus();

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
    S.server = serverInput();
    store.set('server', S.server);
    const btn = $<HTMLButtonElement>('.submit', f);
    btn.disabled = true;
    status(reg ? 'Создаю аккаунт…' : 'Вхожу…');
    try {
      const r = await api('/api/' + authMode, {
        username,
        password,
        ...(reg ? { tos_agreed: true } : {}),
      });
      status('Готово, загружаю…');
      S.token = r.token;
      store.set('token', r.token);
      start(r.user);
    } catch (err) {
      btn.disabled = false;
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
  try { ok = (await api('/health', undefined, 8000)).ok === true; } catch {}
  if (!document.body.contains(box)) return;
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
  S.token = '';
  S.me = null;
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
  const ws = S.ws;
  S.ws = null;
  ws?.close();
  renderAuth();
}

// ---------- main ----------
function start(me: User) {
  S.me = me;
  $('#root').innerHTML = `
    <div class="app">
      <nav class="rail" id="rail"></nav>
      <aside class="side">
        <div id="side-home">
          <div class="side-top"><input id="find" placeholder="Найти беседу" spellcheck="false"></div>
          <div class="side-list">
            <div class="nav-item" id="navfr" data-act="home">${ic('friends', 24)}<span>Друзья</span><span class="pill" id="reqn" hidden></span></div>
            <div class="nav-item" data-act="apps">${ic('code', 24)}<span>Мои приложения</span></div>
            <div class="dm-head"><span>Личные сообщения</span><button class="ibtn sm" data-act="gnew" title="Создать группу">${ic('plus', 16)}</button></div>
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
  $<HTMLInputElement>('#find').oninput = (e) => { S.filter = (e.target as HTMLInputElement).value.trim().toLowerCase(); renderDmList(); };
  // перетаскивание файлов в открытую беседу
  const chat = $('#chat');
  const hasFiles = (e: DragEvent) => !!conv() && !!e.dataTransfer?.types.includes('Files');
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
    onRead: (key) => { S.unread.delete(key); renderFriends(); },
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
      if (msgEditPin && m.sender === S.me?.id && !m.kind) {
        items.push({
          id: 'edit',
          label: 'Редактировать',
          onClick: () => {
            const row = document.querySelector<HTMLElement>(`[data-mid="${m.id}"]`);
            if (row) msgEditPin?.startEdit(String(m.id), m.text || '', row);
          },
        });
      }
      if (msgEditPin && !m.kind) {
        items.push({
          id: 'pin',
          label: m.pinned ? 'Открепить' : 'Закрепить',
          onClick: () => { void msgEditPin?.togglePin(String(m.id), !m.pinned); },
        });
      }
      if (tp && !m.kind && (S.gid || S.channelId)) {
        items.push({
          id: 'thread',
          label: 'Открыть ветку',
          onClick: () => { void tp?.openThread({ messageId: String(m.id) }); },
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
            void msgEditPin?.toggleBookmark(String(m.id), !isSaved).then((saved) => {
              if (saved) bookmarkedIds.add(String(m.id));
              else bookmarkedIds.delete(String(m.id));
            });
          },
        });
      }
      return items;
    },
  });
  initApps({
    api, esc, ic: (n, s) => ic(n as keyof typeof ICON, s), toast,
    server: () => S.server, token: () => S.token,
    share: (command) => {
      if (verityOpen() || !conv()) return false;
      const ta = document.querySelector<HTMLTextAreaElement>('#send textarea');
      if (!ta) return false;
      insertText(ta, command); return true;
    },
  });
  initFeatureModules();
  initVerity({
    api, toast, esc, ic, emojify, linkify, stamp, back: BACK,
    me: () => ({ name: uname(S.me!), avatar: (size) => avatar(S.me!, size) }),
    setTheme: (id) => applyTheme(id ?? curTheme(), false),
    os: () => ANDROID ? 'Android' : OS_NAME === 'Windows' ? 'Windows' : 'Linux',
    isEnabled: () => verityOn(),
    pc: !ANDROID && tauri ? tauri : null,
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
  connectWs();
  syncServerRingtone();
  loadGifs();
  srv?.loadServers().catch(() => {});
  chatUx?.loadConvSettings().catch(() => {});
  chatUx?.loadNotes().catch(() => {});
  chatUx?.loadBlocked().catch(() => {});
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

function jumpToMessage(msgId: string, targetConvKey?: string) {
  const scrollAndFlash = () => {
    const el = document.querySelector<HTMLElement>(`#msgs [data-mid="${msgId}"]`);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.animate([{ background: 'rgba(88, 101, 242, 0.35)' }, { background: 'transparent' }], { duration: 1400 });
      return true;
    }
    return false;
  };
  if (targetConvKey && targetConvKey !== convKey()) {
    if (targetConvKey.startsWith('u')) {
      const u = friend(Number(targetConvKey.slice(1)));
      if (u) void openChat(u).then(() => setTimeout(scrollAndFlash, 150));
      return;
    }
    if (targetConvKey.startsWith('g')) {
      const g = group(Number(targetConvKey.slice(1)));
      if (g) void openGroup(g.id).then(() => setTimeout(scrollAndFlash, 150));
      return;
    }
    if (targetConvKey.startsWith('c')) {
      const cid = targetConvKey.slice(1);
      for (const s of srv?.getServers() || []) {
        const ch = s.channels.find((c) => c.id === cid);
        if (ch) {
          void srv?.selectServer(s.id, ch.id).then(() => setTimeout(scrollAndFlash, 200));
          return;
        }
      }
    }
  }
  if (!scrollAndFlash()) toast('Сообщение выше в истории или не найдено');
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
    token: () => S.token,
    me: () => S.me,
    toast,
    avatarUrl: imgUrl,
    onOpenHome: () => {
      S.channelId = '';
      renderSidebar();
      goHome();
    },
    onOpenServer: () => {
      S.peer = null;
      S.gid = 0;
      renderSidebar();
      renderRail();
    },
    onSelectChannel: (server, channel) => {
      void openChannel(server, channel);
    },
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
    onChannelMessage: (channelId, raw) => {
      const m = normalizeChannelMsg(raw, channelId);
      const key = 'c' + channelId;
      S.activity.set(key, Math.max(S.activity.get(key) || 0, m.id));
      if (S.msgs.has(key) && !S.msgs.get(key)!.some((x) => x.id === m.id)) {
        S.msgs.get(key)!.push(m);
      }
      if (convKey() === key) {
        renderMessages();
        srv?.markChannelRead(channelId);
      } else if (m.sender !== S.me?.id && S.me?.status !== 'dnd') {
        const setting = chatUx?.getConvSetting(key);
        if (!setting?.muted) sfx('message');
      }
      renderRail();
      if (srv?.isInServer()) renderSidebar();
    },
    onUnauthorized: () => logout(),
    onStateChange: () => {
      renderRail();
      renderSidebar();
      if (srv?.isInServer()) {
        renderTop();
        renderProfile();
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
      const found = findMsgById(msgId);
      if (found) found.msg.reactions = rx;
    },
  });

  msgEditPin = initMsgEditPin({
    api,
    apiDelete,
    server: () => S.server,
    token: () => S.token,
    me: () => S.me!.id,
    getMessages: () => S.msgs.get(convKey()) || [],
    getForwardTargets: (): ForwardTarget[] => {
      const out: ForwardTarget[] = [];
      for (const u of S.friends.friends) {
        out.push({ type: 'dm', id: u.id, name: uname(u), subtitle: '@' + u.username, avatarUrl: u.avatar ? imgUrl(u.avatar) : null });
      }
      for (const g of S.groups) {
        out.push({ type: 'group', id: g.id, name: gname(g), subtitle: `${g.members.length} уч.` });
      }
      for (const s of srv?.getServers() || []) {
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
      const found = findMsgById(msgId);
      if (found) {
        found.msg.text = text;
        found.msg.edited = edited;
        if (found.key === convKey()) renderMessages();
      }
    },
    onPinChange: (msgId, pinned) => {
      const found = findMsgById(msgId);
      if (found) found.msg.pinned = pinned;
    },
    onBookmarkChange: (msgId, saved) => {
      if (saved) bookmarkedIds.add(msgId);
      else bookmarkedIds.delete(msgId);
    },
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
    api,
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
      const found = findMsgById(thread.messageId);
      if (found) {
        found.msg.threadId = thread.id;
        found.msg.threadCount = thread.messageCount ?? thread.count ?? found.msg.threadCount ?? 1;
        if (found.key === convKey()) renderMessages();
      }
    },
    onPollUpdate: (poll) => {
      if (poll.messageId) {
        const found = findMsgById(poll.messageId);
        if (found) {
          found.msg.poll = poll;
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
    getUnreadMentions: () => {
      if (!S.me) return [];
      const meLower = S.me.username.toLowerCase();
      const out: { id: number; convKey: string; convName: string; senderName: string; text: string; created?: number; unread?: boolean }[] = [];
      for (const [key, list] of S.msgs) {
        for (const m of list) {
          if (m.sender === S.me.id || !m.text) continue;
          const lower = m.text.toLowerCase();
          if (lower.includes('@' + meLower) || lower.includes('@everyone') || lower.includes('@here')) {
            const cName = key.startsWith('u') ? '@' + userNameOf(key.slice(1))
              : key.startsWith('g') ? (group(Number(key.slice(1))) ? gname(group(Number(key.slice(1)))!) : 'Группа')
              : '#' + (srv?.getServers().flatMap((s) => s.channels).find((c) => c.id === key.slice(1))?.name || 'канал');
            out.push({
              id: m.id, convKey: key, convName: cName,
              senderName: userNameOf(m.sender), text: m.text, created: m.created,
              unread: (S.unread.get(key) || 0) > 0,
            });
          }
        }
      }
      return out.sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, 50);
    },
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
    onCycleConv: (dir) => cycleConversation(dir),
    onToggleMute: () => { void setMute(!(C.selfMute || C.deaf)); },
    onToggleDeafen: () => setDeaf(!C.deaf),
  });

  callExtras = initCallExtras({
    getRoom: () => C.room,
    isMuted: () => C.selfMute,
    isDeafened: () => C.deaf,
    isServerMuted: () => !!S.me?.voiceMuted,
    toast,
    onCameraChange: () => {
      syncVoiceChannelState();
      renderCall();
    },
  });
}

function cycleConversation(dir: -1 | 1) {
  if (srv?.isInServer()) {
    const s = srv.getActiveServer();
    const chans = (s?.channels || []).filter((c) => c.type === 'text');
    if (!chans.length) return;
    const idx = chans.findIndex((c) => c.id === S.channelId);
    const next = chans[(idx + dir + chans.length) % chans.length];
    if (next) srv.selectChannel(next.id);
    return;
  }
  const list: Array<{ kind: 'g' | 'u'; id: number }> = [
    ...S.groups.map((g) => ({ kind: 'g' as const, id: g.id })),
    ...S.friends.friends.map((u) => ({ kind: 'u' as const, id: u.id })),
  ];
  if (!list.length) return;
  const curIdx = S.gid
    ? list.findIndex((x) => x.kind === 'g' && x.id === S.gid)
    : S.peer
      ? list.findIndex((x) => x.kind === 'u' && x.id === S.peer!.id)
      : -1;
  const next = list[(curIdx + dir + list.length) % list.length];
  if (!next) return;
  if (next.kind === 'g') void openGroup(next.id);
  else { const u = friend(next.id); if (u) void openChat(u); }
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
    case 'home': goHome(); return mpane(true);
    case 'verity':
      if (!verityOn()) return;
      resetApps();
      S.peer = null;
      S.gid = 0;
      clearStaged();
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
    case 'back': return mpane(false);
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
      if (target && (target.channel || b.classList.contains('tb-btn'))) {
        void msgEditPin?.openPinsPopover(b, target);
        return;
      }
      return openPinnedModal();
    }
    case 'jumpmsg': return jumpToMsg(id);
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
      store.set('profile', S.showProfile ? '1' : '0');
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
    case 'sb': return openSoundboard(b);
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
    case 'apps': stopComposerTools(); mpane(true); return openApps();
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
    case 'upcancel': {
      const up = S.uploads.find((u) => u.key === id);
      if (up) { up.cancelled = true; up.xhr.abort(); finishUpload(up); }
      return;
    }
    case 'threads': {
      if (S.channelId) void tp?.openThreadsList({ channel: S.channelId }, b);
      else if (S.gid) void tp?.openThreadsList({ group: String(S.gid) }, b);
      return;
    }
    case 'mute': {
      const ck = convKey();
      if (ck) chatUx?.openMutePopover(b, ck);
      return;
    }
    case 'inbox': return chatUx?.openInboxPopover(b);
    case 'cam': return void callExtras?.toggleCamera();
    case 'cammenu': return void callExtras?.openCameraMenu(b);
    case 'ptt': return callExtras?.openPttPopover(b);
    case 'cstats': return callExtras?.toggleStatsPopover(b, C.room);
    case 'blockuser': {
      if (!id || id === S.me?.id) return;
      void chatUx?.toggleBlockUser(id).then(() => {
        renderProfile();
        if (document.querySelector('.dlg-bg.fullpf')) void openFullProfile(id);
      });
      return;
    }
    case 'vchannel': {
      if (!C.channelId) return;
      for (const s of srv?.getServers() || []) {
        if (s.channels.some((ch) => ch.id === C.channelId)) {
          void srv?.selectServer(s.id);
          return;
        }
      }
      return;
    }
  }
}

// На узком экране (телефон) видна одна половина: список бесед или открытая беседа.
// Открытие беседы — шаг в истории, поэтому системная кнопка «Назад» возвращает к списку.
const narrow = matchMedia('(max-width: 760px)');
const BACK = `<button class="tb-back" data-act="back" title="Назад">${ic('arrowOut', 24)}</button>`;
function mpane(main: boolean) {
  const app = document.querySelector('.app');
  if (narrow.matches) S.showProfile = false; // на телефоне профиль закрыл бы весь чат — только по кнопке
  if (!app || app.classList.contains('m-main') === main) return;
  if (!main && history.state?.mpane) return history.back(); // popstate сам покажет список
  app.classList.toggle('m-main', main);
  if (main && narrow.matches) history.pushState({ mpane: 1 }, '');
}
window.addEventListener('popstate', () => document.querySelector('.app')?.classList.remove('m-main'));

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
    const blockedNow = isGroupMuted(g) || (!g.perms?.send_messages && !isGroupAdmin(g));
    const wasBlocked = !!document.querySelector('.composer-blocked');
    const cantMediaNow = !g.perms?.send_media && !isGroupAdmin(g);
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
  if (!conv()) return renderHome();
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
  const vRow = verityOn() ? verityRow(S.filter) : '';
  $('#flist').innerHTML = vRow + (groups.map((g) => {
    const unread = S.unread.get('g' + g.id) || 0;
    const sub = C.state !== 'idle' && C.gid === g.id ? `<small class="incall">${ic('volume', 12)}В звонке</small>`
      : g.call.length ? `<small class="incall">${ic('volume', 12)}Звонок: ${g.call.length}</small>`
      : `<small>${g.members.length} ${plural(g.members.length, 'участник', 'участника', 'участников')}</small>`;
    return `
      <div class="dm ${S.gid === g.id ? 'sel' : ''} ${unread ? 'unread' : ''}" data-act="gopen" data-id="${g.id}">
        ${gavatar(g, 32)}
        <div class="dm-n"><span>${esc(gname(g))}</span>${sub}</div>
        ${unreadPill(unread)}
      </div>`;
  }).join('') + list.map((u) => {
    const unread = S.unread.get('u' + u.id) || 0;
    const inCall = C.state !== 'idle' && !C.gid && C.peer?.id === u.id;
    // под именем, как в Discord, — свой статус
    const sub = inCall ? `<small class="incall">${ic('volume', 12)}В звонке</small>` : directCalls.get(u.id)?.length ? `<small class="incall">${ic('volume', 12)}Можно присоединиться</small>` : playing(u) ? `<small>${gameLine(u)}</small>`
      : u.custom && u.online ? `<small>${emojify(u.custom)}</small>` : '';
    return `
      <div class="dm ${S.peer?.id === u.id ? 'sel' : ''} ${unread ? 'unread' : ''}" data-act="open" data-id="${u.id}">
        ${avatar(u, 32, true)}
        <div class="dm-n"><span>${esc(uname(u))}</span>${sub}</div>
        ${unreadPill(unread)}
      </div>`;
  }).join('') || `<div class="muted">${S.filter ? 'Никого не нашлось' : 'Пока никого — добавьте друга'}</div>`);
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
    <div class="ri ${!inServer ? 'sel' : ''}"><button class="rb home" data-act="home" title="Личные сообщения">${ic('logo', 28)}</button></div>
    ${ck && (callG || C.peer) ? `<div class="ri">${callG ? btn(ck, `<span class="rb-voice">${ic('volume', 12)}</span>`)
      : `<button class="rb" data-act="open" data-id="${C.peer!.id}" title="${esc(uname(C.peer!))} — звонок">${avatar(C.peer!, 48)}<span class="rb-voice">${ic('volume', 12)}</span></button>`}</div>` : ''}
    ${unread.map(([key, n]) => { const b = btn(key, `<span class="rb-badge">${n > 99 ? '99+' : n}</span>`); return b && `<div class="ri dot">${b}</div>`; }).join('')}
    <div class="rail-sep"></div>
    <div id="rail-servers"></div>
    <div class="rail-sep"></div>
    <div class="ri"><button class="rb add" data-act="tab" data-tab="add" title="Добавить в друзья">${ic('plus', 24)}</button></div>
    ${U.version ? `<div class="ri"><button class="rb add upd" data-act="update" title="Доступно обновление ${esc(U.version)} — нажмите, чтобы установить">${ic('download', 24)}</button></div>` : ''}`;
  const rs = document.getElementById('rail-servers');
  if (rs && srv) srv.renderRailItems(rs);
}

function renderUserbar() {
  const box = document.getElementById('userbar');
  if (!box || !S.me) return;
  const muted = C.selfMute || C.deaf || !!S.me?.voiceMuted;
  const online = S.ws?.readyState === WebSocket.OPEN;
  // как в Discord: при наведении вместо статуса — ник
  box.innerHTML = `
    <div class="ub-me" data-act="me">${avatar(S.me, 32, true)}
      <div class="ub-n"><b>${esc(uname(S.me))}</b><span class="ub-st">${online ? S.me.custom ? emojify(S.me.custom) : ST_NAME[stOf(S.me)] : 'Подключение…'}</span><span class="ub-u">${esc(S.me.username)}</span></div></div>
    <button class="ibtn ${muted ? 'red' : ''}" data-act="mic" title="${muted ? 'Включить микрофон' : 'Выключить микрофон'}">${ic(muted ? 'micOff' : 'mic')}</button>
    <button class="ibtn ${C.deaf ? 'red' : ''}" data-act="deaf" title="${C.deaf ? 'Включить звук' : 'Отключить звук'}">${ic(C.deaf ? 'headsetOff' : 'headset')}</button>
    <button class="ibtn" data-act="settings" title="Настройки пользователя">${ic('gear')}</button>`;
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
  if (verityOn() && verityOpen()) return renderVerity();
  const { friends, incoming, outgoing } = S.friends;
  const prevScroll = document.querySelector<HTMLElement>('.tb-tabs')?.scrollLeft ?? 0;
  const tab = (t: Tab, title: string, n = 0) =>
    `<button class="tb-tab ${S.tab === t ? 'sel' : ''} ${t === 'add' ? 'add' : ''}" data-act="tab" data-tab="${t}">${title}${n ? `<span class="pill">${n}</span>` : ''}</button>`;
  $('#topbar').innerHTML = `
    ${BACK}<div class="tb-title">${ic('friends', 24)}<b>Друзья</b></div><span class="tb-div"></span>
    <nav class="tb-tabs">${tab('online', 'В сети')}${tab('all', 'Все')}${tab('pending', 'Ожидание', incoming.length)}${tab('add', 'Добавить в друзья')}</nav>`;
  hScroll(document.querySelector<HTMLElement>('.tb-tabs'), prevScroll);
  $('#profile').hidden = true;
  const chat = $('#chat');

  if (S.tab === 'add') {
    if (document.getElementById('addf')) return; // не сбрасываем набранный ник при обновлении статусов
    chat.innerHTML = `
      <div class="fpage">
        <div class="addbox">
          <h2>Добавить в друзья</h2>
          <p>Вы можете добавить друзей по их нику в Startrack.</p>
          <form id="addf"><input placeholder="Введите ник друга" maxlength="32" spellcheck="false"><button class="btn">Отправить запрос дружбы</button></form>
          <div id="addmsg"></div>
        </div>
        ${mascotOn()
          ? `<div class="mascot-empty"><img src="${novaHelper}" class="nova-mascot-img" alt="Нова" draggable="false"><p class="set-hint">Добавьте друзей по нику — и можно переписываться и созваниваться.</p></div>`
          : `<div class="home-empty">${ic('addFriend', 96)}<p>Добавьте друзей — и можно переписываться и созваниваться.</p></div>`}
      </div>`;
    const f = $<HTMLFormElement>('#addf');
    const inp = $<HTMLInputElement>('input', f);
    const msg = (text: string, ok: boolean) => { f.className = ok ? 'ok' : 'bad'; $('#addmsg').className = ok ? 'ok' : 'bad'; $('#addmsg').textContent = text; };
    inp.focus();
    inp.oninput = () => { f.className = ''; $('#addmsg').textContent = ''; };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const name = inp.value.trim();
      if (!name) return;
      try {
        S.friends = await api('/api/friends/request', { username: name });
        inp.value = '';
        msg(`Запрос дружбы для ${name} отправлен.`, true);
        renderFriends();
      } catch (err) { msg((err as Error).message, false); }
    };
    return;
  }

  // open — строка друга: со статусом, по щелчку — беседа
  const row = (u: User, sub: string, btns: string, open = false) => `
    <div class="frow" ${open ? `data-act="open" data-id="${u.id}"` : ''}>
      ${avatar(u, 32, open)}
      <div class="fr-n"><b>${esc(uname(u))}<i>${esc(u.username)}</i></b><span>${sub}</span></div>
      <div class="fr-btns">${btns}</div>
    </div>`;
  const friendSub = (u: User) => playing(u) ? gameLine(u) : u.custom && u.online ? emojify(u.custom) : ST_NAME[stOf(u)];
  const rb = (a: string, id: number, icon: keyof typeof ICON, title: string, cls = '') =>
    `<button class="rbtn ${cls}" data-act="${a}" data-id="${id}" title="${title}">${ic(icon)}</button>`;
  let rows: string[];
  let title: string;
  let empty: string;
  if (S.tab === 'pending') {
    rows = [
      ...incoming.map((u) => row(u, 'Входящий запрос дружбы', rb('accept', u.id, 'check', 'Принять', 'green') + rb('remove', u.id, 'close', 'Отклонить', 'red'))),
      ...outgoing.map((u) => row(u, 'Исходящий запрос дружбы', rb('remove', u.id, 'close', 'Отменить', 'red'))),
    ];
    title = 'Ожидание';
    empty = 'Запросов дружбы нет.';
  } else {
    const list = S.tab === 'online' ? friends.filter((u) => u.online) : friends;
    rows = list.map((u) => row(u, friendSub(u),
      rb('open', u.id, 'chat', 'Написать') + rb('call', u.id, 'phone', 'Позвонить'), true));
    title = S.tab === 'online' ? 'В сети' : 'Все друзья';
    empty = S.tab === 'online' ? 'Сейчас никого нет в сети.' : 'Друзей пока нет — добавьте кого-нибудь по нику.';
  }
  let emptyBlock = `<div class="home-empty">${ic('friends', 96)}<p>${empty}</p></div>`;
  if (mascotOn()) {
    if (S.tab === 'online') {
      emptyBlock = `<div class="mascot-empty"><img src="${novaSleep}" class="nova-mascot-img" alt="Нова" draggable="false"><h3>Никого нет в сети</h3><p class="set-hint">Все друзья сейчас отдыхают или не в сети.</p></div>`;
    } else if (S.tab === 'pending') {
      emptyBlock = `<div class="mascot-empty"><img src="${novaHelper}" class="nova-mascot-img" alt="Нова" draggable="false"><h3>Нет входящих запросов</h3><p class="set-hint">Когда кто-то отправит вам заявку в друзья, она появится здесь.</p></div>`;
    } else {
      emptyBlock = `<div class="mascot-empty"><img src="${novaWave}" class="nova-mascot-img" alt="Нова" draggable="false"><h3>Список друзей пуст</h3><p class="set-hint">Найдите друзей по нику и добавьте в контакты!</p></div>`;
    }
  }
  chat.innerHTML = `
    <div class="fpage">
      ${rows.length ? `<h5 class="home-h">${title} — ${rows.length}</h5>${rows.join('')}`
        : emptyBlock}
    </div>`;
}

// ---------- личные сообщения, группы и каналы серверов ----------
function openChat(u: User) {
  stopTyping();
  S.peer = u;
  S.gid = 0;
  S.channelId = '';
  if (srv?.isInServer()) srv.selectHome();
  renderSidebar();
  return openConv();
}

function openGroup(id: number) {
  stopTyping();
  S.peer = null;
  S.gid = id;
  S.channelId = '';
  if (srv?.isInServer()) srv.selectHome();
  renderSidebar();
  return openConv();
}

async function openChannel(_server: Server, channel: ServerChannel) {
  stopTyping();
  S.peer = null;
  S.gid = 0;
  S.channelId = channel.id;
  renderSidebar();
  resetApps();
  closeVerity();
  clearStaged();
  mpane(true);
  srv?.markChannelRead(channel.id);
  renderRail();
  msgStick = true;
  renderChat();
  const key = 'c' + channel.id;
  if (!S.msgs.has(key)) {
    try {
      const raw = await api(`/api/channels/${encodeURIComponent(channel.id)}/messages`);
      const list = (Array.isArray(raw) ? raw : raw?.messages || []).map((m: any) => normalizeChannelMsg(m, channel.id));
      const merged = new Map<number, Msg>([...list, ...(S.msgs.get(key) || [])].map((m: Msg) => [m.id, m]));
      S.msgs.set(key, [...merged.values()].sort((a, b) => a.id - b.id));
      if (convKey() === key) renderMessages();
    } catch (err) {
      toast((err as Error).message);
    }
  }
}

const cacheKey = (key: string) => `msgs:${S.me?.id || 0}:${key}`;
function cacheMsgs(key: string, list: Msg[]) {
  if (!S.me) return;
  idb('readwrite', (s) => s.put(list.slice(-2000), cacheKey(key))).catch(() => {});
}
function loadCachedMsgs(key: string) {
  if (!S.me) return Promise.resolve<Msg[] | undefined>(undefined);
  return idb<Msg[]>('readonly', (s) => s.get(cacheKey(key))).catch(() => undefined);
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

function mergeServerLatest(existing: Msg[], latest: Msg[], pageSize: number): { list: Msg[]; hasMore: boolean } {
  if (latest.length < pageSize) return { list: latest, hasMore: false };
  const minLatestId = latest[0].id;
  const older = existing.filter((m) => m.id < minLatestId);
  return { list: [...older, ...latest], hasMore: true };
}

async function syncConv(c: Conv) {
  if ('channel' in c.to) return;
  try {
    const ep = c.to.group ? `/api/group/messages?group=${c.to.group}&limit=50` : `/api/dm/messages?peer=${c.to.peer}&limit=50`;
    const latest: Msg[] = await api(ep);
    const prev = S.msgs.get(c.key) || [];
    const { list, hasMore } = prev.length ? mergeServerLatest(prev, latest, 50) : { list: latest, hasMore: latest.length >= 50 };
    S.msgs.set(c.key, list);
    S.hasMore.set(c.key, prev.length && latest.length === 50 ? (S.hasMore.get(c.key) ?? hasMore) : hasMore);
    cacheMsgs(c.key, list);
    if (convKey() === c.key) {
      renderMessages({ scroll: prev.length ? 'auto' : 'bottom' });
    }
  } catch {}
  loadPins(c);
}

async function loadOlderMsgs(c: Conv, limit = 60): Promise<number> {
  if (S.loadingMore.has(c.key) || S.hasMore.get(c.key) === false) return 0;
  const cur = S.msgs.get(c.key) || [];
  const oldest = cur[0]?.id;
  if (!oldest) { S.hasMore.set(c.key, false); return 0; }
  S.loadingMore.add(c.key);
  if (convKey() === c.key) document.getElementById('loadmore')?.classList.add('busy');
  try {
    const ep = c.to.channel
      ? `/api/channels/${encodeURIComponent(String(c.to.channel))}/messages?before=${oldest}&limit=${limit}`
      : c.to.group
        ? `/api/group/messages?group=${c.to.group}&before=${oldest}&limit=${limit}`
        : `/api/dm/messages?peer=${c.to.peer}&before=${oldest}&limit=${limit}`;
    const raw: any = await api(ep);
    const batch: Msg[] = c.to.channel
      ? (Array.isArray(raw) ? raw : raw?.messages || []).map((m: any) => normalizeChannelMsg(m, String(c.to.channel)))
      : raw;
    const seen = new Set(cur.map((m) => m.id));
    const fresh = batch.filter((m) => !seen.has(m.id));
    const merged = [...fresh, ...cur];
    S.msgs.set(c.key, merged);
    S.hasMore.set(c.key, batch.length >= limit);
    cacheMsgs(c.key, merged);
    if (convKey() === c.key) renderMessages({ scroll: 'prepend' });
    return batch.length;
  } catch {
    return 0;
  } finally {
    S.loadingMore.delete(c.key);
    document.getElementById('loadmore')?.classList.remove('busy');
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
  while (!el && S.hasMore.get(c.key) !== false && tries < 25) {
    tries++;
    const n = await loadOlderMsgs(c, 200);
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
  clearStaged();
  mpane(true);
  wsSend({ type: 'party_peek', conv: c.key });
  S.unread.delete(c.key);
  renderFriends();
  msgStick=true;
  renderChat();
  loadReads(c);
  // общие друзья и группы для профиля справа
  if (S.peer) { const id = S.peer.id; loadProfile(id).then(() => S.peer?.id === id && renderProfile()); }
  if (!S.msgs.has(c.key)) {
    const cached = await loadCachedMsgs(c.key);
    if (cached?.length && !S.msgs.has(c.key)) {
      S.msgs.set(c.key, cached);
      if (convKey() === c.key) renderMessages({ scroll: 'bottom' });
    }
  }
  syncConv(c);
}

function renderTop() {
  const ck = convKey();
  const muted = ck ? !!chatUx?.getConvSetting(ck).muted : false;
  const commonBtns = (withThreads: boolean) => `
    ${withThreads ? `<button class="tb-btn" data-act="threads" title="Ветки">${ic('thread', 20)}</button>` : ''}
    <button class="tb-btn" data-act="pins" title="Закреплённые сообщения">${ic('pin', 20)}</button>
    <button class="tb-btn ${muted ? 'on' : ''}" data-act="mute" title="${muted ? 'Уведомления отключены' : 'Настройки уведомлений'}">${ic(muted ? 'bellOff' : 'bell', 20)}</button>
    <button class="tb-btn" data-act="inbox" title="Входящие и закладки">${ic('inbox', 20)}</button>
    <span class="tb-search-host" id="tb-search-host"></span>`;
  const mountSearch = () => {
    const host = document.getElementById('tb-search-host');
    const bodyEl = document.querySelector<HTMLElement>('.main > .body');
    if (host && search) search.mount(host, bodyEl);
  };

  if (S.channelId && srv?.isInServer()) {
    $('#topbar').innerHTML = `
      ${BACK}<div class="tb-ch-host" id="tb-ch-host" style="flex:1;min-width:0;display:flex;align-items:center;"></div>
      <div class="tb-actions">
        ${commonBtns(true)}
        <button class="tb-btn ${S.showProfile ? 'on' : ''}" data-act="profile" title="${S.showProfile ? 'Скрыть список участников' : 'Показать список участников'}">${ic('friends', 22)}</button>
      </div>`;
    const chHost = document.getElementById('tb-ch-host');
    if (chHost) srv.renderChannelHeader(chHost);
    mountSearch();
    return;
  }
  const p = S.peer;
  const g = S.gid ? group(S.gid) : undefined;
  if (g) {
    const inCall = C.state !== 'idle' && C.gid === g.id;
    $('#topbar').innerHTML = `
      ${BACK}<div class="tb-title">${gavatar(g, 24)}<b class="tb-edit" data-act="${isGroupAdmin(g) ? 'gsettings' : 'grename'}" data-id="${g.id}" title="${isGroupAdmin(g) ? 'Настройки группы' : 'Название группы'}">${esc(gname(g))}</b></div>
      <div class="tb-actions">
        <button class="tb-btn ${g.call.length && !inCall ? 'live' : ''}" data-act="gcall" data-id="${g.id}" title="${g.call.length ? 'Присоединиться к звонку' : 'Начать голосовой звонок'}">${ic('phone', 22)}</button>
        <button class="tb-btn ${P.conv === 'g' + g.id ? 'on' : ''}" data-act="party" title="Смотреть и слушать вместе: YouTube, Spotify, музыка">${ic('music', 22)}</button>
        ${g.perms?.add_members !== false || isGroupAdmin(g) ? `<button class="tb-btn" data-act="gadd" data-id="${g.id}" title="Добавить друзей в группу">${ic('addFriend', 22)}</button>` : ''}
        ${isGroupAdmin(g) ? `<button class="tb-btn" data-act="gsettings" data-id="${g.id}" title="Настройки группы">${ic('gear', 22)}</button>` : ''}
        ${commonBtns(true)}
        <button class="tb-btn ${S.showProfile ? 'on' : ''}" data-act="profile" title="${S.showProfile ? 'Скрыть список участников' : 'Показать список участников'}">${ic('friends', 22)}</button>
      </div>`;
    mountSearch();
    return;
  }
  if (!p) return;
  $('#topbar').innerHTML = `
    ${BACK}<div class="tb-title tb-user" data-act="user" data-id="${p.id}">${avatar(p, 24, true)}<b>${esc(uname(p))}</b></div>
    <div class="tb-actions">
      <button class="tb-btn ${directCalls.get(p.id)?.length ? 'live' : ''}" data-act="call" data-id="${p.id}" title="${directCalls.get(p.id)?.length ? 'Присоединиться к звонку' : 'Начать голосовой звонок'}">${ic('phone', 22)}</button>
      <button class="tb-btn ${P.conv === 'u' + p.id ? 'on' : ''}" data-act="party" title="Смотреть и слушать вместе: YouTube, Spotify, музыка">${ic('music', 22)}</button>
      <button class="tb-btn" data-act="gnew" data-id="${p.id}" title="Создать группу с ${esc(uname(p))}">${ic('addFriend', 22)}</button>
      ${commonBtns(false)}
      <button class="tb-btn ${S.showProfile ? 'on' : ''}" data-act="profile" title="${S.showProfile ? 'Скрыть профиль' : 'Показать профиль'}">${ic('account', 22)}</button>
    </div>`;
  mountSearch();
}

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
let stagedFiles: StagedFile[] = [];
let stagedSeq = 0;

function clearStaged() {
  for (const s of stagedFiles) {
    try { URL.revokeObjectURL(s.url); } catch {}
  }
  stagedFiles = [];
  renderAttShelf();
}

function stageFiles(files: FileList | File[]) {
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

function renderAttShelf() {
  const shelf = document.getElementById('attShelf');
  if (!shelf) return;
  if (!stagedFiles.length) {
    shelf.hidden = true;
    shelf.innerHTML = '';
    return;
  }
  shelf.hidden = false;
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
        <button type="button" class="att-card-del" data-del-staged="${s.id}" title="Удалить">${ic('close', 14)}</button>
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

const composerHint = (c: Conv) => `Написать ${c.to.channel ? c.name : c.to.group ? `в «${c.name}»` : c.name} · /app — приложение`;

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

function renderChat() {
  stopTyping();
  stopComposerTools();
  detachJump?.(); detachJump = null;
  detachAc?.(); detachAc = null;
  detachRx?.(); detachRx = null;
  syncCallBox();
  const c = conv();
  if (!c) return renderHome();
  renderTop();
  const g = S.gid ? group(S.gid) : undefined;
  const muted = g && isGroupMuted(g);
  const cantSend = g && (!g.perms?.send_messages && !isGroupAdmin(g));
  const cantMedia = g && (!g.perms?.send_media && !isGroupAdmin(g));

  if (muted || cantSend) {
    $('#chat').innerHTML = `
      <div id="pinbar" class="pin-bar" hidden></div>
      <div id="msgs"></div>
      <div class="composer-wrap">
        <div class="composer composer-blocked">
          <span class="cb-ic">${ic(muted ? 'mute' : 'shield', 22)}</span>
          <div class="cb-txt">
            <b>${muted ? 'Вы временно замучены в этой группе' : 'Отправка сообщений отключена'}</b>
            <span>${muted ? `Осталось: ${groupMuteRemaining(g)}. Отправка сообщений и файлов заблокирована.` : 'Администратор группы отключил отправку сообщений для обычных участников.'}</span>
          </div>
        </div>
      </div>`;
    const box = $('#msgs');
    box.onscroll = () => {
      msgStick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      if (box.scrollTop < 100 && S.hasMore.get(c.key) !== false) loadOlderMsgs(c);
    };
    box.addEventListener('load', () => { if (msgStick) box.scrollTop = box.scrollHeight; }, true);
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
        ${cantMedia ? '' : `<button type="button" class="att-btn" id="attach" title="Отправить файл">${ic('attach', 24)}</button>`}
        <input type="file" id="attfile" multiple hidden>
        <textarea rows="1" maxlength="4000" placeholder="${esc(composerHint(c))}"></textarea>
        <button type="button" class="ibtn" id="poll-btn" title="Создать опрос" aria-label="Создать опрос">${ic('poll', 20)}</button>
        <button type="button" class="ibtn" id="voice-btn" title="Записать голосовое" aria-label="Записать голосовое">${ic('mic',22)}</button>
        <button type="button" class="gif-btn" id="sticker-btn" title="Мои стикеры" aria-label="Мои стикеры">▧</button>
        <button type="button" class="gif-btn" id="gifbtn" title="Гифки"><span>GIF</span></button>
        <button type="button" class="emo-btn" id="emobtn" title="Выбрать эмодзи"><span class="emo">${EMO_BTN[0]}</span></button>
      </div></form>`;
  const ta = $<HTMLTextAreaElement>('#send textarea');
  const pick = $<HTMLInputElement>('#attfile');
  const attachBtn = document.getElementById('attach');
  if (attachBtn) attachBtn.onclick = () => pick.click();
  const pollBtn = document.getElementById('poll-btn');
  if (pollBtn) {
    pollBtn.onclick = () => {
      const target = S.channelId ? { channel: S.channelId } : S.gid ? { group: String(S.gid) } : S.peer ? { peer: String(S.peer.id) } : {};
      tp?.openPollComposer(target);
    };
  }
  bindEmoji(ta, $('#emobtn'), $('#send .ac'));
  $('#gifbtn').onclick = () => openGifPicker($('#gifbtn'), c);
  pick.onchange = () => { if (pick.files?.length) stageFiles(pick.files); pick.value = ''; ta.focus(); };
  // вставка из буфера обмена: скриншоты и скопированные в проводнике файлы
  ta.onpaste = (e) => {
    const files = e.clipboardData?.files;
    if (files?.length) { e.preventDefault(); stageFiles(files); }
  };
  const box = $('#msgs');
  bindMessageTools(box);
  bindComposerTools(c);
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
  if (chatUx) {
    detachJump = chatUx.attachJumpToPresent(box);
    detachAc = chatUx.attachComposerAutocomplete(ta);
  }
  box.onscroll = () => {
    msgStick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    if (box.scrollTop < 100 && S.hasMore.get(c.key) !== false) loadOlderMsgs(c);
  };
  // картинка без известного размера догрузилась — не даём ленте уехать вверх
  box.addEventListener('load', () => { if (msgStick) box.scrollTop = box.scrollHeight; }, true);
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 300) + 'px'; };
  const savedDraft = S.drafts.get(c.key);
  if (savedDraft) { ta.value = savedDraft; grow(); }
  const send = async () => {
    const text = replaceCodes(ta.value.trim());
    if (!text && !stagedFiles.length) return;
    stopTyping();
    if (/^\/app(?:\s|$)/.test(text)) {
      const slug = appCommand(text);
      if (!slug) { await openApps(); return; }
      try {
        const a = await api('/api/apps/info?id=' + encodeURIComponent(slug));
        if (!a.published) return toast('Сначала опубликуй приложение в «Мои приложения»');
      } catch (err) { toast((err as Error).message); return; }
    }
    const filesToSend = [...stagedFiles];
    const reply=replyId(c.key);
    stagedFiles = [];
    renderAttShelf();
    S.drafts.delete(c.key);
    if (!filesToSend.length) {
      if (text) {
        ta.value = '';
        grow();
        noteUsed(text);
        try {
          if (c.to.channel) {
            await api(`/api/channels/${encodeURIComponent(String(c.to.channel))}/messages`, { text, reply });
          } else {
            await api(c.to.group ? '/api/group/messages' : '/api/dm/messages', { ...c.to, text, reply });
          }
          if (replyId(c.key) === reply) clearReply(c.key);
        } catch (err) {
          ta.value = text;
          grow();
          toast((err as Error).message);
        }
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
      try {
        await api(c.to.group ? '/api/group/messages' : '/api/dm/messages', { ...c.to, text: pendingText, reply });
        if (replyId(c.key) === reply) clearReply(c.key);
      } catch (err) { toast((err as Error).message); }
      pendingText = '';
    }

    for (const b of batches) {
      for (const s of b.items) {
        const cap = pendingText;
        pendingText = '';
        await uploadFile(c, s.file, { reply, album: b.album || undefined, text: cap || undefined });
        try { URL.revokeObjectURL(s.url); } catch {}
      }
    }
  };
  ta.addEventListener('input', () => { S.drafts.set(c.key, ta.value); grow(); sendTyping(c, ta.value); });
  ta.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return; // Enter выбрал подсказку эмодзи/упоминания
    if (e.key === 'ArrowUp' && !ta.value.trim() && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      if (msgEditPin?.editLastOwnMessage()) { e.preventDefault(); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  });
  renderAttShelf();
  renderPinBar();
  ta.focus();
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
  btn.onmouseenter = () => { btn.querySelector('.emo')!.textContent = EMO_BTN[Math.floor(Math.random() * EMO_BTN.length)]; };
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
function stamp(t: number) {
  const hm = new Date(t).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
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
        : `<div class="gp-empty">${ic('starOutline', 48)}<p>Здесь будут ваши гифки. Нажмите ☆ на любой гифке в чате или загрузите свою с компьютера.</p></div>`}</div>`;
  });
  draw();
  document.body.append(el);
  const r = btn.getBoundingClientRect();
  el.style.right = Math.max(8, innerWidth - r.right - 8) + 'px';
  el.style.bottom = innerHeight - r.top + 14 + 'px';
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
    try { await api('/api/gifs/send', { ...c.to, hash: g.dataset.h }); } catch (err) { toast((err as Error).message); }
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

function renderUpload(u: Upload) {
  const pct = u.size ? Math.min(100, (u.sent / u.size) * 100) : 0;
  return `
    <div class="msg cont up" data-up="${u.key}">
      <div class="att">
        <span class="att-ic">${ic('file', 30)}</span>
        <div class="att-n"><b title="${esc(u.name)}">${esc(u.name)}</b>
          <div class="up-bar"><i style="width:${pct}%"></i></div>
          <span class="up-txt">${fsize(u.sent)} из ${fsize(u.size)}</span></div>
        <button class="att-dl" data-act="upcancel" data-id="${u.key}" title="Отменить">${ic('close', 22)}</button>
      </div>
    </div>`;
}

let msgStick = true; // лента прокручена до конца — новые сообщения держим в поле зрения
// Системное сообщение группы: «X добавил(а) Y в группу» и т.п.
function renderSys(m: Msg, who: string) {
  const b = (s: string) => `<b>${esc(s)}</b>`;
  let icon: keyof typeof ICON = 'arrowIn';
  let cls = 'in';
  let text = '';
  switch (m.kind) {
    case 'create':
      icon = 'arrowIn'; cls = 'in'; text = `${b(who)} создал(а) группу.`; break;
    case 'add':
      icon = 'arrowIn'; cls = 'in'; text = `${b(who)} добавил(а) ${b(m.text)} в группу.`; break;
    case 'leave':
      icon = 'arrowOut'; cls = 'out'; text = `${b(m.text)} покинул(а) группу.`; break;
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
      const durStr = durSec >= 86400 ? `${Math.round(durSec / 86400)} дн.` : durSec >= 3600 ? `${Math.round(durSec / 3600)} ч.` : `${Math.round(durSec / 60)} мин.`;
      icon = 'mute'; cls = 'out';
      text = `${b(who)} замутил(а) ${b(target || m.text)} на ${durStr}.`;
      break;
    }
    case 'unmute': {
      const [target] = (m.text || '').split(':');
      icon = 'volume'; cls = 'in';
      text = `${b(who)} снял(а) мут с ${b(target || m.text)}.`;
      break;
    }
    case 'transfer':
      icon = 'crown'; cls = 'in'; text = `${b(who)} передал(а) права создателя группы ${b(m.text)}.`; break;
    case 'rename':
      icon = 'edit'; cls = ''; text = m.text ? `${b(who)} изменил(а) название группы: ${b(m.text)}` : `${b(who)} убрал(а) название группы.`; break;
    case 'call':
      icon = 'phone'; cls = 'in'; text = `${b(who)} начал(а) звонок.`; break;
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
  const canPin = canPinMsg(g);
  const tiles = items.map((x) => {
    const f = x.file!;
    const canDel = x.sender === meId || (g && isGroupAdmin(g));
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

const messageMarkup = new WeakMap<HTMLElement, string>();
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
  const msgsList = S.msgs.get(c.key) || [];
  const hasMore = S.hasMore.get(c.key) === true;
  let html = '';
  if (hasMore && msgsList.length > 0) {
    html += `<div id="loadmore" class="load-more ${S.loadingMore.has(c.key) ? 'busy' : ''}"><button type="button" class="btn sm sec" data-act="loadmore"><span class="spin"></span>Загрузить предыдущие сообщения</button></div>`;
  } else if (ch) {
    html = `<div class="intro"><div class="av grp" style="--s:80px;--c:var(--accent);font-size:40px;font-weight:700">#</div><h1>Добро пожаловать в #${esc(ch.name)}!</h1>
      <p>${ch.topic ? esc(ch.topic) : `Это начало канала <b>#${esc(ch.name)}</b>.`}</p></div>`;
  } else if (msgsList.length === 0 && mascotOn()) {
    html = `<div class="intro intro-empty-nova">
      <img src="${novaWave}" class="nova-chat-img" alt="Нова" draggable="false">
      <h1>${p ? esc(uname(p)) : esc(c.name)}</h1>
      <div class="intro-u">${p ? esc(p.username) : 'Групповой чат'}</div>
      <p>Здесь пока тихо... Напишите первое сообщение или отправьте приветствие!</p>
    </div>`;
  } else {
    html = p
      ? `<div class="intro">${avatar(p, 80)}<h1>${esc(uname(p))}</h1><div class="intro-u">${esc(p.username)}</div>
          <p>Это начало истории ваших личных сообщений с <b>${esc(uname(p))}</b>.</p></div>`
      : `<div class="intro">${gavatar(g!, 80)}<h1>${esc(c.name)}</h1>
          ${g?.description ? `<p class="intro-desc">${esc(g.description)}</p>` : ''}
          <p>Добро пожаловать в начало группы <b>${esc(c.name)}</b>.</p></div>`;
  }
  // автор: в группе — участник (или ник из сообщения, если он уже вышел)
  const author = (m: Msg): User => m.sender === me.id ? me : p ?? userById(m.sender) ?? { id: m.sender, username: m.sname || '???' };
  let prev: Msg | null = null;
  let last = 0; // время предыдущего сообщения — для разделителя дней
  for (const item of groupMessagesForRender(msgsList)) {
    const m = item.kind === 'album' ? item.items[0] : item.m;
    if (!last || !sameDay(last, m.created))
      html += `<div class="day"><span>${new Date(m.created).toLocaleDateString('ru', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>`;
    last = m.created;
    if (item.kind === 'sys') {
      html += renderSys(m, uname(author(m)));
      prev = null;
      continue;
    }
    const isAlbum = item.kind === 'album';
    const lastItem = isAlbum ? item.items[item.items.length - 1] : m;
    const anyPinned = isAlbum ? item.items.some((x) => !!(x.pinned_at || x.pinned)) : !!(m.pinned_at || m.pinned);
    const actions = isAlbum ? '' : messageTools(m, { canDel: m.sender === me.id || !!(g && isGroupAdmin(g)), canPin: !ch && canPinMsg(g) });
    const bodyHtml = isAlbum
      ? replyMarkup(m) + renderAlbumGrid(item.items, g, me.id, receiptMarkup(lastItem))
      : (() => {
          const link = m.text ? imageLink(m.text) : '';
          const receipt = receiptMarkup(m);
          const card = !link && m.text ? appCard(m.text) : '';
          const lcards = !link && m.text && !card ? linkCards(m.text) : '';
          const trailing = link
            ? `<div class="att-media link"><img src="${esc(link)}" alt="${esc(m.text)}" title="${esc(m.text)}" referrerpolicy="no-referrer" draggable="false"></div>`
            : (card || lcards) + (m.file ? renderAtt(m.file) : '');
          const editedBadge = msgEditPin ? msgEditPin.renderEditedBadge(m.edited) : '';
          const para = !link && m.text && !card
            ? `<p${isJumbo(m.text) ? ' class="jumbo"' : ''}>${renderMarkdown(m.text, markdownOpts())}${editedBadge}${!trailing ? receipt : ''}</p>`
            : '';
          const tail = trailing
            ? (receipt ? `<div class="msg-media-row"><div class="msg-media-content">${trailing}</div>${receipt}</div>` : trailing)
            : (!para && receipt ? receipt : '');
          const pollHtml = m.poll && tp ? tp.renderPollCard(m.poll, String(me.id)) : '';
          const rxHtml = m.reactions?.length && reactions ? reactions.renderReactions(String(m.id), m.reactions, String(me.id)) : '';
          const threadHtml = m.threadCount && tp ? tp.renderThreadBadge(String(m.id), m.threadCount, m.threadId) : '';
          return replyMarkup(m) + para + tail + pollHtml + rxHtml + threadHtml;
        })();
    const pinBadge = anyPinned ? `<span class="pin-badge" title="Закреплено">${ic('pin', 12)}</span>` : '';
    const extraAttrs = isAlbum ? `data-album-ids="${item.items.map((x) => x.id).join(' ')}"` : '';
    // подряд идущие сообщения одного автора в пределах 7 минут — одной группой, как в Discord
    if (prev && prev.sender === m.sender && m.created - prev.created < 7 * 60e3 && sameDay(prev.created, m.created)) {
      html += `<div class="msg cont ${anyPinned ? 'pinned' : ''}" data-mid="${m.id}" ${extraAttrs}>${actions}<time>${new Date(m.created).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}</time>${pinBadge}${bodyHtml}</div>`;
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
      html += `<div class="msg head ${anyPinned ? 'pinned' : ''}" data-mid="${m.id}" ${extraAttrs}>${actions}<span class="mav" ${who}>${avatar(u, 40)}</span><div class="mh"><b ${who}>${esc(uname(u))}</b>${badgeHtml}<time>${stamp(m.created)}</time>${pinBadge}</div>${bodyHtml}</div>`;
    }
    prev = item.kind === 'album' ? item.items[item.items.length - 1] : m;
  }
  html += S.uploads.filter((u) => u.conv === c.key).map(renderUpload).join('');
  // уже показанные картинки и плееры переносим в новую разметку как есть:
  // не перекачиваются, а видео/музыка не останавливаются, когда приходит новое сообщение
  const keep = new Map([...box.querySelectorAll<HTMLElement>('img[data-fid], video[data-fid], .audio-player[data-fid]')].map((el) => [el.dataset.fid!, el]));
  // Keep unchanged message nodes attached: detaching an iframe restarts its game.
  const template = document.createElement('template');
  template.innerHTML = html;
  const existing = new Map([...box.querySelectorAll<HTMLElement>(':scope > [data-mid]')].map((el) => [el.dataset.mid!, el]));
  const next = [...template.content.children].map((node) => {
    const el = node as HTMLElement, markup = el.outerHTML;
    const old = existing.get(el.dataset.mid!);
    if (old && messageMarkup.get(old) === markup) return old;
    messageMarkup.set(el, markup);
    return el;
  });
  const retained = new Set(next);
  for (const el of [...box.children]) if (!retained.has(el as HTMLElement)) el.remove();
  let cursor = box.firstChild;
  for (const el of next) {
    if (el === cursor) cursor = cursor.nextSibling;
    else box.insertBefore(el, cursor);
  }
  box.querySelectorAll<HTMLElement>('img[data-fid], video[data-fid], .audio-player[data-fid]').forEach((el) => {
    const old = keep.get(el.dataset.fid!);
    if (old && old !== el) el.replaceWith(old);
  });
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
let upSeq = 0;

function sendFiles(c: Conv, files: FileList | File[]) {
  stageFiles(files);
}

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

function finishUpload(up: Upload, err?: string) {
  const i = S.uploads.indexOf(up);
  if (i < 0) return;
  S.uploads.splice(i, 1);
  document.querySelector(`[data-up="${up.key}"]`)?.remove();
  if (err) toast(err);
}

// Файл уходит на сервер одним запросом; сообщение с ним придёт обоим через WebSocket
function uploadFile(c: Conv, file: File, opts: { reply?: number; media?: string; duration?: number; album?: string; text?: string } = {}): Promise<void> {
  const reply = opts.reply ?? replyId(c.key);
  if (!file.size) { toast(`«${file.name}» — пустой файл (папки отправить нельзя)`); return Promise.resolve(); }
  if (file.size > MAX_FILE) { toast(`«${file.name}» больше ${MAX_FILE / 1048576} МБ`); return Promise.resolve(); }
  const up: Upload = { key: ++upSeq, conv: c.key, name: file.name, size: file.size, sent: 0, xhr: new XMLHttpRequest() };
  S.uploads.push(up);
  if (convKey() === c.key) renderMessages({ scroll: 'auto' });
  return mediaSize(file).then((dims) => {
    if (up.cancelled) return;
    const qs = new URLSearchParams({ ...Object.fromEntries(Object.entries(c.to).map(([k, v]) => [k, String(v)])), name: file.name });
    if (reply) qs.set('reply', String(reply));
    if (opts.media) qs.set('media', opts.media);
    if (opts.duration) qs.set('duration', String(opts.duration));
    if (dims) { qs.set('w', String(dims[0])); qs.set('h', String(dims[1])); }
    if (opts.album) qs.set('album', opts.album);
    if (opts.text) qs.set('text', opts.text);
    const xhr = up.xhr;
    const fail = (why: string) => `Не удалось отправить «${file.name}»: ${why}`;
    return new Promise<void>((resolve) => {
      xhr.open('POST', `${S.server}/api/dm/file?${qs}`);
      xhr.setRequestHeader('Authorization', 'Bearer ' + S.token);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.upload.onprogress = (e) => {
        up.sent = e.loaded;
        const row = document.querySelector(`[data-up="${up.key}"]`);
        if (!row) return;
        $('.up-bar i', row).style.width = `${Math.min(100, (e.loaded / up.size) * 100)}%`;
        $('.up-txt', row).textContent = e.loaded >= up.size ? 'Обработка…' : `${fsize(e.loaded)} из ${fsize(up.size)}`;
      };
      xhr.onload = () => {
        if (xhr.status === 200) {
          if (replyId(c.key) === reply) clearReply(c.key);
          finishUpload(up);
          return resolve();
        }
        let why = 'HTTP ' + xhr.status;
        try { why = JSON.parse(xhr.responseText).error || why; } catch {}
        finishUpload(up, fail(why));
        resolve();
      };
      xhr.onerror = () => { finishUpload(up, fail('нет связи с сервером')); resolve(); };
      xhr.onabort = () => { finishUpload(up); resolve(); };
      xhr.send(file);
    });
  });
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
  const blocked = !!chatUx?.isUserBlocked(p.id);
  box.innerHTML = `
    <div class="pf">
      ${cardHtml(p, 'side', infoHtml(p) + '<div class="pc-sec" id="pf-note-host"></div>' + (groups.length || friends.length
        ? `<div class="pc-sec pf-muts">${mutual('Общие группы', groups)}${mutual('Общие друзья', friends)}</div>` : ''))}
      <button class="pf-btn" data-act="fullprofile" data-id="${p.id}">Открыть полный профиль</button>
      <button class="pf-btn ${blocked ? '' : 'red'}" data-act="blockuser" data-id="${p.id}">${ic('ban', 16)}${blocked ? 'Разблокировать' : 'Заблокировать'}</button>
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
  if (!tauri || ANDROID || S.ws?.readyState !== WebSocket.OPEN) return;
  const off = store.get('games') === '0';
  let procs: { p: string; t: number; steam: [string, string] | null }[] | null = null;
  if (!off) {
    try { procs = await tauri.invoke('running_procs'); } catch { return; }
    procs!.sort((a, b) => a.p.localeCompare(b.p) || a.t - b.t);
  }
  const sig = procs ? JSON.stringify(procs) : 'off';
  if (sig === procsSent) return;
  if (S.ws?.readyState !== WebSocket.OPEN) return;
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
function mergeUser(u: User) {
  const copies = [...S.friends.friends, ...S.friends.incoming, ...S.friends.outgoing, ...S.groups.flatMap((g) => g.members),
    S.peer, C.peer, C.incoming, S.profiles.get(u.id)].filter((x): x is User => x?.id === u.id);
  for (const x of new Set(copies)) Object.assign(x, u);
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
        toast(duration > 0 ? 'Участник замучен' : 'Мут снят');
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
function connectWs() {
  const ws = new WebSocket(S.server.replace(/^http/, 'ws') + '/ws?token=' + encodeURIComponent(S.token));
  S.ws = ws;
  ws.onopen = () => {
    renderUserbar();
    loadFriends().catch(() => {});
    loadGroups().catch(() => {});
    loadConversations();
    const current=conv();
    if(current){
      loadReads(current);
      const url = current.to.channel
        ? `/api/channels/${encodeURIComponent(String(current.to.channel))}/messages`
        : current.to.group
          ? '/api/group/messages?group=' + current.to.group
          : '/api/dm/messages?peer=' + current.to.peer;
      api(url).then((raw: any) => {
        const messages: Msg[] = current.to.channel
          ? (Array.isArray(raw) ? raw : raw?.messages || []).map((m: any) => normalizeChannelMsg(m, String(current.to.channel)))
          : raw;
        S.msgs.set(current.key, messages);
        if (convKey() === current.key) renderMessages();
      }).catch(() => {});
    }
    // сервер узнаёт, кто в групповом звонке / голосовом канале, по соединению — после обрыва напоминаем
    if (C.channelId && C.state !== 'idle') syncVoiceChannelState(true);
    if (C.gid && C.state !== 'idle') wsSend({ type: 'gcall_join', group: C.gid, ring: false });
    if (C.peer && C.room && C.state !== 'idle') wsSend({ type: 'dcall_join', peer: C.peer.id });
    if (afk) wsSend({ type: 'afk', afk: true });
    if (P.conv) wsSend({ type: 'party_join', conv: P.conv });
    const ck = convKey();
    if (ck) wsSend({ type: 'party_peek', conv: ck });
    const c = conv();
    if (c) syncConv(c);
    procsSent = '';
    scanGames();
  };
  ws.onmessage = (e) => onEvent(JSON.parse(e.data));
  ws.onclose = () => {
    if (S.ws !== ws) return;
    stopTyping();
    typingUsers.clear();
    renderTyping();
    renderUserbar();
    setTimeout(() => S.ws === ws && connectWs(), 2000);
  };
}
const wsSend = (m: object) => S.ws?.readyState === WebSocket.OPEN && S.ws.send(JSON.stringify(m));
async function loadConversations(){
  try{const rows:{key:string;last:number;unread:number}[]=await api('/api/conversations');for(const r of rows){S.activity.set(r.key,Math.max(S.activity.get(r.key)||0,r.last));if(r.unread)S.unread.set(r.key,r.unread);else S.unread.delete(r.key);}renderFriends();}catch{}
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
function notifyMsg(m: Msg) {
  if (store.get('notify') === '0') return;
  const u = userById(m.sender);
  const who = u ? uname(u) : m.sname || 'Сообщение';
  const g = m.grp ? group(m.grp) : undefined;
  const text = m.text.trim() || (m.file ? '📎 ' + m.file.name : '');
  const open=()=>{if(g)openGroup(g.id);else {const peer=friend(m.sender);if(peer)openChat(peer);}};
  const title=g?`${who} — ${gname(g)}`:who, body=text.length>200?text.slice(0,200)+'…':text;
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
    case 'message': {
      const m: Msg = ev.msg;
      const key = msgKey(m);
      S.activity.set(key, Math.max(S.activity.get(key) || 0, m.id));
      typingUsers.get(key)?.delete(m.sender);
      renderTyping();
      if (S.msgs.has(key)) {
        const list = S.msgs.get(key)!;
        if (!list.some((x) => x.id === m.id)) list.push(m);
        cacheMsgs(key, list);
      }
      if (convKey() === key) renderMessages({ scroll: 'auto' });
      if (m.sender !== S.me!.id && !m.kind && (convKey() !== key || !document.hasFocus() || document.hidden)) S.unread.set(key, (S.unread.get(key) || 0) + 1);
      // как в Discord: молчим про открытую беседу, пока окно в фокусе, и в «Не беспокоить»
      if (m.sender !== S.me!.id && !m.kind && S.me!.status !== 'dnd' && !(convKey() === key && document.hasFocus() && !document.hidden)) sfx('message');
      if (m.sender !== S.me!.id && !m.kind && S.me!.status !== 'dnd' && (convKey()!==key || !document.hasFocus() || document.hidden)) notifyMsg(m);
      renderFriends();
      break;
    }
    case 'message_deleted': {
      const key = ev.grp ? 'g' + ev.grp : 'u' + (ev.sender === S.me!.id ? ev.peer : ev.sender);
      const list = S.msgs.get(key);
      if (list) {
        const i = list.findIndex((m) => m.id === ev.id);
        if (i >= 0) { list.splice(i, 1); cacheMsgs(key, list); }
      }
      const pins = S.pins.get(key);
      if (pins) {
        const pi = pins.findIndex((m) => m.id === ev.id);
        if (pi >= 0) { pins.splice(pi, 1); if (convKey() === key) renderPinBar(); }
      }
      if (convKey() === key) renderMessages({ scroll: 'preserve' });
      break;
    }
    case 'message_pin': {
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
    case 'friends': loadFriends(); loadConversations(); break;
    case 'groups': loadGroups().catch(() => {}); loadConversations(); break;
    case 'presence': {
      mergeUser({ id: ev.userId, online: ev.online, status: ev.status } as User);
      renderFriends();
      break;
    }
    // кто-то запустил или закрыл игру (в том числе мы сами)
    case 'game': {
      if (ev.userId === S.me!.id) S.me!.game = ev.game;
      mergeUser({ id: ev.userId, game: ev.game } as User);
      renderFriends();
      if (C.state !== 'idle') renderPeople();
      if (ev.userId === S.me!.id) renderUserbar();
      break;
    }
    // кто-то из друзей или участников групп поменял профиль
    case 'user':
      mergeUser(ev.user);
      renderFriends();
      renderMessages({ scroll: 'preserve' });
      renderProfile();
      if (C.state !== 'idle') renderPeople();
      break;
    // свой профиль или статус поменяли (в том числе на другом устройстве)
    case 'me':
      if (ev.user.voiceMuted && !S.me?.voiceMuted) {
        C.selfMute = true;
        C.room?.localParticipant.setMicrophoneEnabled(false).catch(() => {});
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

type Carry = { mic: boolean; tracks: { track: MediaStreamTrack; source: Track.Source }[] };

setSfxOutput(C.outId);

// беседа, в которой идёт звонок (тот же ключ, что у conv())
const callKey = () => C.channelId ? 'c' + C.channelId : C.gid ? 'g' + C.gid : C.peer ? 'u' + C.peer.id : '';
const callName = () => C.channelId ? (C.channelName || 'Голосовой канал') : C.gid ? (group(C.gid) ? gname(group(C.gid)!) : 'Группа') : (C.peer ? uname(C.peer) : '');
const ringing = () => !!C.incoming || !!C.incomingG;

function syncVoiceChannelState(join = false) {
  if (!C.channelId || C.state === 'idle') return;
  wsSend({
    type: join ? 'voice_join' : 'voice_state',
    channelId: C.channelId,
    muted: C.selfMute || C.deaf || !!S.me?.voiceMuted,
    deafened: C.deaf,
    video: callExtras?.isCameraEnabled() ?? false,
    screen: C.room?.localParticipant.isScreenShareEnabled ?? false,
  });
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
  try {
    await C.room?.localParticipant.setMicrophoneEnabled(!mute);
  } catch {
    toast('Нет доступа к микрофону');
  }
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
  C.room?.localParticipant.setMicrophoneEnabled(!deaf && !C.selfMute && !S.me?.voiceMuted).then(renderCall, () => {});
  syncVoiceChannelState();
  renderCall();
}

// Какой адаптер повезёт трафик к серверу; если это туннель VPN — сразу звоним через TCP
const VPN_RE = /\b(tun|tap)\b|wintun|wireguard|xray|v2ray|happ|clash|mihomo|sing-?box|hiddify|nekobox|outline|amnezia|openvpn|vpn|tunnel/i;
async function detectVpn(serverUrl: string): Promise<string | null> {
  const invoke = (window as any).__TAURI_INTERNALS__?.invoke;
  if (!invoke) return null;
  const host = new URL(serverUrl).hostname;
  const m = host.match(/^(\d+)-(\d+)-(\d+)-(\d+)\.sslip\.io$/);
  const ip = m ? m.slice(1).join('.') : /^[\d.]+$/.test(host) ? host : null;
  if (!ip) return null;
  try {
    const adapter: string | null = await invoke('route_adapter', { ip });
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
  const old = C.room;
  C.room = null;
  const lp = old.localParticipant;
  const carry: Carry = { mic: lp.isMicrophoneEnabled, tracks: [] };
  for (const pub of lp.trackPublications.values())
    if ((pub.source === Track.Source.ScreenShare || pub.source === Track.Source.ScreenShareAudio) && pub.track)
      carry.tracks.push({ track: pub.track.mediaStreamTrack, source: pub.source });
  lp.getTrackPublication(Track.Source.Microphone)?.track?.stop();
  await old.disconnect(false).catch(() => {});
  clearCallAudio();
  // плитки со старыми треками убираем; YouTube не трогаем — плеер продолжит играть
  document.querySelectorAll('#stage .tile:not(.yt)').forEach((t) => t.remove());
  try {
    await joinRoom(carry);
  } catch (err) {
    toast('Не удалось переподключиться: ' + (err as Error).message);
    hangup(true);
  } finally {
    C.switching = false;
  }
}

// mode: 'auto' — по ситуации (VPN/обрывы -> TURN/TLS), 'all' — все пути (UDP, TCP 7881, TURN), запасной вариант
// Подключение к комнате звонка: с другом (C.peer) или в группе (C.gid)
async function joinRoom(carry?: Carry, mode: 'auto' | 'all' = 'auto'): Promise<Room> {
  if(!window.RTCPeerConnection || !navigator.mediaDevices?.getUserMedia)throw new Error('Звонки требуют Chromium и HTTPS. На Linux используйте AppImage Startrack или Chrome/Firefox.');
  const gen = C.gen;
  const peer = C.peer;
  const tokenBody = C.channelId ? { channel: C.channelId } : C.gid ? { group: C.gid } : { peer: peer!.id };
  const { url, token } = await api('/api/call/token', tokenBody, 7000, 2);
  if (gen !== C.gen) throw new Error('звонок отменён');
  // VPN смотрим по адресу медиасервера: туда идут звук и видео
  if (!carry && mode === 'auto') { C.vpn = await detectVpn(url); C.rejoins = 0; }
  const relay = mode === 'auto' && !C.relayBroken && (C.relay || C.relayAuto || !!C.vpn);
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
  const mine = () => C.room === room && joined;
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
    .on(RoomEvent.TrackUnpublished, () => { syncAudio(room); renderStage(); })
    .on(RoomEvent.TrackPublished, renderStage)
    .on(RoomEvent.Reconnected, () => syncAudio(room))
    .on(RoomEvent.AudioPlaybackStatusChanged,()=>{if(!room.canPlaybackAudio)toast('Нажмите, чтобы включить звук звонка',()=>{void room.startAudio();});})
    .on(RoomEvent.LocalTrackPublished, renderStage)
    .on(RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => {
      pub.track?.detach().forEach((e) => e.remove());
      for (const key of streamViewers) if (key.startsWith(pub.trackSid + ':')) streamViewers.delete(key);
      if (mine() && pub.source === Track.Source.ScreenShare) sfx('streamEnd');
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
      setNet('связь прервалась, восстанавливаю…');
      if (relay || C.relayBroken) return;
      // UDP через VPN часто «моргает»: если сам не восстановился за 4 с или рвётся повторно — в TCP
      if (++reconnCount >= 2) return reconnect(true);
      reconnTimer = window.setTimeout(() => mine() && reconnect(true), 4000);
    })
    .on(RoomEvent.Reconnected, () => { clearTimeout(reconnTimer); if (mine()) setNet(''); })
    .on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      clearTimeout(reconnTimer);
      if (!mine()) return;
      // нас убрали из группы — сервер выкинул из комнаты
      if (C.gid && reason === DisconnectReason.PARTICIPANT_REMOVED) return hangup(false);
      if (++C.rejoins > 3) { toast('Связь потеряна'); return hangup(true); }
      reconnect(true);
    });
  try {
    await room.connect(url, token, {
      rtcConfig: relay ? { iceTransportPolicy: 'relay' } : undefined,
      websocketTimeout: 6000,
      maxRetries: 3,
    });
    if (gen !== C.gen || C.room !== room) { room.disconnect(); throw new Error('звонок отменён'); }
    joined = true;
  } catch (err) {
    if (gen !== C.gen || C.room !== room) { room.disconnect(); throw err; }
    C.room = null;
    await room.disconnect(false).catch(() => {});
    // Не подключились: TURN/TLS -> пробуем все пути; UDP -> пробуем TURN/TLS
    if (relay) { C.relayBroken = true; return joinRoom(carry, 'all'); }
    if (mode === 'all' || C.relayAuto) throw err;
    C.relayAuto = true;
    return joinRoom(carry);
  }
  if (room.remoteParticipants.size > 0) { C.state = 'incall'; setNet(''); }
  if (peer) wsSend({ type: 'dcall_join', peer: peer.id });
  if (!carry && C.state === 'incall') sfx('connect');
  for (const t of carry?.tracks || [])
    if (t.track.readyState === 'live')
      await room.localParticipant.publishTrack(t.track, { source: t.source, ...screenPublishOpts() }).catch(() => {});
  try {
    await room.localParticipant.setMicrophoneEnabled(!S.me?.voiceMuted && (carry ? carry.mic : !C.selfMute && !C.deaf));
  } catch(err) {
    const name=(err as Error).name;
    if(C.micId && ['NotFoundError','OverconstrainedError'].includes(name)){
      C.micId='';store.set('micId','');
      try{await room.localParticipant.setMicrophoneEnabled(true,{deviceId:'default'});}catch{toast('Микрофон не найден. Проверьте устройства в настройках звука.');}
    }else toast(name==='NotAllowedError'?'Разрешите микрофон в настройках сайта или системы.':'Не удалось включить микрофон: '+(err as Error).message);
  }
  await callExtras?.syncMicForMode().catch(() => {});
  if (C.channelId) syncVoiceChannelState(true);
  renderCall();
  return room;
}

async function startVoiceChannelCall(_server: Server, channel: ServerChannel) {
  if (C.channelId === channel.id && C.state !== 'idle') return;
  if (C.state !== 'idle') hangup(true);
  C.channelId = channel.id;
  C.channelName = channel.name;
  C.gid = 0;
  C.peer = null;
  setCallState('incall');
  try {
    await joinRoom();
  } catch (err) {
    toast('Не удалось подключиться к голосовому каналу: ' + (err as Error).message);
    hangup(false);
  }
}

async function startCall(peer: User) {
  if (C.room || C.state !== 'idle') return toast('Ты уже в звонке');
  C.peer = peer;
  C.gid = 0;
  setCallState('calling');
  const gen = C.gen;
  try {
    const status = await api('/api/call/status?peer=' + peer.id);
    if (C.gen !== gen || C.peer?.id !== peer.id) return;
    const resume = status.users.some((id: number) => id !== S.me!.id);
    if (resume) setCallState('incall');
    const room = await joinRoom();
    if (C.gen !== gen || C.peer?.id !== peer.id) return;
    if (!resume && !room.remoteParticipants.size) {
      wsSend({ type: 'call_invite', to: peer.id });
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
  if (C.state !== 'idle') return C.gid === gid || toast('Ты уже в звонке');
  if (C.incomingG === gid) closeIncoming();
  C.gid = gid;
  C.peer = null;
  setCallState('incall');
  try {
    await joinRoom();
    if (C.gid === gid) wsSend({ type: 'gcall_join', group: gid, ring });
  } catch (err) {
    toast('Не удалось подключиться к звонку: ' + (err as Error).message);
    hangup(false);
  }
}

function onGroupRing(gid: number, from: User) {
  const g = group(gid);
  if (!g) return;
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
  if (C.incomingG) closeIncoming(); // личный звонок важнее звонка в группе
  C.incoming = from;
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
    try {
      await joinRoom();
      wsSend({ type: 'call_accept', to: from.id });
    } catch (err) {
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
  if (C.state !== 'idle') sfx('disconnect');
  C.gen++;
  clearTimeout(C.ringTimer);
  C.net = '';
  if (notify && C.peer && C.state !== 'idle') wsSend({ type: 'call_end', to: C.peer.id });
  if (C.peer) wsSend({ type: 'dcall_leave', peer: C.peer.id });
  if (C.gid) wsSend({ type: 'gcall_leave', group: C.gid });
  if (C.channelId) wsSend({ type: 'voice_leave', channelId: C.channelId });
  const room = C.room;
  C.room = null;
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

async function toggleScreen() {
  const lp = C.room!.localParticipant;
  if (lp.isScreenShareEnabled) return lp.setScreenShareEnabled(false).then(renderCall);
  const q = QUALITY[C.quality];
  try {
    await lp.setScreenShareEnabled(true, {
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
    }, screenPublishOpts());
    if (lp.isScreenShareEnabled) sfx('streamStart');
  } catch (err) {
    if ((err as Error).name !== 'NotAllowedError') toast('Демонстрация не запустилась: ' + (err as Error).message);
  }
  renderCall();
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
  box.classList.toggle('full', C.full);
  box.style.height = C.full || !C.height ? '' : C.height + 'px';
  document.querySelector('.main')?.classList.toggle('callfull', C.full && !box.hidden);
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
  $('#calltop').innerHTML = `
    <span class="cst">${C.state === 'calling' ? 'Вызов…' : 'Голосовой звонок'}</span>
    ${C.relay || C.relayAuto || C.vpn ? `<span class="tag" title="${C.vpn ? 'VPN: ' + esc(C.vpn) : 'Нестабильный UDP'}">TCP-режим</span>` : ''}
    <span id="netst">${esc(C.net)}</span>`;
  if (C.state === 'incall' && C.room && !C.room.remoteParticipants.size && !C.net)
    $('#netst').textContent = 'Вы одни в звонке · другие могут присоединиться';
  const fs = !!document.fullscreenElement;
  const camOn = callExtras?.isCameraEnabled() ?? false;
  const pttOn = callExtras?.getVoiceMode() === 'ptt';
  $('#cctl').innerHTML = `
    <button class="cbtn side" data-act="callfull" title="${C.full ? 'Показать чат' : 'Скрыть чат'}">${ic(C.full ? 'chevronUp' : 'chevronDown', 24)}</button>
    <div class="cgroup">
      <button class="cbtn ${muted ? 'off' : ''}" data-act="mic" title="${muted ? 'Включить микрофон' : 'Выключить микрофон'}">${ic(muted ? 'micOff' : 'mic')}</button>
      <button class="cbtn ${C.deaf ? 'off' : ''}" data-act="deaf" title="${C.deaf ? 'Включить звук' : 'Отключить звук'}">${ic(C.deaf ? 'headsetOff' : 'headset')}</button>
      <button class="cbtn ${pttOn ? 'on' : ''}" data-act="ptt" title="${pttOn ? `Push-to-Talk (${callExtras?.formatKeyCode(callExtras.getPttKey()) || 'V'})` : 'Режим ввода (VAD / Push-to-Talk)'}">${ic('ptt')}</button>
    </div>
    <div class="cgroup">
      <button class="cbtn ${camOn ? 'on' : ''}" id="cam-btn" data-act="cam" title="${camOn ? 'Выключить камеру (ПКМ — выбор камеры)' : 'Включить камеру (ПКМ — выбор камеры)'}">${ic(camOn ? 'camera' : 'cameraOff')}</button>
      <button class="cbtn ${scr ? 'on' : ''}" data-act="screen" title="${scr ? 'Остановить демонстрацию' : 'Демонстрация экрана'}">${ic('screen')}</button>
      <button class="cbtn ${document.querySelector('.sb-pop') ? 'sel' : ''}" data-act="sb" title="Звуковая панель">${ic('soundboard')}</button>
      <button class="cbtn ${callW.on() ? 'on' : ''}" data-act="yt" title="${callW.on() ? 'Смотрим и слушаем вместе — открыть' : 'Смотреть и слушать вместе: YouTube, Spotify, музыка'}">${ic('music')}</button>
      <button class="cbtn" data-act="cstats" title="Статистика соединения">${ic('signal')}</button>
      <button class="cbtn" data-act="settings" data-tab="voice" title="Настройки голоса и демонстрации">${ic('gear')}</button>
    </div>
    <button class="cbtn hang" data-act="hangup" title="Выйти из звонка">${ic('hangup', 26)}</button>
    <div class="cside">
      <button class="cbtn side" data-act="strip" title="${C.strip ? 'Скрыть участников' : 'Показать участников'}" ${C.focus ? '' : 'hidden'}>${ic(C.strip ? 'chevronDown' : 'chevronUp', 18)}${ic('friends', 18)}</button>
      <button class="cbtn side" data-act="callfs" title="${fs ? 'Выйти из полноэкранного режима' : 'Во весь экран'}">${ic(fs ? 'fsExit' : 'fs', 24)}</button>
    </div>`;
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
  new ResizeObserver(layoutStage).observe(stage);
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
  const st = C.state === 'calling' ? ['wait', 'Вызов…'] : C.net ? ['warn', 'Восстанавливаю связь'] : !C.room ? ['wait', 'Подключение…'] : ['', 'Голос подключён'];
  vb.hidden = false;
  const vbAct = C.channelId ? 'data-act="vchannel"' : `data-act="${C.gid ? 'gopen' : 'open'}" data-id="${C.gid || C.peer!.id}"`;
  vb.innerHTML = `
    <div class="vb-row">
      <div class="vb-info" ${vbAct} title="Открыть беседу">
        <div class="vb-st ${st[0]}">${ic('signal', 16)}${st[1]}</div>
        <div class="vb-peer">${esc(callName())}${C.relay || C.relayAuto || C.vpn ? ' • TCP' : ''}</div>
      </div>
      <button class="ibtn" data-act="cstats" title="Статистика соединения">${ic('signal', 18)}</button>
      <button class="ibtn" data-act="hangup" title="Отключиться">${ic('hangup')}</button>
    </div>
    <div class="vb-btns">
      <button class="vbtn ${callExtras?.isCameraEnabled() ? 'on' : ''}" data-act="cam" title="Камера">${ic(callExtras?.isCameraEnabled() ? 'camera' : 'cameraOff')}</button>
      <button class="vbtn ${scr ? 'on' : ''}" data-act="screen" title="${scr ? 'Остановить демонстрацию' : 'Демонстрация экрана'}">${ic('screen')}</button>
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
const loginWin = tauri && !ANDROID && OS_NAME === 'Windows'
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
  if (S.ws?.readyState !== WebSocket.OPEN) { P.conv = ''; P.start = null; return toast('Нет связи с сервером'); }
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
type SetTab = 'account' | 'profile' | 'security' | 'appearance' | 'voice' | 'sounds' | 'assistant';
let setTab: SetTab = 'account';
let ringPreview = false;
let micTest: { stream: MediaStream; ctx: AudioContext; audio: HTMLAudioElement; raf: number } | null = null;

function openSettings(tab: SetTab) {
  if (!S.me) return;
  if (setTab !== tab && profDirty()) return shakeSavebar();
  setTab = tab;
  // окно настроек уже открыто — меняем только содержимое вкладки, без повторной анимации появления
  if (document.querySelector('#layer .settings')) {
    document.querySelectorAll<HTMLElement>('#layer .set-nav .sn[data-set]').forEach((b) => b.classList.toggle('sel', b.dataset.set === tab));
    document.querySelector<HTMLElement>('.set-nav-in .sn.sel')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    document.querySelector('.set-body')?.scrollTo(0, 0);
    return renderSettingsTab();
  }
  const prevScroll = 0;
  const navBtn = (t: SetTab, title: string) => `<button class="sn ${setTab === t ? 'sel' : ''}" data-set="${t}">${title}</button>`;
  $('#layer').innerHTML = `
    <div class="settings">
      <nav class="set-nav"><div class="set-nav-in">
        <div class="set-me">${avatar(S.me, 40)}<div><b>${esc(uname(S.me))}</b><span>Startrack ${__APP_VERSION__}</span></div></div>
        <h5>Настройки пользователя</h5>
        ${navBtn('account', 'Моя учётная запись')}
        ${navBtn('profile', 'Профиль')}
        ${navBtn('security', 'Безопасность')}
        <h5>Настройки приложения</h5>
        ${navBtn('appearance', 'Внешний вид')}
        ${navBtn('voice', 'Голос и видео')}
        ${navBtn('sounds', 'Звуки')}
        ${navBtn('assistant', verityPersonality() ? 'Чат-бот Верити' : 'ИИ-помощник')}
        <hr>
        <button class="sn danger" data-set="logout">Выйти ${ic('hangup', 16)}</button>
      </div></nav>
      <div class="set-body">
        <div class="set-content" id="setc"></div>
        <button class="set-close" data-set="close" title="Закрыть">${ic('close', 18)}<span>ESC</span></button>
      </div>
    </div>`;
  const navIn = document.querySelector<HTMLElement>('.set-nav-in');
  hScroll(navIn, prevScroll);
  navIn?.querySelector<HTMLElement>('.sn.sel')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  $('#layer').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-set]');
    if (!b) return;
    const t = b.dataset.set!;
    if (t === 'close') return closeSettings();
    if (t === 'logout') return profDirty() ? shakeSavebar() : logout();
    openSettings(t as SetTab);
  };
  renderSettingsTab();
}

// force — закрыть, даже если в профиле есть несохранённые изменения (выход из аккаунта)
function closeSettings(force = false) {
  if (!force && profDirty()) return shakeSavebar();
  dropDraft();
  stopMicTest();
  if (ringPreview && !ringing()) ringtone(false);
  ringPreview = false;
  $('#layer').innerHTML = '';
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.querySelector('.pop')) closePop();
  else if (document.querySelector('.gif-pop')) closeGifPicker();
  else if (document.querySelector('.t-menu')) closeTileMenu();
  else if (document.querySelector('.dlg-bg')) closeDlg();
  else if (document.querySelector('.sb-pop')) closeSoundboard();
  else if (document.querySelector('.lightbox')) closeViewer();
  else if (document.querySelector('.dlg-bg')) closeDlg();
  else if (document.querySelector('.settings')) closeSettings();
});

function renderSettingsTab() {
  stopMicTest();
  const box = document.getElementById('setc');
  if (!box || !S.me) return;
  const me = S.me;
  if (setTab === 'profile') return renderProfileEditor(box);
  if (setTab === 'account') {
    box.innerHTML = `
      <h2>Моя учётная запись</h2>
      <div class="acct">
        <div class="acct-banner" style="${bannerStyle(me)}"></div>
        <div class="acct-head">${avatar(me, 80, true)}<b>${esc(uname(me))}</b><div class="acct-head-btns"><button class="btn" data-set="profile">Редактировать профиль</button><button class="btn sec" data-set="security">Безопасность</button></div></div>
        <div class="acct-box">
          <div class="acct-f"><h4>Отображаемое имя</h4><span>${esc(me.display || 'Не задано')}</span></div>
          <div class="acct-f"><h4>Имя пользователя</h4><span>${esc(me.username)}</span></div>
          <div class="acct-f"><h4>ID</h4><span>#${me.id}</span></div>
          <div class="acct-f"><h4>Сервер</h4><span>${esc(S.server)}</span></div>
        </div>
      </div>
      <hr>
      <h3>Выход</h3>
      <p class="set-hint">Выйти из учётной записи на этом компьютере.</p>
      <button class="btn red" data-set="logout">Выйти</button>`;
    return;
  }
  if (setTab === 'security') {
    box.innerHTML = `
      <h2>Настройки безопасности</h2>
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
      </div>`;
    const form = $<HTMLFormElement>('#secForm', box);
    const errBox = $('#secErr', box);
    const okBox = $('#secOk', box);
    const submitBtn = $<HTMLButtonElement>('#secSubmit', box);
    form.onsubmit = async (e) => {
      e.preventDefault();
      errBox.hidden = true;
      okBox.hidden = true;
      const oldPass = ($<HTMLInputElement>('#oldPass', box).value || '').trim();
      const newPass = ($<HTMLInputElement>('#newPass', box).value || '').trim();
      const repPass = ($<HTMLInputElement>('#repPass', box).value || '').trim();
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
                    ${t.id === DEFAULT_THEME ? '' : `style="background:${bg};"`}>
              ${t.id === 'custom' ? `
                <span class="swatch-icon">${ic('palette', 26)}</span>
              ` : ''}
              ${sel ? `<span class="swatch-check">${ic('check', 14)}</span>` : ''}
              <span class="${t.id === DEFAULT_THEME ? 'swatch-name' : 'swatch-tooltip'}">${esc(t.name)}</span>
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

      <div class="setting-group-title">Отображение чата</div>
      <div id="ux-appearance" style="margin-top: 10px;"></div>

      <div class="setting-group-title" style="margin-top: 24px;">Персонализация и маскот</div>
      <label class="switch-row" style="margin-top: 10px;">
        <div>
          <b>Маскот Нова</b>
          <span>Отображать космическую помощницу Нову на пустых экранах и в начале новых бесед</span>
        </div>
        <input type="checkbox" class="switch" id="mascot_toggle" ${mascotOn() ? 'checked' : ''}>
      </label>

      <div class="setting-group-title" style="margin-top: 24px;">${verityPersonality() ? 'ИИ-помощник Верити™' : 'ИИ-помощник Startrack'}</div>
      <label class="switch-row" style="margin-top: 10px;">
        <span class="v-av" style="display:flex;align-items:center;flex:none;">${verityPersonality() ? verityFace('smile', 32) : aiAvatar(32)}</span>
        <div>
          <b>Отображать ${verityPersonality() ? 'Верити' : 'ИИ-помощника'} в личных сообщениях</b>
          <span>Чат-бот помощник на базе нейросети прямо в Startrack</span>
        </div>
        <input type="checkbox" class="switch" id="verity_app_toggle" ${verityOn() ? 'checked' : ''}>
      </label>

      <label class="switch-row" style="margin-top: 10px;">
        <span style="font-size:24px;line-height:1;flex:none;">🎭</span>
        <div>
          <b>Личность Верити (персонаж из Minecraft)</b>
          <span>Эмоции, живые реакции на тон общения и розыгрыши. При отключении — нейтральный вежливый ассистент без имени Верити.</span>
        </div>
        <input type="checkbox" class="switch" id="verity_pers_app_toggle" ${verityPersonality() ? 'checked' : ''}>
      </label>
    `;

    box.querySelectorAll<HTMLButtonElement>('[data-tid]').forEach((c) => {
      c.onclick = (event) => {
        const id = c.dataset.tid!;
        applyTheme(id);
        renderSettingsTab();
        if (event.detail === 0) box.querySelector<HTMLButtonElement>(`[data-tid="${id}"]`)?.focus();
      };
    });

    const uxApp = document.getElementById('ux-appearance');
    if (uxApp && chatUx) chatUx.renderAppearanceControls(uxApp);

    const mToggle = document.getElementById('mascot_toggle') as HTMLInputElement | null;
    if (mToggle) {
      mToggle.onchange = () => {
        store.set('mascot', mToggle.checked ? '1' : '0');
        renderChat();
      };
    }

    const vAppToggle = document.getElementById('verity_app_toggle') as HTMLInputElement | null;
    if (vAppToggle) {
      vAppToggle.onchange = () => {
        const on = vAppToggle.checked;
        const pers = verityPersonality();
        store.set('verity', on ? '1' : '0');
        if (!on) {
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

    const vPersAppToggle = document.getElementById('verity_pers_app_toggle') as HTMLInputElement | null;
    if (vPersAppToggle) {
      vPersAppToggle.onchange = () => {
        const pers = vPersAppToggle.checked;
        store.set('verity_pers', pers ? '1' : '0');
        if (!pers) stopPranks();
        toast(pers ? 'Личность Верити включена' : 'Личность Верити выключена (нейтральный режим)');
        renderFriends();
        renderChat();
        renderSettingsTab();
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
          ${!ANDROID && tauri ? `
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
          <span>${name ? 'Своя мелодия — хранится на этом компьютере' : server ? 'Общая мелодия, загружена с сервера' : 'Мелодия Startrack (Glass Bell Arpeggio)'}</span></div>
        <button class="rbtn" id="rplay" title="Прослушать">${ic(ringPreview ? 'stop' : 'play')}</button>
      </div>
      <div class="row">
        <button class="btn" id="rpick">Выбрать файл…</button>
        <button class="btn sec" id="rdef" ${name ? '' : 'disabled'}>По умолчанию</button>
      </div>
      <input type="file" id="rfile" accept="audio/*" hidden>
      <hr>
      <div class="switch-row"><div><b>Всплывающие уведомления</b><span>Сообщения и звонки${!tauri?' · Разрешите уведомления в браузере':''}</span></div>
        <input type="checkbox" class="switch" id="notifyon" ${store.get('notify') !== '0' ? 'checked' : ''}></div>
      ${!tauri && 'Notification' in window?'<button class="btn sec" id="notifyperm">Разрешить уведомления в браузере</button>':''}
      ${tauri && !ANDROID ? `<div class="switch-row"><div><b>Показывать, во что я играю</b><span>Друзья увидят в профиле запущенную игру и сколько вы в неё играете, как в Discord</span></div>
        <input type="checkbox" class="switch" id="gameson" ${store.get('games') !== '0' ? 'checked' : ''}></div>` : ''}
      ${tauri && !ANDROID ? '<div id="deskprefs"></div>' : ''}
      ${tauri ? '<hr>' : ''}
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
    const nt = document.getElementById('notifyon') as HTMLInputElement | null;
    if (nt) nt.onchange = () => store.set('notify', nt.checked ? '1' : '0');
    const permission=document.getElementById('notifyperm') as HTMLButtonElement|null;
    if(permission)permission.onclick=async()=>{const result=await Notification.requestPermission();permission.textContent=result==='granted'?'Уведомления разрешены':'Разрешите уведомления в настройках сайта';};
    const gm = document.getElementById('gameson') as HTMLInputElement | null;
    if (gm) gm.onchange = () => { store.set('games', gm.checked ? '1' : '0'); scanGames(); };
    // трей и автозапуск (старые сборки этих команд не знают — тогда переключателей нет)
    const dp = document.getElementById('deskprefs');
    if (dp) tauri.invoke('desktop_prefs').then((p: { tray: boolean; autostart: boolean }) => {
      dp.innerHTML = `
        <div class="switch-row"><div><b>Сворачивать в трей при закрытии</b><span>Крестик прячет окно, как в Discord: сообщения и звонки продолжают работать. Открыть — значок Startrack в трее</span></div>
          <input type="checkbox" class="switch" id="trayon" ${p.tray ? 'checked' : ''}></div>
        <div class="switch-row"><div><b>Запускать вместе с ${OS_NAME === 'Windows' ? 'Windows' : 'системой'}</b><span>Startrack сам откроется в трее при входе в систему — чтобы не пропускать сообщения и звонки</span></div>
          <input type="checkbox" class="switch" id="autoon" ${p.autostart ? 'checked' : ''}></div>`;
      const tr = $<HTMLInputElement>('#trayon'), au = $<HTMLInputElement>('#autoon');
      tr.onchange = () => tauri.invoke('set_tray', { on: tr.checked });
      au.onchange = () => tauri.invoke('set_autostart', { on: au.checked })
        .then((on: boolean) => { au.checked = on; })
        .catch((e: unknown) => { au.checked = !au.checked; toast(String(e)); });
    }, () => {});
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
      <div></div>
      <label class="fld"><span>Громкость звука</span><input type="range" id="svol" min="0" max="100" value="${Math.round(C.vol * 100)}"></label>
    </div>
    <div class="mictest">
      <button class="btn" id="smt">Проверка микрофона</button>
      <div class="meter" id="meter">${'<i></i>'.repeat(48)}</div>
    </div>
    <p class="set-hint">Скажите что-нибудь — мы проиграем ваш голос, чтобы вы услышали себя.</p>
    <hr>
    <h3>Профиль ввода</h3>
    <label class="radio"><input type="radio" name="prof" value="1" ${C.ns ? 'checked' : ''}><div><b>Изоляция голоса</b><span>Только ваш голос: шумоподавление, эхоподавление и автоусиление</span></div></label>
    <label class="radio"><input type="radio" name="prof" value="0" ${C.ns ? '' : 'checked'}><div><b>Студия</b><span>Чистый звук: открытый микрофон без обработки</span></div></label>
    <hr>
    <h3>Режим микрофона (Push-to-Talk)</h3>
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
    if (micTest) micTest.audio.volume = C.vol;
  };
  box.querySelectorAll<HTMLInputElement>('input[name=prof]').forEach((r) => (r.onchange = () => {
    C.ns = r.value === '1';
    store.set('ns', C.ns ? '1' : '0');
    const t = C.room?.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
    t?.restartTrack({ deviceId: C.micId || undefined, echoCancellation: C.ns, noiseSuppression: C.ns, autoGainControl: C.ns });
    if (micTest) { stopMicTest(); startMicTest(); }
  }));
  $<HTMLInputElement>('#srelay').onchange = (e) => {
    const on = (e.target as HTMLInputElement).checked;
    if (on && C.room) { setRelay(true); return reconnect(true); }
    setRelay(on);
    if (C.room) toast('Применится со следующего звонка');
  };
  $('#smt').onclick = () => (micTest ? stopMicTest() : startMicTest());
  const pttHost = document.getElementById('ce-ptt-settings');
  if (pttHost && callExtras) callExtras.renderPttSettings(pttHost);
  fillDevices();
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
    <div class="savebar" hidden><span>Осторожно — у вас есть несохранённые изменения!</span>
      <button class="btn lnk" id="pf-reset">Сбросить</button><button class="btn green" id="pf-save">Сохранить изменения</button></div>`;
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
    btn.textContent = 'Сохранить изменения';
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

async function fillDevices() {
  for (const [sel, kind, key] of [['#smic', 'audioinput', 'micId'], ['#sout', 'audiooutput', 'outId']] as const) {
    let devs: MediaDeviceInfo[] = [];
    try { devs = await Room.getLocalDevices(kind); } catch {}
    const el = document.querySelector<HTMLSelectElement>(sel);
    if (!el) return;
    const cur = C.room?.getActiveDevice(kind) || C[key] || 'default';
    el.innerHTML = devs.map((d) => `<option value="${esc(d.deviceId)}" ${d.deviceId === cur ? 'selected' : ''}>${esc(d.label || 'Устройство ' + d.deviceId.slice(0, 6))}</option>`).join('')
      || '<option value="">Устройств не найдено</option>';
    el.onchange = () => {
      C[key] = el.value;
      store.set(key, el.value);
      if (key === 'outId') { setSfxOutput(el.value); setAudioGainSink(el.value); }
      C.room?.switchActiveDevice(kind, el.value).catch(() => toast('Не удалось переключить устройство'));
      if (micTest) { stopMicTest(); startMicTest(); }
    };
  }
}

// Проверка микрофона: индикатор громкости + воспроизведение своего голоса
async function startMicTest() {
  const btn = document.getElementById('smt');
  if (!btn) return;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: C.micId ? { exact: C.micId } : undefined, echoCancellation: C.ns, noiseSuppression: C.ns, autoGainControl: C.ns },
    });
  } catch {
    return toast('Нет доступа к микрофону');
  }
  if (!document.getElementById('smt')) { stream.getTracks().forEach((t) => t.stop()); return; }
  stopMicTest();
  const ctx = new AudioContext();
  const an = ctx.createAnalyser();
  an.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(an);
  const audio = new Audio();
  audio.srcObject = stream;
  audio.volume = C.vol;
  if (C.outId) await (audio as any).setSinkId?.(C.outId).catch(() => {});
  audio.play().catch(() => {});
  const buf = new Float32Array(an.fftSize);
  const bars = [...document.querySelectorAll<HTMLElement>('#meter i')];
  const tick = () => {
    an.getFloatTimeDomainData(buf);
    let peak = 0;
    for (const v of buf) peak = Math.max(peak, Math.abs(v));
    const level = Math.max(0, Math.min(1, (20 * Math.log10(peak || 1e-5) + 60) / 60)); // -60..0 дБ
    const lit = Math.round(level * bars.length);
    bars.forEach((b, i) => b.classList.toggle('lit', i < lit));
    if (micTest) micTest.raf = requestAnimationFrame(tick);
  };
  micTest = { stream, ctx, audio, raf: requestAnimationFrame(tick) };
  btn.textContent = 'Остановить проверку';
  btn.classList.add('sec');
}

function stopMicTest() {
  if (!micTest) return;
  cancelAnimationFrame(micTest.raf);
  micTest.stream.getTracks().forEach((t) => t.stop());
  micTest.ctx.close();
  micTest.audio.srcObject = null;
  micTest = null;
  document.querySelectorAll('#meter i').forEach((b) => b.classList.remove('lit'));
  const btn = document.getElementById('smt');
  if (btn) { btn.textContent = 'Проверка микрофона'; btn.classList.remove('sec'); }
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
  if (!tauri || import.meta.env.DEV || U.version || updBusy) return !!U.version;
  updBusy = true;
  updLast = Date.now();
  clearTimeout(updTimer);
  let ok = false;
  try {
    const r: [string, string] | null = ANDROID ? await checkApk() : await tauri.invoke('update_check');
    ok = true;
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
      checkUpdate().then(() => installUpdate(box, onSkip));
    };
    $('#updSkip', box).onclick = onSkip;
  }
}

// ---------- boot ----------
function enter() {
  if (S.token) {
    $('#root').innerHTML = bootScreen('<div class="status"><span class="spin"></span>Подключаюсь к серверу…</div>');
    api('/api/me').then(start).catch((err) =>
      renderAuth(err instanceof NetError ? `${err.message} ${NET_HINT}` : 'Сессия истекла, войдите заново.'));
  }
  else renderAuth();
}

(async () => {
  if (ANDROID) checkUpdate(); // на телефоне не ждём: обновление покажем кнопкой в левой панели
  else if (tauri && !import.meta.env.DEV) {
    $('#root').innerHTML = bootScreen('<div class="status"><span class="spin"></span>Проверка обновлений…</div>');
    const found = await Promise.race([checkUpdate(), new Promise<boolean>((r) => setTimeout(() => r(false), 6000))]);
    if (found) return installUpdate($('#root'), enter);
  }
  enter();
})();

// только для тестов в dev-сборке
if (import.meta.env.DEV) (window as any).__st = { C, S, reconnect, onIncoming, ringPlaying: () => !!ringAudio && !ringAudio.paused };
