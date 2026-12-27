// Верити™ — ИИ-помощник (жёлтый смайлик из сериала по Minecraft). Отвечает нейросеть на сервере,
// здесь — его лица, отдельная беседа в списке «Личные сообщения» и наказания, когда его разозлили.
// Лицо молча меняется по злости, которую считает сервер (grin → smile → neutral → annoyed → angry → furious).
// Никаких подписей настроения и шкал пользователю не показываем — он сам замечает, что Верити закипает.
// Включается/выключается в Настройках (O.isEnabled); по умолчанию выключен.
// В приложении для ПК у него есть руки (O.pc): файлы, команды, программы, запуск кода — сервер просит
// действие, приложение выполняет (и спрашивает разрешение нативным окном, см. src-tauri/src/verity.rs).

import { openApp, saveHtmlApp } from './apps';

export type Face = 'grin' | 'smile' | 'neutral' | 'annoyed' | 'angry' | 'furious' | 'think';
type Step = { k: string; t: string; ok: boolean; out?: string; path?: string; before?: string; after?: string; truncated?: boolean; app?: string };
type Call = { id: string; name: string; args: unknown; label: string }; // действие на компьютере, которое просит сервер
type VMsg = {
  id: number; role: 'user' | 'verity'; text: string; face: Face | null; prank: string | null; created: number;
  steps?: Step[]; imgs?: string[]; files?: string[]; // imgs/files — только у своих, ещё не перечитанных с сервера
};
type Att = { kind: 'image' | 'video' | 'audio' | 'pdf' | 'text'; name: string; size: number; thumb?: string; data?: string; frames?: string[]; text?: string };

type Opts = {
  api(path: string, body?: unknown, timeoutMs?: number): Promise<any>;
  toast(text: string): void;
  esc(s: string): string;
  ic(name: string, size?: number): string;
  emojify(s: string): string;
  linkify(html: string): string;
  stamp(t: number): string;
  me(): { name: string; avatar: (size: number) => string };
  setTheme(id: string | null): void; // null — вернуть тему пользователя
  os(): string;
  back: string; // кнопка «Назад» для телефона
  enterSends(): boolean;
  isEnabled?: () => boolean; // чат-бот включён в настройках
  pc?: { invoke(cmd: string, args?: Record<string, unknown>): Promise<any> } | null; // Tauri на ПК: руки Верити
  hasPersonality?: () => boolean; // включена ли личность
  setPersonality?: (on: boolean) => void;
};

// Чат с Верити, как в ChatGPT: их несколько, и пока в одном Верити работает, можно писать в другом.
// id 0 — новый чат, которого на сервере ещё нет (появится с первым сообщением).
type Chat = {
  id: number; title: string; updated: number;
  msgs: VMsg[]; loaded: boolean;
  draft: string; att: Att[];
  busy: boolean; stop: boolean;
  turn?: string;
  live: { steps: Step[]; now: string } | null; // ход в работе: сделанные шаги и текущее действие
};
const newChat = (c?: { id: number; title: string; updated: number }): Chat =>
  ({ id: c?.id ?? 0, title: c?.title ?? '', updated: c?.updated ?? Date.now(), msgs: [], loaded: !c, draft: '', att: [], busy: false, stop: false, live: null });

let O: Opts;
const V = {
  open: false,
  listed: false, // список чатов загружен
  loading: false,
  chats: [] as Chat[], // сохранённые чаты, свежие сверху
  cur: newChat(), // открытый чат
  face: 'grin' as Face,
  scratch: null as Chat | null,
  showSide: true,
  pc: null as { mode: PcMode; workspace: string } | null,
  outs: new Map<string, string>(), // вывод блоков кода, запущенных кнопкой
};
const started = Date.now();
const enabled = () => !O?.isEnabled || O.isEnabled();
const hasPersonality = () => !O?.hasPersonality || O.hasPersonality();

export function initVerity(o: Opts) { O = o; }
export const verityOpen = () => V.open;
export function closeVerity() { V.open = false; }
export function resetVerity() {
  session++;
  for (const ch of V.chats) ch.stop = true;
  Object.assign(V, { open: false, listed: false, loading: false, chats: [], cur: newChat(), face: 'grin', scratch: null });
  V.outs.clear();
  stopPranks();
}

// ---------- лица ----------
const INK = '#1a1a1a';
let gradSeq = 0;
// глаза в отдельной группе — наказание «watch» поворачивает их за курсором
const eyes = (body: string) => `<g class="v-eyes">${body}</g>`;
const oval = (x: number, y: number, rx: number, ry: number, fill = INK) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
const line = (d: string, w = 3.2) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
// рот с зубами: белая форма, обрезанные по ней вертикальные щели и линия между челюстями
function teeth(id: string, shape: string, mid: string, x0: number, x1: number, step: number) {
  const cuts = [];
  for (let x = x0; x <= x1; x += step) cuts.push(`M${x} 40 V100`);
  return `<clipPath id="${id}m"><path d="${shape}"/></clipPath>
    <path d="${shape}" fill="#fff"/>
    <g clip-path="url(#${id}m)">${line(cuts.join(' '), 1.3)}${line(mid, 1.5)}</g>
    <path d="${shape}" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`;
}

function features(f: Face, id: string) {
  switch (f) {
    case 'grin':
      return eyes(oval(38, 38, 4.4, 8) + oval(62, 38, 4.4, 8))
        + teeth(id, 'M23 55 Q50 92 77 55 Q50 62 23 55 Z', 'M25 59 Q50 76 75 59', 29, 71, 6);
    case 'neutral':
      return eyes(oval(38, 40, 4.2, 7) + oval(62, 40, 4.2, 7)) + line('M34 66 L66 66');
    case 'annoyed':
      return eyes(oval(38, 43, 4.2, 5.5) + oval(62, 43, 4.2, 5.5))
        + line('M29 30 L46 35 M71 30 L54 35') + line('M33 71 Q50 61 67 71');
    case 'angry':
      return `<circle cx="27" cy="58" r="7" fill="#ff3b1f" opacity=".22"/><circle cx="73" cy="58" r="7" fill="#ff3b1f" opacity=".22"/>`
        + eyes(oval(38, 44, 4.4, 4.8) + oval(62, 44, 4.4, 4.8))
        + line('M27 28 L47 37 M73 28 L53 37', 4)
        + teeth(id, 'M30 61 Q30 58 33 58 L67 58 Q70 58 70 61 L70 70 Q70 73 67 73 L33 73 Q30 73 30 70 Z', 'M30 65.5 L70 65.5', 36, 64, 7);
    case 'furious':
      return eyes(oval(35, 37, 7.8, 11) + oval(65, 38, 6.6, 9.4) + oval(35, 39, 1.5, 1.8, '#ff2020') + oval(64, 40, 1.3, 1.6, '#ff2020'))
        + teeth(id, 'M13 49 Q50 106 87 49 Q50 63 13 49 Z', 'M16 54 Q50 80 84 54', 19, 81, 5.2);
    case 'think':
      return eyes(oval(42, 35, 4.2, 7.5) + oval(66, 35, 4.2, 7.5)) + line('M42 66 Q50 70 58 66');
    default:
      return eyes(oval(38, 40, 4.2, 7.5) + oval(62, 40, 4.2, 7.5))
        + line('M27 60 Q50 80 73 60') + line('M24.5 57.5 L28 61 M75.5 57.5 L72 61', 2.6);
  }
}

export function verityFace(f: Face, size: number, cls = '') {
  const id = 'vf' + ++gradSeq;
  const hot = f === 'furious' || f === 'angry';
  const [c1, c2, c3] = f === 'furious' ? ['#ffd24a', '#ec8a14', '#7a2405'] : hot ? ['#fff07a', '#f5b800', '#a85f00'] : ['#fff7a0', '#f7d000', '#b88a00'];
  return `<svg class="v-face f-${f} ${cls}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-label="Верити">
    <defs><radialGradient id="${id}" cx="36%" cy="30%" r="78%"><stop offset="0" stop-color="${c1}"/><stop offset=".55" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></radialGradient></defs>
    <circle cx="50" cy="50" r="48" fill="url(#${id})"/>
    <ellipse cx="33" cy="20" rx="13" ry="6.5" fill="#fff" opacity=".35" transform="rotate(-28 33 20)"/>
    ${features(f, id)}
  </svg>`;
}

export function aiAvatar(size: number, cls = '') {
  const id = 'vai' + ++gradSeq;
  return `<svg class="v-ai-avatar ${cls}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-label="ИИ-помощник">
    <defs>
      <linearGradient id="${id}g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#5865F2"/>
        <stop offset="50%" stop-color="#7c3aed"/>
        <stop offset="100%" stop-color="#ec4899"/>
      </linearGradient>
      <radialGradient id="${id}r" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.35"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="50" cy="50" r="48" fill="url(#${id}g)"/>
    <circle cx="50" cy="50" r="48" fill="url(#${id}r)"/>
    <path d="M50 20 C50 36 36 50 20 50 C36 50 50 64 50 80 C50 64 64 50 80 50 C64 50 50 36 50 20 Z" fill="#ffffff"/>
    <path d="M72 24 C72 29 67 34 62 34 C67 34 72 39 72 44 C72 39 77 34 82 34 C77 34 72 29 72 24 Z" fill="#ffffff" opacity="0.9"/>
  </svg>`;
}

// ---------- список бесед ----------
export function verityRow(filter: string) {
  if (!enabled()) return '';
  const pers = hasPersonality();
  if (filter) {
    const f = filter.toLowerCase();
    const matchNeutral = 'помощник ии assistant ai'.includes(f);
    const matchPers = pers && 'верити verity'.includes(f);
    if (!matchNeutral && !matchPers) return '';
  }
  const av = pers ? verityFace(V.face, 32) : aiAvatar(32);
  const name = pers ? 'Верити™' : 'ИИ-помощник';
  const tagClass = pers ? 'v-tag' : 'v-tag v-tag-calm';
  const sub = pers ? 'Помощник Startrack' : 'Умный ассистент';
  return `
    <div class="dm v-dm ${V.open ? 'sel' : ''}" data-act="verity">
      <span class="v-av">${av}</span>
      <div class="dm-n"><span>${name}<i class="${tagClass}">ИИ</i></span><small>${sub}</small></div>
    </div>`;
}

// ---------- беседа ----------
export async function openVerity() {
  if (!enabled()) return;
  V.open = true;
  if (matchMedia('(max-width: 1100px)').matches) V.showSide = false;
  pcInfo();
  if (!V.listed && !V.loading) {
    V.loading = true;
    try {
      // без ?chat сервер отдаёт список чатов и переписку последнего
      const r = await O.api('/api/verity');
      mergeChats(r.chats);
      // открытый сейчас чат (в том числе работающий) не подменяем
      if (!V.cur.id && !V.cur.msgs.length && !V.cur.draft && !V.cur.att.length && r.chat) {
        V.cur = V.chats.find((c) => c.id === r.chat) ?? V.cur;
        syncInput();
      }
      const c = V.chats.find((x) => x.id === r.chat);
      if (c && !c.busy) { c.msgs = r.messages; c.loaded = true; }
      if (c) resumeChat(c);
      setFace(r.face);
      V.listed = true;
    } catch (err) { O.toast((err as Error).message); }
    V.loading = false;
    if (V.open) { drawMsgs(); drawSide(); }
  }
}

// список чатов с сервера; уже открытые объекты чатов оставляем (в них может идти работа)
function mergeChats(list: { id: number; title: string; updated: number }[]) {
  const old = new Map(V.chats.map((c) => [c.id, c]));
  V.chats = list.map((x) => {
    const c = old.get(x.id);
    if (!c) return newChat(x);
    Object.assign(c, { title: x.title, updated: x.updated });
    if (!c.busy) c.loaded = false; // переписку перечитаем при открытии
    return c;
  });
  // работающий чат, которого вдруг нет в списке, не теряем
  for (const c of old.values()) if (c.busy && !V.chats.includes(c)) V.chats.unshift(c);
}

async function loadChat(c: Chat) {
  if (c.loaded || !c.id) return;
  try {
    const r = await O.api('/api/verity?chat=' + c.id);
    if (!c.busy) c.msgs = r.messages;
    c.loaded = true;
    resumeChat(c);
  } catch (err) { O.toast((err as Error).message); }
  if (V.cur === c) drawMsgs();
}

// переключиться на чат (0 — новый пустой)
export function openVerityChat(id: number) {
  if (!id) {
    if (V.cur.id || V.cur.msgs.length) V.cur = V.scratch ?? newChat();
  } else {
    const c = V.chats.find((x) => x.id === id);
    if (!c) return;
    if (!V.cur.id && !V.cur.msgs.length) V.scratch = V.cur;
    V.cur = c;
    loadChat(c);
  }
  V.outs.clear();
  drawMsgs();
  drawSide();
  drawTop();
  syncInput();
  if (!matchMedia('(pointer: coarse)').matches) document.querySelector<HTMLTextAreaElement>('#vchat textarea')?.focus();
  if (matchMedia('(max-width: 1100px)').matches && V.showSide) toggleVeritySide();
}

export async function deleteVerityChat(id: number) {
  const c = V.chats.find((x) => x.id === id);
  if (!c) return;
  try {
    const r = await O.api('/api/verity/chats/delete', { chat: id });
    c.stop = true;
    mergeChats(r.chats);
    if (V.cur === c) {
      V.cur = V.chats[0] ?? V.scratch ?? newChat();
      syncInput();
    }
    loadChat(V.cur);
    drawMsgs();
    drawSide();
    drawTop();
  } catch (err) { O.toast((err as Error).message); }
}

export async function renameVerityChat(id: number) {
  const c = V.chats.find((x) => x.id === id);
  if (!c) return;
  const title = prompt('Название чата', c.title)?.trim();
  if (!title || title === c.title) return;
  try {
    const r = await O.api('/api/verity/chats/rename', { chat: id, title });
    c.title = r.title;
    drawSide();
    drawTop();
  } catch (err) { O.toast((err as Error).message); }
}

// лицо молча обновляем везде, где оно есть; ни подписей, ни шкал
function setFace(face: Face) {
  const was = V.face;
  V.face = face;
  const pers = hasPersonality();
  document.querySelectorAll('.v-dm .v-av').forEach((el) => {
    el.innerHTML = pers ? verityFace(face, 32) : aiAvatar(32);
  });
  if (!V.open) return;
  if (was !== face && pers) document.getElementById('vchat')?.setAttribute('data-face', face);
  drawTop();
  drawSide();
}

// событие с сервера: лицо поменялось на другом устройстве
export function verityEvent(ev: { face: Face }) {
  if (!enabled()) return;
  if (!V.open) V.listed = false; // чаты и переписку перечитаем при следующем открытии
  setFace(ev.face);
}

// ---------- доступ к компьютеру (только приложение для ПК) ----------
// Сами действия и окна «Разрешить / Запретить» — в client/src-tauri/src/verity.rs
export type PcMode = 'off' | 'ask' | 'auto';
export async function pcInfo(): Promise<{ mode: PcMode; workspace: string } | null> {
  if (!O.pc) return null;
  if (!V.pc) {
    // Linux-версия (CEF) и старые сборки этих команд не знают — тогда рук у Верити нет
    const r = await O.pc.invoke('verity_pc').catch(() => null);
    if (typeof r?.workspace !== 'string' || !r.workspace) return null;
    V.pc = r;
    if (V.open) { drawMsgs(); drawSide(); }
  }
  return V.pc;
}
export async function setPcMode(mode: PcMode): Promise<PcMode> {
  const m: PcMode = await O.pc!.invoke('verity_set_mode', { mode });
  if (V.pc) V.pc.mode = m;
  return m;
}
const pcOn = () => !!V.pc && V.pc.mode !== 'off';
function deviceId() {
  try {
    const old = localStorage.getItem('verity-device');
    if (old) return old;
    const id = crypto.randomUUID(); localStorage.setItem('verity-device', id); return id;
  } catch { return 'session-' + started; }
}
const runPath = (chat: number, turn?: string) => '/api/verity/run?chat=' + chat + '&device=' + encodeURIComponent(deviceId()) + (turn ? '&turn=' + encodeURIComponent(turn) : '');

const SUGGEST = ['Что ты умеешь?', 'Как сменить пароль?', 'Что нового в мире сегодня?', 'Помоги с домашкой'];
const SUGGEST_PC = ['Что ты умеешь?', 'Напиши игру «Змейка» на Python и запусти', 'Открой калькулятор', 'Что лежит у меня на рабочем столе?'];

// вызывается при каждой перерисовке «главной» области; разметку строим один раз, чтобы не терять набранный текст
function syncInput() {
  const ta = document.querySelector<HTMLTextAreaElement>('#vchat textarea');
  if (!ta) return;
  ta.value = V.cur.draft;
  resizeInput(ta);
  drawStaged();
}
function resizeInput(ta: HTMLTextAreaElement) {
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, 300) + 'px';
}

export function renderVerity() {
  const chat = document.getElementById('chat')!;
  const pers = hasPersonality();
  if (!document.getElementById('vchat')) {
    chat.innerHTML = `
      <div id="vchat" data-face="${pers ? V.face : 'smile'}" class="${pers ? '' : 'v-calm-chat'}">
        <div id="msgs" class="v-msgs"></div>
        <form id="send" class="v-send">
          <div class="v-staged" hidden></div>
          <div class="composer">
            <button type="button" class="att-btn" id="vattach" title="Прикрепить: фото, видео, аудио, PDF, код и текст">${O.ic('attach', 24)}</button>
            <input type="file" id="vfile" multiple hidden>
            <textarea rows="1" maxlength="2000" aria-label="Сообщение помощнику" enterkeyhint="${O.enterSends() ? 'send' : 'enter'}" placeholder="${pers ? 'Спросить Верити' : 'Спросить помощника'}"></textarea>
            <button type="submit" class="v-go" title="Отправить" aria-label="Отправить">${O.ic('send', 19)}</button>
          </div>
          <div class="v-hint">${pers ? 'Верити — нейросеть и может ошибаться.' : 'ИИ-помощник — нейросеть и может ошибаться.'}</div>
        </form>
      </div>`;
    const ta = chat.querySelector('textarea')!;
    const grow = () => resizeInput(ta);
    ta.addEventListener('input', () => { V.cur.draft = ta.value; grow(); });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (O.enterSends() || e.ctrlKey || e.metaKey)) { e.preventDefault(); send(ta, grow); }
    });
    (chat.querySelector('#send') as HTMLFormElement).onsubmit = (e) => { e.preventDefault(); send(ta, grow); };
    chat.querySelector('#msgs')!.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      const s = el.closest<HTMLElement>('[data-ask]');
      if (s) { ta.value = s.dataset.ask!; send(ta, grow); return; }
      const b = el.closest<HTMLElement>('[data-vcode]');
      if (b) codeAct(Number(b.dataset.vcode), b.dataset.do!);
      const app = el.closest<HTMLElement>('[data-vapp]');
      if (app) openApp(app.dataset.vapp!);
      if (el.closest('.v-stop')) stopTurn();
    });
    const file = chat.querySelector<HTMLInputElement>('#vfile')!;
    chat.querySelector('#vattach')!.addEventListener('click', () => file.click());
    file.onchange = () => { if (file.files?.length) addFiles([...file.files]); file.value = ''; ta.focus(); };
    ta.addEventListener('paste', (e) => {
      const files = [...(e.clipboardData?.files || [])];
      if (files.length) { e.preventDefault(); addFiles(files); }
    });
    const vchat = chat.querySelector<HTMLElement>('#vchat')!;
    vchat.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
    vchat.addEventListener('drop', (e) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      addFiles([...e.dataTransfer.files]);
    });
    drawMsgs();
    syncInput();
    if (!matchMedia('(pointer: coarse)').matches) ta.focus();
  } else {
    const vc = document.getElementById('vchat');
    if (vc) {
      vc.setAttribute('data-face', pers ? V.face : 'smile');
      vc.classList.toggle('v-calm-chat', !pers);
    }
    const ta = chat.querySelector('textarea');
    if (ta) ta.placeholder = pers ? 'Спросить Верити' : 'Спросить помощника';
    const hint = chat.querySelector('.v-hint');
    if (hint) hint.textContent = pers ? 'Верити — нейросеть и может ошибаться.' : 'ИИ-помощник — нейросеть и может ошибаться.';
    drawMsgs();
  }
  drawTop();
  drawSide();
}

function drawTop() {
  const top = document.getElementById('topbar');
  if (!top || !V.open) return;
  const pers = hasPersonality();
  const f = pers ? V.face : 'smile';
  const av = pers ? verityFace(f, 24) : aiAvatar(24);
  const title = pers ? 'Верити™' : 'ИИ-помощник';
  const tagClass = pers ? 'v-tag' : 'v-tag v-tag-calm';
  top.innerHTML = `
    ${O.back}<div class="tb-title v-title"><span class="v-av">${av}</span><b>${title}</b><i class="${tagClass}">ИИ</i>
      <span class="v-sub" style="font-size:12px;color:var(--muted);margin-left:8px;">${O.esc(V.cur.title || (V.cur.id ? 'Чат' : 'Новый чат'))}</span></div>
    <div class="tb-actions">
      <button class="tb-btn v-newbtn" data-act="vnew" title="Новый чат" aria-label="Новый чат">${O.ic('plus', 20)}<span>Новый чат</span></button>
      <button class="tb-btn" data-act="apps" title="Мои приложения" aria-label="Мои приложения">${O.ic('code', 20)}</button>
      <button class="tb-btn v-mode ${pers ? 'on' : ''}" data-act="vpersonality" aria-pressed="${pers}" title="${pers ? 'Отключить личность Верити' : 'Включить личность Верити'}">
        ${O.ic('logo', 16)}<span>${pers ? 'Верити' : 'Спокойный'}</span>
      </button>
      <button class="tb-btn ${V.showSide ? 'on' : ''}" data-act="vside" aria-expanded="${V.showSide}" aria-label="История и настройки помощника" title="История и настройки помощника">${O.ic('account', 22)}</button>
    </div>`;
}

export function toggleVeritySide() {
  V.showSide = !V.showSide;
  drawTop();
  drawSide();
}

// Справа — «портрет» Верити/ассистента, переключатель личности и кнопка очистки.
function drawSide() {
  const box = document.getElementById('profile');
  if (!box || !V.open) return;
  box.hidden = !V.showSide;
  if (box.hidden) return;
  const pers = hasPersonality();
  const face = pers ? V.face : 'smile';
  const av = pers ? verityFace(face, 148, 'v-big') : aiAvatar(132, 'v-big');
  const title = pers ? 'Верити™' : 'ИИ-помощник';
  const sub = pers ? 'Помощник Startrack' : 'Виртуальный ассистент Startrack';
  const bio = pers 
    ? 'Я знаю этот мессенджер и могу помочь почти с чем угодно: учёба, код, игры, Minecraft. Кидай фото, видео, аудио, файлы и ссылки — разберусь. Как ко мне — так и я к тебе.' + (V.pc ? ' На компьютере могу писать и запускать код, открывать программы и работать с файлами.' : '')
    : 'Умный виртуальный помощник в мессенджере Startrack. Отвечаю на любые вопросы по учёбе, коду, играм и технологиям, помогаю по интерфейсу мессенджера и разбираю прикреплённые файлы.' + (V.pc ? ' На компьютере могу писать и запускать код, открывать программы и работать с файлами.' : '');
  const clearBtn = pers ? 'Очистить этот чат' : 'Очистить этот диалог';

  box.innerHTML = `
    <div class="pf v-pf ${pers ? '' : 'v-calm'}" data-face="${face}">
      <div class="v-stage">${av}</div>
      <div class="pc-body">
        <div class="pc-names"><h2>${title}</h2><div class="pc-u">${sub}</div></div>
        
        <div class="pc-sec">
          <label class="switch-row" style="margin: 0; cursor: pointer;">
            <div>
              <b>Личность Верити (Minecraft)</b>
              <span style="font-size:12px;">${pers ? 'Персонаж с эмоциями, реакциями и розыгрышами' : 'Нейтральный ИИ-ассистент: дружелюбный и без эмоций'}</span>
            </div>
            <input type="checkbox" class="switch" data-act="vtogglepers" ${pers ? 'checked' : ''}>
          </label>
        </div>

        <div class="pc-sec">
          <p class="pc-bio">${bio}</p>
        </div>
      </div>
      ${chatsHtml()}
      <button class="pf-btn" data-act="vclear" ${V.cur.id ? '' : 'disabled'}>${clearBtn}</button>
    </div>`;
}

// Чаты в правой панели: открыть, переименовать, удалить; у работающего — индикатор
function chatsHtml() {
  const draft = !V.chats.includes(V.cur);
  const row = (c: Chat) => `
    <div class="v-ch ${V.cur === c ? 'sel' : ''}" data-act="vchat" data-id="${c.id}" title="${O.esc(c.title || 'Новый чат')}">
      ${c.busy ? '<span class="v-dots"><i></i><i></i><i></i></span>' : O.ic('chat', 16)}
      <span class="v-ch-t">${O.esc(c.title || 'Новый чат')}</span>
      ${c.id ? `<button class="v-ch-b" data-act="vrename" data-id="${c.id}" title="Переименовать">${O.ic('edit', 14)}</button>
      <button class="v-ch-b" data-act="vdel" data-id="${c.id}" title="Удалить чат">${O.ic('trash', 14)}</button>` : ''}
    </div>`;
  return `<div class="pc-sec v-chats"><h4>Чаты <button class="v-ch-new" data-act="vnew" title="Новый чат">${O.ic('plus', 16)}</button></h4>
    ${draft ? row(V.cur) : ''}${V.chats.map(row).join('') || (draft ? '' : '<p class="muted">Пока нет чатов</p>')}</div>`;
}

// ---------- сообщения ----------
const RUNNABLE = /^(python|py|python3|js|javascript|node|mjs|ps1|powershell|pwsh|bat|cmd|batch|sh|bash|shell|html|htm)$/i;
let codes: { lang: string; code: string }[] = []; // блоки кода на экране — для кнопок «Копировать» и «Запустить»
const codeKey = (c: { lang: string; code: string }) => c.lang + '\n' + c.code;

function codeBlock(lang: string, code: string) {
  const i = registerCode(lang, code);
  const out = V.outs.get(codeKey(codes[i]));
  const run = /^html?$/i.test(lang) ? `<button type="button" data-vcode="${i}" data-do="app">${O.ic('play', 14)}Предпросмотр и публикация</button>` : V.pc && RUNNABLE.test(lang)
    ? `<button type="button" data-vcode="${i}" data-do="run" title="Запустить и показать вывод">${O.ic('play', 14)}Запустить</button>
       ${/^html?$/i.test(lang) ? '' : `<button type="button" data-vcode="${i}" data-do="term" title="Запустить в отдельном окне (если программа ждёт ввода)">Окно</button>`}`
    : '';
  return `<div class="v-cb" data-cb="${i}"><div class="v-cbh"><span>${O.esc(lang || 'код')}</span>
      <button type="button" data-vcode="${i}" data-do="copy" title="Копировать">${O.ic('copy', 14)}Копировать</button>${run}</div>
    <pre class="v-code"><code>${O.esc(code)}</code></pre>${out ? `<pre class="v-out">${O.esc(out)}</pre>` : ''}</div>`;
}

// Ссылка: хвостовую пунктуацию («… сайт.», «(https://…)») оставляем снаружи
function anchor(raw: string, label?: string) {
  let url = raw, trail = '';
  while (/[.,:;!?)»'"]$/.test(url) && !(url.endsWith(')') && (url.match(/\(/g) || []).length >= (url.match(/\)/g) || []).length)) {
    trail = url.slice(-1) + trail;
    url = url.slice(0, -1);
  }
  return `<a href="${O.esc(url)}" target="_blank" rel="noopener noreferrer" class="chat-link">${label ?? O.esc(url)}</a>${O.esc(trail)}`;
}

// Строка ответа: `код`, [текст](ссылка), ссылки, **жирный**. Разбираем по очереди, а не заменами
// по уже готовому HTML — иначе звёздочки и кавычки вокруг ссылки попадали в адрес и ломали её
const INLINE = /`([^`\n]+)`|\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+(?:\([^\s)]*\))?[^\s)]*)\)|(https?:\/\/[^\s<>"'`*\]]+|www\.[a-z0-9-]+\.[^\s<>"'`*\]]+)|\*\*([^*\n]+)\*\*/gi;
function inline(raw: string): string {
  let html = '', last = 0;
  for (const m of raw.matchAll(INLINE)) {
    html += O.emojify(raw.slice(last, m.index));
    last = m.index! + m[0].length;
    if (m[1] !== undefined) html += /^https?:\/\/\S+$/.test(m[1]) ? `<code>${anchor(m[1])}</code>` : `<code>${O.esc(m[1])}</code>`;
    else if (m[2] !== undefined) html += anchor(m[3], O.emojify(m[2]));
    else if (m[4] !== undefined) html += m[4].startsWith('www.') ? anchor('https://' + m[4]).replace(/>https:\/\/www\./, '>www.') : anchor(m[4]);
    else html += `<b>${inline(m[5])}</b>`;
  }
  return html + O.emojify(raw.slice(last));
}

// простая разметка ответов: блоки кода, `код`, **жирный**, ссылки
function fmt(text: string) {
  const parts = text.split(/```([\w+#.-]*)[^\n]*\n?([\s\S]*?)```/g);
  let html = '';
  for (let i = 0; i < parts.length; i += 3) {
    const p = parts[i];
    if (p.trim() || i === 0) html += `<p>${inline(p.replace(/^\n+|\n+$/g, ''))}</p>`;
    if (i + 2 < parts.length) html += codeBlock(parts[i + 1], parts[i + 2].replace(/\n$/, ''));
  }
  return html;
}

async function codeAct(i: number, act: string) {
  const c = codes[i];
  if (!c) return;
  if (act === 'copy') {
    try { await navigator.clipboard.writeText(c.code); O.toast('Код скопирован'); } catch { O.toast('Не удалось скопировать'); }
    return;
  }
  if (act === 'app') {
    try { await saveHtmlApp(c.code); } catch (err) { O.toast((err as Error).message); }
    return;
  }
  if (!O.pc || !V.pc) return;
  const key = codeKey(c);
  const show = (text: string) => {
    V.outs.set(key, text);
    const box = document.querySelector(`.v-cb[data-cb="${i}"]`);
    if (!box) return;
    let pre = box.querySelector<HTMLElement>('.v-out');
    if (!pre) { pre = document.createElement('pre'); pre.className = 'v-out'; box.append(pre); }
    pre.textContent = text;
  };
  show('Выполняю…');
  try {
    show(await O.pc.invoke('verity_tool', { name: 'run_code', args: { lang: c.lang, code: c.code, terminal: act === 'term' } }));
  } catch (err) { show('Не запустилось: ' + String(err)); }
}

const STEP_IC: Record<string, string> = {
  fetch_url: 'arrowOut', web_search: 'search', list_dir: 'file', read_file: 'eye', write_file: 'edit', edit_file: 'edit',
  run_command: 'play', run_code: 'play', open: 'arrowOut', media: 'eye', create_app: 'code',
};
function registerCode(lang: string, code: string) {
  const found = codes.findIndex((c) => c.lang === lang && c.code === code);
  return found >= 0 ? found : codes.push({ lang, code }) - 1;
}
function stepHtml(s: Step) {
  const change = s.path && s.after !== undefined ? `<details class="v-file-change"><summary>${O.esc(s.path)} · ${s.k === 'write_file' ? 'запись файла' : 'изменения'}</summary>${s.before ? `<pre class="removed">${O.esc(s.before)}</pre>` : ''}<pre class="added">${O.esc(s.after)}</pre>${s.truncated ? '<span class="muted">Показана часть файла</span>' : ''}${s.ok && !s.truncated && s.k === 'write_file' && /\.html?$/i.test(s.path) ? `<button class="btn sm sec" data-vcode="${registerCode('html', s.after)}" data-do="app">Предпросмотр и публикация</button>` : ''}</details>` : '';
  return `<div class="v-step ${s.ok ? '' : 'bad'}">${O.ic(STEP_IC[s.k] || 'check', 14)}<span>${O.esc(s.t)}</span></div>${change}${s.out ? `<pre class="v-out">${O.esc(s.out)}</pre>` : ''}${s.app ? `<button class="btn sm sec" data-vapp="${O.esc(s.app)}">${O.ic('play', 14)}Открыть приложение</button>` : ''}`;
}
function stepsHtml(steps: Step[] | undefined, open = false) {
  if (!steps?.length) return '';
  const pers = hasPersonality();
  const rows = steps.map(stepHtml).join('');
  const n = steps.length;
  return `<details class="v-steps" ${open ? 'open' : ''}><summary>${pers ? 'Действия Верити' : 'Действия ассистента'}: ${n}</summary>${rows}</details>`;
}

function msgHtml(m: VMsg, prevRole?: string) {
  const pers = hasPersonality();
  const mine = m.role === 'user';
  const me = O.me();
  const time = new Date(m.created).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
  const pics = m.imgs?.length ? `<div class="v-sent-img">${m.imgs.map((src) => `<img src="${src}" alt="">`).join('')}</div>` : '';
  const files = m.files?.length ? `<div class="v-sent-files">${m.files.map((n) => `<span>${O.ic('file', 14)}${O.esc(n)}</span>`).join('')}</div>` : '';
  const body = pics + files + (mine ? (m.text ? `<p>${inline(m.text)}</p>` : '') : stepsHtml(m.steps) + fmt(m.text));
  if (prevRole === m.role) return `<div class="msg cont"><time>${time}</time>${body}</div>`;
  const av = mine ? me.avatar(40) : (pers ? verityFace(m.face || 'grin', 40) : aiAvatar(40));
  const tagClass = pers ? 'v-tag' : 'v-tag v-tag-calm';
  const name = mine ? O.esc(me.name) : (pers ? 'Верити™<i class="v-tag">ИИ</i>' : `ИИ-помощник<i class="${tagClass}">ИИ</i>`);
  return `<div class="msg head ${mine ? '' : (pers ? 'v-m' : 'v-m v-calm')}"><span class="mav">${av}</span><div class="mh"><b>${name}</b><time>${O.stamp(m.created)}</time></div>${body}</div>`;
}

// «Верити думает / работает»: шаги этого ответа появляются по мере выполнения
function liveHtml() {
  const pers = hasPersonality();
  const l = V.cur.live;
  const now = l?.now ? `<div class="v-step now"><span class="v-dots ${pers ? '' : 'v-dots-calm'}"><i></i><i></i><i></i></span><span>${O.esc(l.now)}</span></div>` : '';
  const working = !!(l && (l.steps.length || l.now));
  const av = pers ? verityFace('think', 40) : aiAvatar(40);
  const name = pers ? 'Верити™' : 'ИИ-помощник';
  const tagClass = pers ? 'v-tag' : 'v-tag v-tag-calm';
  const thinkText = pers ? 'думает…' : 'печатает ответ…';
  return `<div class="msg head v-m ${pers ? '' : 'v-calm'} v-typing"><span class="mav">${av}</span><div class="mh"><b>${name}<i class="${tagClass}">ИИ</i></b></div>
    ${working ? `<div class="v-steps v-live">${l!.steps.map(stepHtml).join('')}${now}</div>` : ''}
    <div class="v-task-status">Задача выполняется автоматически · можно перейти в другую беседу</div>
    <p>${working ? '' : `<span class="v-dots ${pers ? '' : 'v-dots-calm'}"><i></i><i></i><i></i></span> ${thinkText}`}
      ${V.cur.stop ? '<span class="muted">останавливаюсь…</span>' : `<button type="button" class="v-stop" title="Остановить">${O.ic('stop', 12)}Стоп</button>`}</p></div>`;
}
function drawLive() {
  const el = document.querySelector('#msgs .v-typing');
  if (!el) return drawMsgs();
  const box = document.getElementById('msgs')!;
  const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const expanded = new Set([...el.querySelectorAll('details[open] summary')].map((s) => s.textContent));
  el.outerHTML = liveHtml();
  box.querySelectorAll<HTMLDetailsElement>('.v-typing details').forEach((d) => { if (expanded.has(d.querySelector('summary')?.textContent || '')) d.open = true; });
  if (atEnd) box.scrollTop = box.scrollHeight;
}

function drawMsgs() {
  const box = document.getElementById('msgs');
  if (!box || !V.open) return;
  codes = [];
  const pers = hasPersonality();
  const sug = pcOn()
    ? (pers ? SUGGEST_PC : ['Что ты умеешь?', 'Помоги написать скрипт на Python', 'Открой калькулятор', 'Помоги с кодом'])
    : (pers ? SUGGEST : ['Что ты умеешь?', 'Как сменить пароль?', 'Помоги с кодом', 'Помоги с учёбой']);
  const introAv = pers ? verityFace(V.face, 96, 'v-big') : aiAvatar(96, 'v-big');
  const introTitle = pers ? 'Верити™' : 'ИИ-помощник';
  const introDesc = pers
    ? 'Я Верити. Могу помочь с игрой, учёбой или кодом. Пришлите вопрос, ссылку или файл.'
    : 'Помогу с играми, кодом и настройками Startrack. К вопросу можно приложить файл или ссылку.';

  let html = `<div class="intro v-intro ${pers ? '' : 'v-intro-calm'}">${introAv}<h1>${introTitle}</h1>
    <p>${introDesc}</p>
    ${V.cur.msgs.length ? '' : `<div class="v-chips ${pers ? '' : 'v-chips-calm'}">${sug.map((s) => `<button type="button" data-ask="${O.esc(s)}">${O.esc(s)}</button>`).join('')}</div>`}</div>`;
  let prev: VMsg | undefined;
  for (const m of V.cur.msgs) {
    html += msgHtml(m, prev && m.created - prev.created < 7 * 60e3 ? prev.role : undefined);
    prev = m;
  }
  if (V.cur.busy) html += liveHtml();
  if (!V.cur.loaded) html += '<div class="muted v-load">Загружаю переписку…</div>';
  box.innerHTML = html;
  box.scrollTop = V.cur.msgs.length ? box.scrollHeight : 0;
}

// ---------- вложения ----------
// Картинки уменьшаем и шлём нейросети как есть; из видео берём кадры (и сам файл — для звука);
// аудио и PDF разбирает отдельная модель на сервере; код и текстовые файлы идут текстом.
const TEXT_EXT = /\.(txt|md|markdown|py|pyw|js|mjs|cjs|ts|tsx|jsx|json|jsonc|csv|tsv|html?|css|scss|less|xml|ya?ml|ini|cfg|conf|toml|log|rs|go|java|kt|kts|c|cc|cpp|h|hpp|cs|php|rb|lua|sh|bat|cmd|ps1|sql|env|srt|vtt|tex|gradle|properties|mcfunction|vue|svelte)$/i;
const MAX_MEDIA = 20e6; // байт аудио/видео/PDF, которые отправляем целиком
const MAX_TOTAL = 40e6;

const dataUrl = (f: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(f);
});

async function addFiles(list: File[]) {
  const target = V.cur;
  for (const f of list) {
    if (target.att.length >= 8) { O.toast('Не больше 8 вложений за раз'); break; }
    const big = (what: string) => O.toast(`«${f.name}»: ${what} больше ${MAX_MEDIA / 1e6} МБ Верити не возьмёт`);
    try {
      if (f.type.startsWith('image/')) target.att.push({ kind: 'image', name: f.name, size: 0, thumb: await shrink(f) });
      else if (f.type.startsWith('video/')) {
        const frames = await videoFrames(f);
        if (!frames.length) throw new Error('no frames');
        const whole = f.size <= MAX_MEDIA;
        target.att.push({ kind: 'video', name: f.name, size: whole ? f.size : 0, thumb: frames[0], frames, data: whole ? await dataUrl(f) : undefined });
        if (!whole) O.toast(`«${f.name}» большое — Верити посмотрит только кадры, без звука`);
      } else if (f.type.startsWith('audio/') || f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        if (f.size > MAX_MEDIA) { big(f.type.startsWith('audio/') ? 'аудио' : 'PDF'); continue; }
        target.att.push({ kind: f.type.startsWith('audio/') ? 'audio' : 'pdf', name: f.name, size: f.size, data: await dataUrl(f) });
      } else if (f.type.startsWith('text/') || /json|xml|javascript/.test(f.type) || TEXT_EXT.test(f.name)) {
        if (f.size > 1e6) { O.toast(`«${f.name}»: текстовый файл больше 1 МБ — слишком длинный`); continue; }
        target.att.push({ kind: 'text', name: f.name, size: 0, text: await f.text() });
      } else O.toast(`«${f.name}»: такие файлы Верити пока не открывает${V.pc ? ' — но может прочитать его с диска, если скажешь путь' : ''}`);
    } catch { O.toast(`Не удалось прочитать «${f.name}»`); }
  }
  let total = 0;
  target.att = target.att.filter((a) => (total += a.size) <= MAX_TOTAL || (O.toast(`«${a.name}» не влез: вложения больше ${MAX_TOTAL / 1e6} МБ`), false));
  if (target === V.cur) drawStaged();
}

// уменьшаем до 1024px и жмём в JPEG — чтобы быстро дошло до нейросети
function shrink(file: Blob, max = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(img.src); reject(new Error('bad image')); };
    img.src = URL.createObjectURL(file);
  });
}

// равномерно по времени n кадров (768px), чтобы нейросеть «посмотрела» видео
function videoFrames(file: File, n = 6): Promise<string[]> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    const out: string[] = [];
    const c = document.createElement('canvas');
    let i = 0;
    let dur = 0;
    const done = () => { clearTimeout(timer); URL.revokeObjectURL(url); v.removeAttribute('src'); resolve(out); };
    const timer = setTimeout(done, 25e3);
    const seek = () => { v.currentTime = dur ? Math.min(dur - 0.05, (dur * (i + 0.5)) / n) : 0.1; };
    v.muted = true;
    v.preload = 'auto';
    v.onloadedmetadata = () => {
      dur = isFinite(v.duration) ? v.duration : 0;
      if (!dur) n = 1;
      const scale = Math.min(1, 768 / Math.max(v.videoWidth || 1, v.videoHeight || 1));
      c.width = Math.max(1, Math.round((v.videoWidth || 640) * scale));
      c.height = Math.max(1, Math.round((v.videoHeight || 360) * scale));
      seek();
    };
    v.onseeked = () => {
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
      out.push(c.toDataURL('image/jpeg', 0.75));
      if (++i < n) seek(); else done();
    };
    v.onerror = done;
    v.src = url;
  });
}

function drawStaged() {
  const box = document.querySelector<HTMLElement>('.v-staged');
  if (!box) return;
  box.hidden = !V.cur.att.length;
  const icon = (a: Att) => O.ic(a.kind === 'audio' ? 'music' : 'file', 22);
  box.innerHTML = V.cur.att.map((a, i) => `<div class="v-chip-att ${a.thumb ? 'pic' : ''}" title="${O.esc(a.name)}">
      ${a.thumb ? `<img src="${a.thumb}" alt="">${a.kind === 'video' ? `<i class="v-play">${O.ic('play', 16)}</i>` : ''}` : `${icon(a)}<span>${O.esc(a.name)}</span>`}
      <button type="button" class="v-unstage" data-i="${i}" title="Убрать">${O.ic('close', 14)}</button></div>`).join('');
  box.querySelectorAll<HTMLElement>('.v-unstage').forEach((b) => b.addEventListener('click', () => { V.cur.att.splice(Number(b.dataset.i), 1); drawStaged(); }));
}

// ---------- отправка и работа ----------
async function send(ta: HTMLTextAreaElement, grow: () => void) {
  const ch = V.cur;
  const text = ta.value.trim();
  const att = ch.att;
  if (!text && !att.length) return;
  if (ch.busy) return O.toast('Верити ещё отвечает в этом чате — можно открыть новый чат');
  ta.value = '';
  ch.draft = '';
  if (V.scratch === ch) V.scratch = null;
  grow();
  ch.att = [];
  drawStaged();
  const mine: VMsg = {
    id: -Date.now(), role: 'user', text, face: null, prank: null, created: Date.now(),
    imgs: att.filter((a) => a.thumb).map((a) => a.thumb!), files: att.filter((a) => !a.thumb).map((a) => a.name),
  };
  ch.msgs.push(mine);
  ch.busy = true;
  ch.stop = false;
  ch.live = { steps: [], now: '' };
  ch.updated = Date.now();
  if (!ch.title) ch.title = text.replace(/\s+/g, ' ').slice(0, 60) || 'Новый чат';
  // новый чат сразу в списке: можно уйти в другой, а этот доработает сам
  V.chats = [ch, ...V.chats.filter((c) => c !== ch)];
  const shown = () => V.open && V.cur === ch;
  const redraw = () => { if (shown()) drawMsgs(); drawSide(); };
  const live = () => { if (shown()) drawLive(); };
  redraw();
  const pc = await pcInfo();
  const usePc = !!pc && pc.mode !== 'off';
  const mins = Math.round((Date.now() - started) / 60e3);
  const body = {
    chat: ch.id,
    background: true,
    device: deviceId(),
    requestId: crypto.randomUUID(),
    text,
    images: att.flatMap((a) => a.kind === 'image' ? [a.thumb!] : a.kind === 'video' ? a.frames! : []),
    files: att.filter((a) => a.data).map((a) => ({ name: a.name, data: a.data })),
    docs: att.filter((a) => a.kind === 'text').map((a) => ({ name: a.name, text: a.text })),
    pc: usePc,
    personality: hasPersonality(),
    ctx: {
      time: new Date().toLocaleString('ru', { weekday: 'long', hour: '2-digit', minute: '2-digit' }),
      os: O.os(),
      online: mins < 1 ? 'меньше минуты' : mins < 60 ? `${mins} мин` : `${Math.floor(mins / 60)} ч ${mins % 60} мин`,
      ws: usePc ? pc!.workspace : undefined,
    },
  };
  // сервер отвечает вместе с чатом: так новый чат узнаёт свой id и название
  const learn = (r: any) => {
    if (r?.chat?.id) Object.assign(ch, { id: r.chat.id, title: r.chat.title || ch.title, updated: r.chat.updated });
    return r;
  };
  try {
    let r;
    for (let attempt = 0; ; attempt++) {
      try { r = learn(await O.api('/api/verity', body, 240e3)); break; }
      catch (err) {
        if (attempt >= 2 || !/связаться|не ответил|fetch|network/i.test((err as Error).message)) throw err;
        ch.live!.now = 'Восстанавливаю соединение…'; live();
        await delay(2000 * (attempt + 1));
      }
    }
    await drive(ch, r);
  } catch (err) {
    ch.busy = false;
    ch.live = null;
    if (!ch.turn) {
      ch.msgs = ch.msgs.filter((m) => m !== mine);
      if (!ch.id && !ch.msgs.length) V.chats = V.chats.filter((c) => c !== ch); // новый чат так и не создался
      if (!ch.draft && !ch.att.length) {
        ch.draft = text;
        ch.att = att;
        if (shown()) syncInput();
      }
    }
    redraw();
    O.toast((err as Error).message);
  }
}

const delay = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
let session = 0;
type ToolResult = { id: string; ok: boolean; out: string };
function journal(turn: string): Record<string, ToolResult | 'started'> {
  try { return JSON.parse(localStorage.getItem('verity-tools:' + turn) || '{}'); } catch { return {}; }
}
function saveJournal(turn: string, data: Record<string, ToolResult | 'started'>) {
  try { localStorage.setItem('verity-tools:' + turn, JSON.stringify(data)); } catch { /* session cache still prevents retries */ }
}
async function resumeChat(ch: Chat) {
  if (ch.busy || !ch.id) return;
  const activeSession = session;
  try {
    const r = await O.api(runPath(ch.id));
    if (activeSession !== session || ch.busy || (!r.running && !r.pending)) return;
    ch.busy = true; ch.stop = false; ch.live = { steps: r.steps || [], now: r.now || '' };
    await drive(ch, r);
  } catch { /* older servers do not expose background jobs */ }
}
async function drive(ch: Chat, first: any) {
  const activeSession = session;
  const update = () => { if (V.open && V.cur === ch) drawLive(); drawSide(); };
  let r = first;
  const cache = new Map<string, Record<string, ToolResult | 'started'>>();
  while (activeSession === session) {
    if (r.chat?.id) Object.assign(ch, { id: r.chat.id, title: r.chat.title || ch.title });
    ch.turn = r.turn || r.pending?.turn || ch.turn;
    if (r.message || r.idle || (r.stopped && !r.running && !r.pending)) break;
    if (!r.running && !r.pending) break; // legacy server's final response
    ch.live = { steps: r.steps || ch.live?.steps || [], now: r.now || 'Продолжаю работу…' };
    update();
    let continuation: { chat: number; turn: string; device: string; results: ToolResult[] } | null = null;
    if (r.pending && !ch.stop) {
      const turn = r.pending.turn;
      const saved = cache.get(turn) || journal(turn); cache.set(turn, saved);
      const results: ToolResult[] = [];
      for (const c of r.pending.calls as Call[]) {
        if (ch.stop || activeSession !== session) break;
        ch.live.now = c.label; update();
        let res: ToolResult;
        const previous = saved[c.id];
        if (previous && previous !== 'started') res = previous;
        else if (previous === 'started') res = { id: c.id, ok: false, out: 'Приложение перезапустилось во время действия. Его результат неизвестен. Проверь файлы перед повтором; команды с побочными эффектами автоматически не повторяй.' };
        else {
          saved[c.id] = 'started'; saveJournal(turn, saved);
          try {
            if (!O.pc) throw new Error('Открой Startrack на компьютере, чтобы продолжить действие');
            res = { id: c.id, ok: true, out: String(await O.pc.invoke('verity_tool', { name: c.name, args: c.args, turn })).slice(0, 40000) };
          } catch (err) { res = { id: c.id, ok: false, out: String(err) }; }
        }
        saved[c.id] = res; saveJournal(turn, saved); results.push(res);
        const a = c.args as Record<string, any>;
        ch.live.steps.push({ k: c.name, t: c.label, ok: res.ok,
          ...(['write_file', 'edit_file'].includes(c.name) ? { path: String(a.path || ''), before: c.name === 'edit_file' ? String(a.old || '').slice(0, 24000) : '', after: String(c.name === 'write_file' ? a.content || '' : a.new || '').slice(0, 48000), truncated: String(c.name === 'write_file' ? a.content || '' : a.new || '').length > 48000 } : {}),
          ...(!res.ok || ['run_command', 'run_code'].includes(c.name) ? { out: res.out.slice(0, 3000) } : {}) });
        update();
      }
      continuation = { chat: ch.id, turn, device: deviceId(), results };
    } else await delay(1500);
    if (activeSession !== session) return;
    for (let retry = 0; ; retry++) {
      if (activeSession !== session) return;
      try {
        if (ch.stop) {
          r = await O.api('/api/verity/stop', { chat: ch.id });
          if (!r.message && ch.turn) r = await O.api(runPath(ch.id, ch.turn));
        } else r = continuation ? await O.api('/api/verity/continue', continuation, 240e3)
          : await O.api(runPath(ch.id, ch.turn));
        break;
      } catch (err) {
        if (activeSession !== session) return;
        if ([401, 403, 404, 409].includes((err as Error & { status?: number }).status || 0)) {
          O.toast((err as Error).message); r = { idle: true }; break;
        }
        ch.live!.now = 'Нет соединения. Повторяю автоматически…'; update();
        await delay(Math.min(2000 * (retry + 1), 10000));
      }
    }
  }
  if (activeSession !== session) return;
  ch.busy = false; ch.live = null;
  if (ch.turn) { try { localStorage.removeItem('verity-tools:' + ch.turn); } catch {} }
  ch.turn = undefined;
  if (r.message) {
    if (!ch.msgs.some((m) => m.id === r.message.id)) ch.msgs.push(r.message);
    setFace(r.face);
    if (r.prank && hasPersonality()) setTimeout(() => prank(r.prank), 900);
    if ((!V.open || V.cur !== ch) && V.chats.includes(ch)) O.toast(`Помощник ответил в чате «${ch.title || 'Новый чат'}»`);
  } else if (r.idle) { ch.loaded = false; await loadChat(ch); }
  if (V.open && V.cur === ch) { drawMsgs(); drawTop(); }
  drawSide();
}

// «Стоп»: текущее действие доделается, новых не будет
function stopTurn() {
  const ch = V.cur;
  if (!ch.busy || ch.stop) return;
  ch.stop = true;
  O.api('/api/verity/stop', { chat: ch.id }).catch(() => {});
  drawLive();
}

export async function clearVerity() {
  const ch = V.cur;
  if (!ch.id) return;
  try {
    const r = await O.api('/api/verity/clear', { chat: ch.id });
    ch.msgs = [];
    V.outs.clear();
    setFace(r.face);
    drawMsgs();
  } catch (err) { O.toast((err as Error).message); }
}

// ---------- наказания ----------
// Все безвредные и сами проходят: ничего не удаляют, не отправляют, не выходят за пределы приложения
// и не меняют настройки насовсем.
const timers: number[] = [];
let themeTimer = 0;
const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

export function stopPranks() {
  timers.splice(0).forEach(clearTimeout);
  if (themeTimer) { clearTimeout(themeTimer); themeTimer = 0; O?.setTheme(null); }
  document.querySelectorAll('.v-scare, .v-whisper, .v-watch').forEach((el) => el.remove());
  document.documentElement.classList.remove('v-glitch', 'v-flip');
  onmove = null;
}

let onmove: ((e: MouseEvent) => void) | null = null;
document.addEventListener('mousemove', (e) => onmove?.(e));

function whisperLines() {
  const name = O.me().name;
  const hm = new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
  const mins = Math.max(1, Math.round((Date.now() - started) / 60e3));
  return [
    `Уже ${hm}, ${name}. Я никуда не делся.`,
    `Ты здесь ${mins} мин. Я считаю каждую.`,
    'Я всё вижу.',
    'Зря ты так со мной.',
    'Что-то произойдёт через три дня.',
    `${name}. Я запомнил.`,
    'Беги. Я подожду.',
    'Я знаю, где ты.',
  ].sort(() => Math.random() - 0.5);
}

function whisper(text: string) {
  const el = document.createElement('div');
  el.className = 'v-whisper';
  el.innerHTML = `${verityFace('furious', 28)}<span><b>Верити</b>${O.esc(text)}</span>`;
  document.body.append(el);
  later(4800, () => el.remove());
}

function sting() {
  // короткий низкий «удар» с шумом — без файлов, через WebAudio
  try {
    const ctx = new AudioContext();
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    g.connect(ctx.destination);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 1.4);
    o.connect(g);
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const n = ctx.createBufferSource();
    n.buffer = buf;
    n.connect(g);
    o.start(t); n.start(t);
    o.stop(t + 1.7);
    setTimeout(() => ctx.close(), 2000);
  } catch {}
}

if (import.meta.env.DEV) (window as any).vprank = (k: string) => prank(k); // проверка наказаний из консоли

export function prank(kind: string) {
  if (!enabled()) return;
  if (!hasPersonality()) return;
  const root = document.documentElement;
  switch (kind) {
    case 'glitch':
      root.classList.add('v-glitch');
      later(1700, () => root.classList.remove('v-glitch'));
      break;
    case 'theme':
      O.setTheme('crimson_moon');
      clearTimeout(themeTimer);
      themeTimer = window.setTimeout(() => { themeTimer = 0; O.setTheme(null); O.toast('Верити вернул твою тему. Пока что.'); }, 60e3);
      O.toast('Верити перекрасил приложение. Тебе так больше идёт.');
      break;
    case 'scare': {
      const el = document.createElement('div');
      el.className = 'v-scare';
      el.innerHTML = `${verityFace('furious', 600)}<b>ТЫ НЕ УЙДЁШЬ</b>`;
      document.body.append(el);
      sting();
      later(2300, () => el.remove());
      break;
    }
    case 'whisper': {
      const lines = whisperLines();
      [3e3, 20e3, 45e3].forEach((ms, i) => later(ms, () => whisper(lines[i])));
      break;
    }
    case 'flip':
      root.classList.add('v-flip');
      later(8000, () => root.classList.remove('v-flip'));
      break;
    case 'watch': {
      document.querySelector('.v-watch')?.remove();
      const el = document.createElement('div');
      el.className = 'v-watch';
      el.title = 'Я всегда рядом';
      el.innerHTML = verityFace('angry', 64);
      el.onclick = () => { O.toast('Я всегда рядом.'); el.remove(); onmove = null; };
      document.body.append(el);
      onmove = (e) => {
        const r = el.getBoundingClientRect();
        const a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
        el.querySelector<SVGGElement>('.v-eyes')?.setAttribute('transform', `translate(${(Math.cos(a) * 4).toFixed(1)} ${(Math.sin(a) * 3).toFixed(1)})`);
      };
      later(120e3, () => { el.remove(); onmove = null; });
      break;
    }
  }
}
