import './threads-polls.css';
import { ic } from './icons';

export interface ThreadMessage {
  id: string | number;
  threadId?: string;
  sender: string | number;
  senderName?: string;
  sname?: string;
  text: string;
  created: number;
}

export interface Thread {
  id: string;
  messageId: string | number;
  title: string;
  group?: string | number | null;
  channel?: string | number | null;
  creator?: string | number;
  archived?: boolean;
  messageCount?: number;
  count?: number;
  created?: number;
  updated?: number;
  lastMessageAt?: number;
  parentMessage?: {
    id: string | number;
    sender: string | number;
    senderName?: string;
    sname?: string;
    text: string;
    created?: number;
  } | null;
}

export interface PollOption {
  id: string | number;
  text: string;
  votes?: number;
  count?: number;
  percent?: number;
  voters?: Array<string | number>;
  voterIds?: Array<string | number>;
  users?: Array<string | number>;
  voted?: boolean;
}

export interface Poll {
  id: string;
  question: string;
  options: PollOption[];
  multi?: boolean;
  creator?: string | number;
  author?: string | number;
  sender?: string | number;
  created?: number;
  expiresAt?: number | null;
  expires_at?: number | null;
  closed?: boolean;
  ended?: boolean;
  totalVotes?: number;
  totalVoters?: number;
  myVotes?: Array<string | number>;
  peer?: string | number | null;
  group?: string | number | null;
  channel?: string | number | null;
  messageId?: string | number | null;
}

export interface ParentMessageLookup {
  id: string | number;
  sender: string | number;
  text: string;
  created?: number;
  sname?: string;
  group?: string | number;
  channel?: string | number;
}

export interface ThreadsPollsOpts {
  api: (path: string, body?: unknown) => Promise<any>;
  me: () => string | number;
  name: (id: string | number) => string;
  avatar?: (id: string | number, size?: number) => string;
  esc?: (s: string) => string;
  formatText?: (text: string) => string;
  toast?: (msg: string) => void;
  getMessage?: (msgId: string) => ParentMessageLookup | null | undefined;
  onThreadUpdate?: (thread: Thread) => void;
  onPollCreated?: (poll: Poll) => void;
  onPollUpdate?: (poll: Poll) => void;
  enterSends?: () => boolean;
  canWrite?: () => boolean;
  canArchive?: (thread: Thread) => boolean;
  onRerender?: () => void;
}

export interface OpenThreadOpts {
  threadId?: string;
  messageId?: string;
  title?: string;
}

export interface ThreadTarget {
  group?: string;
  channel?: string;
}

export interface PollTarget {
  peer?: string;
  group?: string;
  channel?: string;
}

export interface ThreadsPollsApi {
  renderThreadBadge: (msgId: string, threadCount: number, threadId?: string) => string;
  openThread: (opts: OpenThreadOpts) => Promise<void>;
  closeThread: () => void;
  refreshPermissions: () => void;
  openThreadsList: (target: ThreadTarget, anchorEl?: HTMLElement | null) => Promise<void>;
  closeThreadsList: () => void;
  openPollComposer: (target: PollTarget) => void;
  renderPollCard: (poll: Poll, me: string) => string;
  handleWs: (ev: any) => boolean;
  destroy: () => void;
}

const IC_THREAD = ic('thread', 16);
const IC_CLOSE = ic('close', 18);
const IC_ARCHIVE = ic('archive', 16);
const IC_SEND = ic('send', 16);
const IC_POLL = ic('poll', 18);
const IC_CHECK = ic('check', 12);
const IC_PLUS = ic('plus', 14);
const IC_TRASH = ic('trash', 15);

const POLL_DURATIONS: Array<{ label: string; sec: number }> = [
  { label: '1 час', sec: 3600 },
  { label: '4 часа', sec: 14400 },
  { label: '24 часа', sec: 86400 },
  { label: '3 дня', sec: 259200 },
  { label: '7 дней', sec: 604800 },
  { label: 'Без срока', sec: 0 },
];

const AV_COLORS = ['#5865f2', '#23a55a', '#f0b232', '#eb459e', '#00a8fc', '#9b59b6', '#e67e22'];

function defaultEsc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashColor(id: string | number): string {
  const s = String(id);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return AV_COLORS[Math.abs(h) % AV_COLORS.length];
}

function formatTime(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
    ' ' +
    d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const plurals = new Intl.PluralRules('ru');
function countLabel(n: number, one: string, few: string, many: string) {
  const form = plurals.select(n);
  return `${n} ${form === 'one' ? one : form === 'few' ? few : many}`;
}
const replyCount = (n: number) => countLabel(n, 'ответ', 'ответа', 'ответов');
const voteCount = (n: number) => countLabel(n, 'голос', 'голоса', 'голосов');

function formatRelative(ts?: number): string {
  if (!ts) return '';
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин. назад`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} ч. назад`;
  const days = Math.floor(hr / 24);
  return `${days} дн. назад`;
}

function formatRemaining(expiresAt?: number | null): string {
  if (!expiresAt) return 'Без срока';
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'Опрос завершён';
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Осталось меньше минуты';
  if (mins < 60) return `Осталось ${mins} мин.`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Осталось ${hrs} ч.`;
  const days = Math.floor(hrs / 24);
  return `Осталось ${days} дн.`;
}

function pollVoters(opt: PollOption): string[] {
  const raw = opt.voterIds ?? opt.voters ?? opt.users ?? [];
  return raw.map((v) => String(v));
}

function pollOptionVoted(poll: Poll, opt: PollOption, meStr: string): boolean {
  if (Array.isArray(opt.voterIds)) return opt.voterIds.some((v) => String(v) === meStr);
  if (typeof opt.voted === 'boolean') return opt.voted;
  if (Array.isArray(poll.myVotes) && poll.myVotes.some((id) => String(id) === String(opt.id))) return true;
  return pollVoters(opt).includes(meStr);
}

function pollOptionVotes(opt: PollOption): number {
  if (typeof opt.votes === 'number') return opt.votes;
  if (typeof opt.count === 'number') return opt.count;
  return pollVoters(opt).length;
}

function pollIsEnded(poll: Poll): boolean {
  if (poll.closed || poll.ended) return true;
  const exp = poll.expiresAt ?? poll.expires_at ?? null;
  return exp != null && exp > 0 && exp <= Date.now();
}

function pollAuthorId(poll: Poll): string {
  const id = poll.creator ?? poll.author ?? poll.sender;
  return id != null ? String(id) : '';
}

function threadCountOf(t: Thread): number {
  return typeof t.messageCount === 'number'
    ? t.messageCount
    : typeof t.count === 'number'
      ? t.count
      : 0;
}

export function initThreadsPolls(opts: ThreadsPollsOpts): ThreadsPollsApi {
  const esc = opts.esc ?? defaultEsc;
  const toast = opts.toast ?? (() => {});
  const formatText = opts.formatText ?? ((t: string) => esc(t));

  // State caches
  const threadsById = new Map<string, Thread>();
  const threadsByMsgId = new Map<string, Thread>();
  const pollsById = new Map<string, Poll>();
  // Key drafts by parent message, including replies written before the thread exists.
  const replyDrafts = new Map<string, string>();

  // Active UI handles
  let drawerBackdrop: HTMLElement | null = null;
  let activeThread: Thread | null = null;
  let activeDraftMsgId: string | null = null;
  let activeMessages: ThreadMessage[] = [];
  let activeKeyHandler: ((e: KeyboardEvent) => void) | null = null;

  let listPopover: HTMLElement | null = null;
  let listCleanup: (() => void) | null = null;
  let listTarget: ThreadTarget | null = null;
  let listTab: 'active' | 'archived' = 'active';
  let listCache: Thread[] = [];

  let pollModalBackdrop: HTMLElement | null = null;
  let pollKeyHandler: ((e: KeyboardEvent) => void) | null = null;

  function cacheThread(t: Thread) {
    threadsById.set(String(t.id), t);
    if (t.messageId != null) {
      threadsByMsgId.set(String(t.messageId), t);
    }
  }

  function avatarMarkup(uid: string | number, fallbackName?: string): string {
    if (opts.avatar) return opts.avatar(uid, 32);
    const label = opts.name(uid) || fallbackName || '?';
    const initial = label.trim().charAt(0).toUpperCase() || '?';
    return `<span class="tp-tmsg-av" style="background:${hashColor(uid)}">${esc(initial)}</span>`;
  }

  // ---------- 1. Thread Badge ----------
  function renderThreadBadge(msgId: string, threadCount: number, threadId?: string): string {
    const cached = (threadId ? threadsById.get(String(threadId)) : undefined) ?? threadsByMsgId.get(String(msgId));
    const count = Math.max(threadCount || 0, cached ? threadCountOf(cached) : 0);
    const tid = threadId ?? cached?.id ?? '';
    if (count <= 0 && !tid) return '';
    const replyLabel = replyCount(count);
    const titleHint = cached?.title ? ` · ${esc(cached.title)}` : '';
    return `<button type="button" class="tp-thread-badge" data-tp-open-thread="1" data-tp-msg-id="${esc(String(msgId))}"${tid ? ` data-tp-thread-id="${esc(String(tid))}"` : ''}>
      <span class="tp-thread-badge-ic">${IC_THREAD}</span>
      <span class="tp-thread-badge-count">${esc(replyLabel)}</span>
      <span class="tp-thread-badge-sep">·</span>
      <span class="tp-thread-badge-cta">Ветка${titleHint} ›</span>
    </button>`;
  }

  function patchThreadBadgeInDom(t: Thread) {
    const count = threadCountOf(t);
    const replyLabel = replyCount(count);
    const sel = `.tp-thread-badge[data-tp-thread-id="${CSS.escape(String(t.id))}"], .tp-thread-badge[data-tp-msg-id="${CSS.escape(String(t.messageId))}"]`;
    document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
      el.dataset.tpThreadId = String(t.id);
      const cntEl = el.querySelector('.tp-thread-badge-count');
      if (cntEl) cntEl.textContent = replyLabel;
    });
  }

  // ---------- 2. Thread Slide-Over Drawer ----------
  function closeThread() {
    if (activeKeyHandler) {
      document.removeEventListener('keydown', activeKeyHandler);
      activeKeyHandler = null;
    }
    drawerBackdrop?.remove();
    drawerBackdrop = null;
    activeThread = null;
    activeDraftMsgId = null;
    activeMessages = [];
  }

  function renderThreadMessagesHtml(): string {
    if (!activeMessages.length) {
      return `<div class="tp-thread-empty">
        <div class="tp-thread-empty-ic">${IC_THREAD}</div>
        <div><b>Ответов пока нет</b></div>
        <div>Напишите первый ответ.</div>
      </div>`;
    }
    return activeMessages
      .map((m) => {
        const displayName = opts.name(m.sender) || m.senderName || m.sname || 'Участник';
        return `<div class="tp-tmsg" data-tp-tmsg-id="${esc(String(m.id))}">
          ${avatarMarkup(m.sender, displayName)}
          <div class="tp-tmsg-body">
            <div class="tp-tmsg-head">
              <b>${esc(displayName)}</b>
              <time>${esc(formatTime(m.created))}</time>
            </div>
            <p class="tp-tmsg-text">${formatText(m.text)}</p>
          </div>
        </div>`;
      })
      .join('');
  }

  function refreshPermissions() {
    if (!drawerBackdrop) return;
    const canWrite = opts.canWrite?.() ?? true;
    const form = drawerBackdrop.querySelector<HTMLFormElement>('[data-tp-reply-form]');
    if (form) form.hidden = !canWrite;
    const notice = drawerBackdrop.querySelector<HTMLElement>('[data-tp-readonly]');
    if (notice) notice.hidden = canWrite;
    const canArchive = !!activeThread && (opts.canArchive?.(activeThread) ?? true);
    drawerBackdrop.querySelectorAll<HTMLButtonElement>('[data-tp-archive]').forEach(button => button.hidden = !canArchive);
  }

  function renderDrawerBody(initialTitle?: string) {
    if (!drawerBackdrop) return;
    const drawer = drawerBackdrop.querySelector<HTMLElement>('.tp-drawer');
    if (!drawer) return;

    const t = activeThread;
    const isDraft = !t && !!activeDraftMsgId;
    const archived = !!t?.archived;
    const msgIdStr = t ? String(t.messageId) : activeDraftMsgId ?? '';
    const parent = t?.parentMessage ?? (msgIdStr ? opts.getMessage?.(msgIdStr) : null);

    const parentName = parent
      ? opts.name(parent.sender) || (parent as { senderName?: string }).senderName || parent.sname || 'Участник'
      : '';

    const defaultTitle =
      initialTitle?.trim() ||
      (parent?.text ? parent.text.trim().slice(0, 60) : 'Новая ветка');

    drawer.innerHTML = `
      <header class="tp-drawer-head">
        <span class="tp-drawer-head-ic">${IC_THREAD}</span>
        <div class="tp-drawer-title-wrap">
          <h3 class="tp-drawer-title" title="${esc(t ? t.title : 'Создать ветку')}">${esc(t ? t.title : 'Создать ветку')}</h3>
          ${archived ? '<span class="tp-badge archived">В архиве</span>' : ''}
        </div>
        <div class="tp-drawer-actions">
          ${
            t
              ? `<button type="button" class="ibtn" data-tp-archive title="${archived ? 'Вернуть из архива' : 'Перенести в архив'}" aria-label="${archived ? 'Вернуть из архива' : 'Перенести в архив'}">${IC_ARCHIVE}</button>`
              : ''
          }
          <button type="button" class="ibtn" data-tp-close-drawer title="Закрыть" aria-label="Закрыть">${IC_CLOSE}</button>
        </div>
      </header>

      ${
        parent
          ? `<div class="tp-parent-card">
              <div class="tp-parent-meta">
                <b>${esc(parentName)}</b>
                ${parent.created ? `<span>${esc(formatTime(parent.created))}</span>` : ''}
              </div>
              <p class="tp-parent-text">${formatText(parent.text || '')}</p>
            </div>`
          : ''
      }

      ${
        isDraft
          ? `<div class="tp-create-bar">
              <label for="tp-new-title">Название ветки</label>
              <input id="tp-new-title" type="text" maxlength="100" value="${esc(defaultTitle)}" placeholder="Название ветки…" />
            </div>`
          : ''
      }

      <div class="tp-thread-msgs" id="tp-thread-msgs">
        ${isDraft ? `<div class="tp-thread-empty"><div class="tp-thread-empty-ic">${IC_THREAD}</div><div>Ветка появится после первого ответа.</div></div>` : renderThreadMessagesHtml()}
      </div>

      <footer class="tp-drawer-foot">
        ${
          archived
            ? `<div class="tp-archived-banner">
                <span>Ветка в архиве.</span>
                <button type="button" class="btn sm sec" data-tp-archive>Вернуть из архива</button>
              </div>`
            : `<div class="tp-archived-banner" data-tp-readonly hidden>Ветка доступна только для чтения</div>
              <form class="tp-composer" data-tp-reply-form>
                <textarea rows="1" aria-label="Ответ в ветке" maxlength="4000" placeholder="${isDraft ? 'Первый ответ…' : 'Ответить в ветке…'}"></textarea>
                <button type="submit" class="tp-send-btn" title="Отправить ответ" aria-label="Отправить ответ">${IC_SEND}</button>
              </form>`
        }
      </footer>
    `;

    refreshPermissions();
    const msgBox = drawer.querySelector<HTMLElement>('#tp-thread-msgs');
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;

    drawer.querySelector('[data-tp-close-drawer]')?.addEventListener('click', closeThread);

    drawer.querySelectorAll('[data-tp-archive]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!activeThread) return;
        const targetState = !activeThread.archived;
        try {
          const res = await opts.api(`/api/threads/${encodeURIComponent(activeThread.id)}/archive`, {
            archived: targetState,
          });
          // A WebSocket update or navigation may have replaced this drawer.
          if (!btn.isConnected) return;
          const updated: Thread = res?.thread ?? { ...activeThread, archived: targetState };
          activeThread = updated;
          cacheThread(updated);
          opts.onThreadUpdate?.(updated);
          renderDrawerBody();
        } catch (err) {
          toast((err as Error).message || 'Не удалось изменить ветку');
        }
      });
    });

    const form = drawer.querySelector<HTMLFormElement>('[data-tp-reply-form]');
    const textarea = form?.querySelector<HTMLTextAreaElement>('textarea');
    const sendBtn = form?.querySelector<HTMLButtonElement>('.tp-send-btn');

    if (textarea && form) {
      const autoResize = () => {
        textarea.style.height = 'auto';
        textarea.style.height = Math.min(120, Math.max(24, textarea.scrollHeight)) + 'px';
      };
      textarea.value = replyDrafts.get(msgIdStr) || '';
      autoResize();
      textarea.addEventListener('input', () => {
        if (textarea.value) replyDrafts.set(msgIdStr, textarea.value);
        else replyDrafts.delete(msgIdStr);
        autoResize();
      });
      textarea.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && ((opts.enterSends?.() ?? true) || e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          form.requestSubmit();
        }
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = textarea.value.trim();
        if (!text || sendBtn?.disabled) return;
        if (sendBtn) sendBtn.disabled = true;
        textarea.readOnly = true;

        try {
          // If draft, create thread first
          if (!activeThread && activeDraftMsgId) {
            const titleInput = drawer.querySelector<HTMLInputElement>('#tp-new-title');
            const title = (titleInput?.value.trim() || defaultTitle || 'Ветка').slice(0, 100);
            const createdRes = await opts.api('/api/threads', {
              messageId: activeDraftMsgId,
              title,
            });
            const thread: Thread = createdRes?.thread ?? createdRes;
            if (!form.isConnected) return;
            activeThread = thread;
            activeDraftMsgId = null;
            cacheThread(thread);
            opts.onThreadUpdate?.(thread);
          }

          if (!activeThread) return;
          const res = await opts.api(`/api/threads/${encodeURIComponent(activeThread.id)}/messages`, {
            text,
          });
          if (replyDrafts.get(msgIdStr)?.trim() === text) replyDrafts.delete(msgIdStr);
          if (!form.isConnected || !activeThread) return;
          const msg: ThreadMessage | undefined = res?.message ?? (res?.id ? res : undefined);
          textarea.value = '';
          autoResize();
          if (msg && !activeMessages.some((m) => String(m.id) === String(msg.id))) {
            activeMessages.push(msg);
            activeThread = {
              ...activeThread,
              messageCount: Math.max(threadCountOf(activeThread) + 1, activeMessages.length),
            };
            cacheThread(activeThread);
            patchThreadBadgeInDom(activeThread);
            opts.onThreadUpdate?.(activeThread);
          }
          renderDrawerBody();
          drawerBackdrop?.querySelector<HTMLTextAreaElement>('[data-tp-reply-form] textarea')?.focus();
        } catch (err) {
          textarea.readOnly = false;
          toast((err as Error).message || 'Не удалось отправить ответ');
          if (sendBtn) sendBtn.disabled = false;
        }
      });

      if (!form.hidden && !matchMedia('(pointer: coarse)').matches) {
        (drawer.querySelector<HTMLInputElement>('#tp-new-title') || textarea).focus({ preventScroll: true });
      }
    }
  }

  async function openThread(openOpts: OpenThreadOpts): Promise<void> {
    closeThreadsList();
    closeThread();

    // Resolve existing threadId from cache if only messageId was passed
    let resolvedId = openOpts.threadId;
    if (!resolvedId && openOpts.messageId) {
      const cached = threadsByMsgId.get(String(openOpts.messageId));
      if (cached) resolvedId = cached.id;
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'tp-drawer-backdrop';
    backdrop.innerHTML = `<aside class="tp-drawer" role="dialog" aria-label="Ветка"></aside>`;
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeThread();
    });
    document.body.append(backdrop);
    drawerBackdrop = backdrop;

    activeKeyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeThread();
    };
    document.addEventListener('keydown', activeKeyHandler);

    if (!resolvedId) {
      if (!openOpts.messageId) {
        closeThread();
        return;
      }
      activeDraftMsgId = String(openOpts.messageId);
      activeThread = null;
      activeMessages = [];
      renderDrawerBody(openOpts.title);
      return;
    }

    // Show loading skeleton
    const drawer = backdrop.querySelector<HTMLElement>('.tp-drawer')!;
    drawer.innerHTML = `
      <header class="tp-drawer-head">
        <span class="tp-drawer-head-ic">${IC_THREAD}</span>
        <div class="tp-drawer-title-wrap"><h3 class="tp-drawer-title">Загружаем ветку…</h3></div>
        <div class="tp-drawer-actions">
          <button type="button" class="ibtn" data-tp-close-drawer aria-label="Закрыть">${IC_CLOSE}</button>
        </div>
      </header>
      <div class="tp-thread-msgs"><div class="tp-thread-empty">Загружаем сообщения…</div></div>
    `;
    drawer.querySelector('[data-tp-close-drawer]')?.addEventListener('click', closeThread);

    try {
      const res = await opts.api(`/api/threads/${encodeURIComponent(resolvedId)}/messages`);
      if (drawerBackdrop !== backdrop) return; // closed while loading
      const thread: Thread = res?.thread ??
        threadsById.get(String(resolvedId)) ?? {
          id: String(resolvedId),
          messageId: openOpts.messageId ?? '',
          title: openOpts.title || 'Ветка',
        };
      activeThread = thread;
      activeMessages = Array.isArray(res?.messages) ? res.messages : [];
      cacheThread(thread);
      renderDrawerBody();
    } catch (err) {
      if (drawerBackdrop !== backdrop) return;
      toast((err as Error).message || 'Не удалось загрузить ветку');
      closeThread();
    }
  }

  // ---------- 3. Threads List Popover ----------
  function closeThreadsList() {
    listCleanup?.();
    listCleanup = null;
    listPopover?.remove();
    listPopover = null;
    listTarget = null;
  }

  function renderThreadsListItems() {
    if (!listPopover) return;
    const searchInput = listPopover.querySelector<HTMLInputElement>('.tp-pop-search input');
    const q = (searchInput?.value || '').trim().toLowerCase();
    const listEl = listPopover.querySelector<HTMLElement>('.tp-pop-list');
    if (!listEl) return;

    const filtered = listCache.filter((t) => {
      const isArch = !!t.archived;
      if (listTab === 'active' && isArch) return false;
      if (listTab === 'archived' && !isArch) return false;
      if (q && !t.title.toLowerCase().includes(q)) return false;
      return true;
    });

    const activeCount = listCache.filter((t) => !t.archived).length;
    const archivedCount = listCache.filter((t) => !!t.archived).length;
    listPopover.querySelectorAll<HTMLElement>('.tp-tab').forEach((tab) => {
      const kind = tab.dataset.tpTab;
      tab.classList.toggle('active', kind === listTab);
      if (kind === 'active') tab.textContent = `Активные (${activeCount})`;
      if (kind === 'archived') tab.textContent = `В архиве (${archivedCount})`;
    });

    if (!filtered.length) {
      listEl.innerHTML = `<div class="tp-thread-empty" style="padding:20px 10px">
        <span>${q ? 'Веток с таким названием нет.' : listTab === 'active' ? 'Активных веток пока нет.' : 'В архиве пусто.'}</span>
      </div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((t) => {
        const cnt = threadCountOf(t);
        const replyTxt = replyCount(cnt);
        const ts = t.lastMessageAt ?? t.updated ?? t.created;
        return `<button type="button" class="tp-thread-item" data-tp-pick-thread="${esc(String(t.id))}">
          <div class="tp-thread-item-top">
            <span class="tp-thread-item-title">${esc(t.title || 'Без названия')}</span>
            ${t.archived ? '<span class="tp-badge archived">В архиве</span>' : ''}
          </div>
          <div class="tp-thread-item-meta">
            <span>${esc(replyTxt)}</span>
            ${ts ? `<span>·</span><span>${esc(formatRelative(ts))}</span>` : ''}
          </div>
        </button>`;
      })
      .join('');

    listEl.querySelectorAll<HTMLElement>('[data-tp-pick-thread]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.dataset.tpPickThread;
        if (tid) void openThread({ threadId: tid });
      });
    });
  }

  async function openThreadsList(target: ThreadTarget, anchorEl?: HTMLElement | null): Promise<void> {
    if (listPopover) {
      closeThreadsList();
      return;
    }
    listTarget = target;
    listTab = 'active';
    listCache = [];

    const pop = document.createElement('div');
    pop.className = 'tp-threads-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Threads');
    pop.innerHTML = `
      <div class="tp-pop-head">
        ${IC_THREAD}
        <h3>Ветки</h3>
        <div class="tp-tabs">
          <button type="button" class="tp-tab active" data-tp-tab="active">Активные</button>
          <button type="button" class="tp-tab" data-tp-tab="archived">В архиве</button>
        </div>
      </div>
      <div class="tp-pop-search">
        <input type="text" placeholder="Поиск по веткам…" aria-label="Поиск по веткам" />
      </div>
      <div class="tp-pop-list"><div class="tp-thread-empty" style="padding:20px 10px">Загружаем ветки…</div></div>
    `;
    document.body.append(pop);
    listPopover = pop;

    // Position near anchor or top-right below topbar
    const rect = anchorEl?.getBoundingClientRect();
    const top = rect ? Math.min(window.innerHeight - 200, rect.bottom + 8) : 56;
    const right = rect ? Math.max(12, window.innerWidth - rect.right) : 16;
    pop.style.top = `${Math.max(8, top)}px`;
    pop.style.right = `${right}px`;

    pop.querySelectorAll<HTMLElement>('.tp-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        listTab = btn.dataset.tpTab === 'archived' ? 'archived' : 'active';
        renderThreadsListItems();
      });
    });
    pop.querySelector<HTMLInputElement>('.tp-pop-search input')?.addEventListener('input', renderThreadsListItems);

    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!pop.contains(t) && (!anchorEl || !anchorEl.contains(t))) closeThreadsList();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeThreadsList();
    };
    const timer = window.setTimeout(() => {
      document.addEventListener('pointerdown', onDown);
      document.addEventListener('keydown', onKey);
    }, 0);
    listCleanup = () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };

    try {
      const qs = new URLSearchParams();
      if (target.group) qs.set('group', String(target.group));
      if (target.channel) qs.set('channel', String(target.channel));
      const res = await opts.api('/api/threads' + (qs.toString() ? '?' + qs.toString() : ''));
      if (listPopover !== pop) return;
      const threads: Thread[] = Array.isArray(res?.threads) ? res.threads : Array.isArray(res) ? res : [];
      threads.forEach(cacheThread);
      listCache = threads;
      renderThreadsListItems();
    } catch (err) {
      if (listPopover !== pop) return;
      const listEl = pop.querySelector<HTMLElement>('.tp-pop-list');
      if (listEl) listEl.innerHTML = `<div class="tp-thread-empty" style="padding:20px 10px">${esc((err as Error).message || 'Не удалось загрузить ветки')}</div>`;
    }
  }

  // ---------- 4. Poll Composer Modal ----------
  function closePollComposer() {
    if (pollKeyHandler) document.removeEventListener('keydown', pollKeyHandler);
    pollKeyHandler = null;
    pollModalBackdrop?.remove();
    pollModalBackdrop = null;
  }

  function openPollComposer(target: PollTarget): void {
    closePollComposer();
    const backdrop = document.createElement('div');
    backdrop.className = 'tp-modal-backdrop';
    let optionsState = ['', ''];

    backdrop.innerHTML = `
      <form class="tp-poll-modal" role="dialog" aria-modal="true" aria-label="Новый опрос" novalidate>
        <div class="tp-modal-head">
          <h2>${IC_POLL} Новый опрос</h2>
          <button type="button" class="ibtn" data-tp-poll-cancel aria-label="Закрыть">${IC_CLOSE}</button>
        </div>
        <div class="tp-modal-body">
          <div class="tp-field">
            <div class="tp-field-label">
              <span>Вопрос</span>
              <span class="tp-field-count" data-tp-qcount>0 / 300</span>
            </div>
            <textarea aria-label="Вопрос" name="question" rows="2" maxlength="300" placeholder="Задайте вопрос…" required></textarea>
          </div>

          <div class="tp-field">
            <div class="tp-field-label">
              <span>Варианты ответа</span>
              <span class="tp-field-count" data-tp-ocount>2 / 10</span>
            </div>
            <div class="tp-options-list" data-tp-opts></div>
            <button type="button" class="tp-add-opt" data-tp-add-opt>${IC_PLUS} Добавить вариант</button>
          </div>

          <div class="tp-poll-settings">
            <label class="tp-switch-label">
              <input type="checkbox" class="tp-switch" name="multi" />
              <span>Несколько вариантов ответа</span>
            </label>
            <label class="tp-dur-wrap">
              <span>Срок</span>
              <select name="duration">
                ${POLL_DURATIONS.map(
                  (d) => `<option value="${d.sec}"${d.sec === 86400 ? ' selected' : ''}>${esc(d.label)}</option>`
                ).join('')}
              </select>
            </label>
          </div>

          <div class="tp-modal-err" data-tp-err role="alert"></div>
        </div>
        <div class="tp-modal-foot">
          <button type="button" class="btn sec" data-tp-poll-cancel>Отмена</button>
          <button type="submit" class="btn" data-tp-poll-submit>Создать опрос</button>
        </div>
      </form>
    `;

    document.body.append(backdrop);
    pollModalBackdrop = backdrop;

    const form = backdrop.querySelector<HTMLFormElement>('.tp-poll-modal')!;
    const qInput = form.querySelector<HTMLTextAreaElement>('textarea[name="question"]')!;
    const qCount = form.querySelector<HTMLElement>('[data-tp-qcount]')!;
    const oCount = form.querySelector<HTMLElement>('[data-tp-ocount]')!;
    const optsBox = form.querySelector<HTMLElement>('[data-tp-opts]')!;
    const addBtn = form.querySelector<HTMLButtonElement>('[data-tp-add-opt]')!;
    const errBox = form.querySelector<HTMLElement>('[data-tp-err]')!;
    const submitBtn = form.querySelector<HTMLButtonElement>('[data-tp-poll-submit]')!;

    const renderOptions = (focusIdx?: number) => {
      optsBox.innerHTML = optionsState
        .map(
          (val, idx) => `
        <div class="tp-opt-row">
          <span class="tp-opt-num">${idx + 1}</span>
          <input type="text" maxlength="100" aria-label="Вариант ${idx + 1}" data-tp-opt-idx="${idx}" value="${esc(val)}" placeholder="Вариант ${idx + 1}" />
          <button type="button" class="tp-opt-del" data-tp-opt-del="${idx}" title="Убрать вариант" aria-label="Убрать вариант"${optionsState.length <= 2 ? ' disabled' : ''}>${IC_TRASH}</button>
        </div>`
        )
        .join('');
      oCount.textContent = `${optionsState.length} / 10`;
      addBtn.hidden = optionsState.length >= 10;

      optsBox.querySelectorAll<HTMLInputElement>('input[data-tp-opt-idx]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const i = Number(inp.dataset.tpOptIdx);
          optionsState[i] = inp.value;
          errBox.textContent = '';
        });
      });
      optsBox.querySelectorAll<HTMLButtonElement>('button[data-tp-opt-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.tpOptDel);
          if (optionsState.length > 2) {
            optionsState.splice(i, 1);
            renderOptions();
          }
        });
      });

      if (focusIdx != null) {
        optsBox.querySelector<HTMLInputElement>(`input[data-tp-opt-idx="${focusIdx}"]`)?.focus();
      }
    };

    renderOptions();

    qInput.addEventListener('input', () => {
      qCount.textContent = `${qInput.value.length} / 300`;
      errBox.textContent = '';
    });

    addBtn.addEventListener('click', () => {
      if (optionsState.length < 10) {
        optionsState.push('');
        renderOptions(optionsState.length - 1);
      }
    });

    const closeAll = () => {
      if (pollModalBackdrop === backdrop) closePollComposer();
    };
    pollKeyHandler = e => { if (e.key === 'Escape') closeAll(); };
    document.addEventListener('keydown', pollKeyHandler);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeAll();
    });
    backdrop.querySelectorAll('[data-tp-poll-cancel]').forEach((b) => b.addEventListener('click', closeAll));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (submitBtn.disabled) return;
      const question = qInput.value.trim();
      const cleaned = optionsState.map((o) => o.trim()).filter(Boolean);
      if (!question) {
        errBox.textContent = 'Введите вопрос.';
        qInput.focus();
        return;
      }
      if (cleaned.length < 2) {
        errBox.textContent = 'Нужны хотя бы два варианта ответа.';
        return;
      }
      const multi = form.querySelector<HTMLInputElement>('input[name="multi"]')?.checked ?? false;
      const durSec = Number(form.querySelector<HTMLSelectElement>('select[name="duration"]')?.value || 0);

      submitBtn.disabled = true;
      errBox.textContent = '';
      try {
        const payload: Record<string, unknown> = {
          question,
          options: cleaned,
          multi,
          ...target,
        };
        if (durSec > 0) payload.expiresInSec = durSec;

        const res = await opts.api('/api/polls', payload);
        const poll: Poll | undefined = res?.poll ?? (res?.id ? res : undefined);
        if (poll) {
          // A WebSocket vote may already be newer than this HTTP response.
          if (!pollsById.has(String(poll.id))) {
            pollsById.set(String(poll.id), poll);
            opts.onPollCreated?.(poll);
          }
        }
        closeAll();
      } catch (err) {
        errBox.textContent = (err as Error).message || 'Не удалось создать опрос.';
        submitBtn.disabled = false;
      }
    });

    qInput.focus({ preventScroll: true });
  }

  // ---------- 5. Interactive Poll Card ----------
  function renderPollCardInner(poll: Poll, me: string): string {
    const ended = pollIsEnded(poll);
    const meStr = String(me);
    const optionVotes = poll.options.map(pollOptionVotes);
    const computedTotal = optionVotes.reduce((a, b) => a + b, 0);
    const totalVotes = typeof poll.totalVotes === 'number' ? Math.max(poll.totalVotes, computedTotal) : computedTotal;
    const maxVotes = optionVotes.length ? Math.max(...optionVotes) : 0;
    const userVotedAny = poll.options.some((o) => pollOptionVoted(poll, o, meStr));
    const showResults = ended || userVotedAny || totalVotes > 0;
    const isAuthor = pollAuthorId(poll) === meStr && meStr !== '';
    const exp = poll.expiresAt ?? poll.expires_at ?? null;
    const remaining = ended ? 'Опрос завершён' : formatRemaining(exp);

    const optsHtml = poll.options
      .map((opt, idx) => {
        const votes = optionVotes[idx];
        const voted = pollOptionVoted(poll, opt, meStr);
        const pct = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
        const winner = ended && maxVotes > 0 && votes === maxVotes;
        const classes = [
          'tp-poll-opt',
          poll.multi ? 'multi' : '',
          voted ? 'voted' : '',
          winner ? 'winner' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const voteTxt = voteCount(votes);
        return `<button type="button" class="${classes}" aria-pressed="${voted}" data-tp-poll-vote="${esc(String(opt.id))}" data-tp-poll-id="${esc(String(poll.id))}"${ended ? ' disabled' : ''}>
          <span class="tp-poll-bar" style="width:${showResults ? pct : 0}%"></span>
          <span class="tp-poll-check">${voted ? IC_CHECK : ''}</span>
          <span class="tp-poll-opt-label">${esc(opt.text)}</span>
          ${
            showResults
              ? `<span class="tp-poll-opt-stats"><span class="tp-poll-opt-votes">${esc(voteTxt)}</span><span class="tp-poll-opt-pct">${pct}%</span></span>`
              : ''
          }
        </button>`;
      })
      .join('');

    const totalTxt = voteCount(totalVotes);

    return `
      <div class="tp-poll-head">
        <h4 class="tp-poll-q">${esc(poll.question)}</h4>
        <div class="tp-poll-sub">${poll.multi ? 'Можно выбрать несколько вариантов' : 'Выберите один вариант'}</div>
      </div>
      <div class="tp-poll-opts">${optsHtml}</div>
      <div class="tp-poll-foot">
        <div class="tp-poll-meta">
          <span>${esc(totalTxt)}</span>
          <span>·</span>
          ${ended ? '<span class="tp-poll-ended">Завершён</span>' : `<span>${esc(remaining)}</span>`}
        </div>
        ${
          isAuthor && !ended
            ? `<button type="button" class="tp-poll-close-btn" data-tp-poll-close="${esc(String(poll.id))}">Завершить опрос</button>`
            : ''
        }
      </div>
    `;
  }

  function renderPollCard(poll: Poll, me: string): string {
    pollsById.set(String(poll.id), poll);
    return `<div class="tp-poll-card" data-tp-poll-card="${esc(String(poll.id))}">${renderPollCardInner(poll, me)}</div>`;
  }

  function patchPollCardInDom(poll: Poll) {
    pollsById.set(String(poll.id), poll);
    const me = String(opts.me());
    const sel = `[data-tp-poll-card="${CSS.escape(String(poll.id))}"]`;
    document.querySelectorAll<HTMLElement>(sel).forEach((card) => {
      card.innerHTML = renderPollCardInner(poll, me);
    });
  }

  // ---------- 6. Delegated Document Click Handler ----------
  const onDocClick = async (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Thread badge click
    const badge = target.closest<HTMLElement>('[data-tp-open-thread]');
    if (badge) {
      e.preventDefault();
      e.stopPropagation();
      void openThread({
        threadId: badge.dataset.tpThreadId || undefined,
        messageId: badge.dataset.tpMsgId || undefined,
      });
      return;
    }

    // Poll option vote click
    const voteBtn = target.closest<HTMLButtonElement>('[data-tp-poll-vote]');
    if (voteBtn && !voteBtn.disabled) {
      e.preventDefault();
      e.stopPropagation();
      const pollId = voteBtn.dataset.tpPollId;
      const optionId = voteBtn.dataset.tpPollVote;
      if (!pollId || !optionId) return;
      voteBtn.disabled = true;
      try {
        const res = await opts.api(`/api/polls/${encodeURIComponent(pollId)}/vote`, { optionId });
        const poll: Poll | undefined = res?.poll ?? (res?.id ? res : undefined);
        if (poll) {
          patchPollCardInDom(poll);
          opts.onPollUpdate?.(poll);
        }
      } catch (err) {
        toast((err as Error).message || 'Не удалось проголосовать');
        voteBtn.disabled = false;
      }
      return;
    }

    // Poll close button click
    const closeBtn = target.closest<HTMLButtonElement>('[data-tp-poll-close]');
    if (closeBtn && !closeBtn.disabled) {
      e.preventDefault();
      e.stopPropagation();
      const pollId = closeBtn.dataset.tpPollClose;
      if (!pollId) return;
      closeBtn.disabled = true;
      try {
        const res = await opts.api(`/api/polls/${encodeURIComponent(pollId)}/close`, {});
        const poll: Poll | undefined = res?.poll ?? (res?.id ? res : undefined);
        if (poll) {
          patchPollCardInDom(poll);
          opts.onPollUpdate?.(poll);
        }
      } catch (err) {
        toast((err as Error).message || 'Не удалось завершить опрос');
        closeBtn.disabled = false;
      }
    }
  };
  document.addEventListener('click', onDocClick);

  // ---------- 7. WS Event Handler ----------
  function handleWs(ev: any): boolean {
    if (!ev || typeof ev !== 'object') return false;
    const type = String(ev.type || ev.event || '');

    switch (type) {
      case 'thread_created': {
        const t: Thread | undefined = ev.thread ?? (ev.id ? ev : undefined);
        if (t) {
          cacheThread(t);
          if (listPopover && listTarget) {
            const matchesGroup = !listTarget.group || String(t.group ?? '') === String(listTarget.group);
            const matchesChan = !listTarget.channel || String(t.channel ?? '') === String(listTarget.channel);
            if (matchesGroup && matchesChan && !listCache.some((x) => String(x.id) === String(t.id))) {
              listCache.unshift(t);
              renderThreadsListItems();
            }
          }
          patchThreadBadgeInDom(t);
          opts.onThreadUpdate?.(t);
          opts.onRerender?.();
        }
        return true;
      }

      case 'thread_message': {
        const msg: ThreadMessage | undefined = ev.message ?? (ev.id && ev.text != null ? ev : undefined);
        const tid = String(ev.threadId ?? msg?.threadId ?? ev.thread?.id ?? '');
        if (tid) {
          const existing = threadsById.get(tid) ?? (ev.messageId ? {
            id: tid, title: '', messageId: ev.messageId, group: ev.group ?? ev.grp, channel: ev.channel,
          } : undefined);
          const nextThread: Thread | undefined = ev.thread
            ? ev.thread
            : existing
              ? {
                  ...existing,
                  messageCount: Number(ev.messageCount ?? threadCountOf(existing) + 1),
                  lastMessageAt: msg?.created ?? Date.now(),
                }
              : undefined;
          if (nextThread) {
            cacheThread(nextThread);
            patchThreadBadgeInDom(nextThread);
            opts.onThreadUpdate?.(nextThread);
          }

          if (activeThread && String(activeThread.id) === tid && msg) {
            if (nextThread) activeThread = nextThread;
            if (!activeMessages.some((m) => String(m.id) === String(msg.id))) {
              activeMessages.push(msg);
              const box = drawerBackdrop?.querySelector<HTMLElement>('#tp-thread-msgs');
              const nearBottom = !box || box.scrollHeight - box.scrollTop - box.clientHeight < 64;
              if (box) {
                box.innerHTML = renderThreadMessagesHtml();
                if (nearBottom) box.scrollTop = box.scrollHeight;
              }
            }
          }

          if (listPopover) {
            const idx = listCache.findIndex((x) => String(x.id) === tid);
            if (idx >= 0 && nextThread) {
              listCache[idx] = nextThread;
              renderThreadsListItems();
            }
          }
          opts.onRerender?.();
        }
        return true;
      }

      case 'thread_updated': {
        const t: Thread | undefined = ev.thread ?? (ev.id ? ev : undefined);
        if (t) {
          cacheThread(t);
          patchThreadBadgeInDom(t);
          if (activeThread && String(activeThread.id) === String(t.id)) {
            activeThread = { ...activeThread, ...t };
            renderDrawerBody();
          }
          if (listPopover) {
            const idx = listCache.findIndex((x) => String(x.id) === String(t.id));
            if (idx >= 0) listCache[idx] = { ...listCache[idx], ...t };
            else listCache.unshift(t);
            renderThreadsListItems();
          }
          opts.onThreadUpdate?.(t);
          opts.onRerender?.();
        }
        return true;
      }

      case 'poll_created': {
        const poll: Poll | undefined = ev.poll ?? (ev.id ? ev : undefined);
        if (poll) {
          if (!pollsById.has(String(poll.id))) {
            pollsById.set(String(poll.id), poll);
            opts.onPollCreated?.(poll);
          }
        }
        return true;
      }

      case 'poll_vote':
      case 'poll_closed': {
        const poll: Poll | undefined = ev.poll ?? (ev.id ? ev : undefined);
        if (poll) {
          const normalized = type === 'poll_closed' ? { ...poll, closed: true } : poll;
          patchPollCardInDom(normalized);
          opts.onPollUpdate?.(normalized);
        }
        return true;
      }

      default:
        return false;
    }
  }

  function destroy() {
    document.removeEventListener('click', onDocClick);
    closeThread();
    closeThreadsList();
    closePollComposer();
  }

  return {
    renderThreadBadge,
    openThread,
    closeThread,
    refreshPermissions,
    openThreadsList,
    closeThreadsList,
    openPollComposer,
    renderPollCard,
    handleWs,
    destroy,
  };
}
