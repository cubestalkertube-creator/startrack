import './threads-polls.css';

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
  onPollUpdate?: (poll: Poll) => void;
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
  openThreadsList: (target: ThreadTarget, anchorEl?: HTMLElement | null) => Promise<void>;
  closeThreadsList: () => void;
  openPollComposer: (target: PollTarget) => void;
  renderPollCard: (poll: Poll, me: string) => string;
  handleWs: (ev: any) => boolean;
  destroy: () => void;
}

// ---------- SVG Icons ----------
const IC_THREAD = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8"/><path d="M8 13h5"/></svg>`;
const IC_CLOSE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
const IC_ARCHIVE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></svg>`;
const IC_SEND = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>`;
const IC_POLL = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="7" rx="1"/><rect x="12" y="6" width="3" height="11" rx="1"/><rect x="17" y="13" width="3" height="4" rx="1"/></svg>`;
const IC_CHECK = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;
const IC_PLUS = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>`;
const IC_TRASH = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`;

const POLL_DURATIONS: Array<{ label: string; sec: number }> = [
  { label: '1 hour', sec: 3600 },
  { label: '4 hours', sec: 14400 },
  { label: '24 hours', sec: 86400 },
  { label: '3 days', sec: 259200 },
  { label: '7 days', sec: 604800 },
  { label: 'No expiry', sec: 0 },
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

function formatRelative(ts?: number): string {
  if (!ts) return '';
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  return `${days}d ago`;
}

function formatRemaining(expiresAt?: number | null): string {
  if (!expiresAt) return 'No expiry';
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'Ended';
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return '<1m left';
  if (mins < 60) return `${mins}m left`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h left`;
  const days = Math.floor(hrs / 24);
  return `${days}d left`;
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
    const replyLabel = count === 1 ? '1 reply' : `${count} replies`;
    const titleHint = cached?.title ? ` · ${esc(cached.title)}` : '';
    return `<button type="button" class="tp-thread-badge" data-tp-open-thread="1" data-tp-msg-id="${esc(String(msgId))}"${tid ? ` data-tp-thread-id="${esc(String(tid))}"` : ''}>
      <span class="tp-thread-badge-ic">${IC_THREAD}</span>
      <span class="tp-thread-badge-count">${esc(replyLabel)}</span>
      <span class="tp-thread-badge-sep">·</span>
      <span class="tp-thread-badge-cta">View thread${titleHint} ›</span>
    </button>`;
  }

  function patchThreadBadgeInDom(t: Thread) {
    const count = threadCountOf(t);
    const replyLabel = count === 1 ? '1 reply' : `${count} replies`;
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
        <div><b>No replies yet</b></div>
        <div>Start the conversation in this thread.</div>
      </div>`;
    }
    return activeMessages
      .map((m) => {
        const displayName = opts.name(m.sender) || m.senderName || m.sname || 'Unknown';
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
      ? opts.name(parent.sender) || (parent as { senderName?: string }).senderName || parent.sname || 'Unknown'
      : '';

    const defaultTitle =
      initialTitle?.trim() ||
      (parent?.text ? parent.text.trim().slice(0, 60) : 'New Thread');

    drawer.innerHTML = `
      <header class="tp-drawer-head">
        <span class="tp-drawer-head-ic">${IC_THREAD}</span>
        <div class="tp-drawer-title-wrap">
          <h3 class="tp-drawer-title" title="${esc(t ? t.title : 'Create Thread')}">${esc(t ? t.title : 'Create Thread')}</h3>
          ${archived ? '<span class="tp-badge archived">Archived</span>' : ''}
        </div>
        <div class="tp-drawer-actions">
          ${
            t
              ? `<button type="button" class="ibtn" data-tp-archive title="${archived ? 'Unarchive thread' : 'Archive thread'}" aria-label="${archived ? 'Unarchive thread' : 'Archive thread'}">${IC_ARCHIVE}</button>`
              : ''
          }
          <button type="button" class="ibtn" data-tp-close-drawer title="Close" aria-label="Close">${IC_CLOSE}</button>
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
              <label for="tp-new-title">Thread Name</label>
              <input id="tp-new-title" type="text" maxlength="100" value="${esc(defaultTitle)}" placeholder="Enter a thread name…" />
            </div>`
          : ''
      }

      <div class="tp-thread-msgs" id="tp-thread-msgs">
        ${isDraft ? `<div class="tp-thread-empty"><div class="tp-thread-empty-ic">${IC_THREAD}</div><div>Type a message below to create this thread.</div></div>` : renderThreadMessagesHtml()}
      </div>

      <footer class="tp-drawer-foot">
        ${
          archived
            ? `<div class="tp-archived-banner">
                <span>This thread is archived.</span>
                <button type="button" class="btn sm sec" data-tp-archive>Unarchive</button>
              </div>`
            : `<form class="tp-composer" data-tp-reply-form>
                <textarea rows="1" maxlength="4000" placeholder="${isDraft ? 'Write the first reply…' : 'Reply in thread…'}"></textarea>
                <button type="submit" class="tp-send-btn" title="Send reply" aria-label="Send reply">${IC_SEND}</button>
              </form>`
        }
      </footer>
    `;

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
          const updated: Thread = res?.thread ?? { ...activeThread, archived: targetState };
          activeThread = updated;
          cacheThread(updated);
          opts.onThreadUpdate?.(updated);
          renderDrawerBody();
        } catch (err) {
          toast((err as Error).message || 'Failed to update thread');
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
      textarea.addEventListener('input', autoResize);
      textarea.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          form.requestSubmit();
        }
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = textarea.value.trim();
        if (!text) return;
        if (sendBtn) sendBtn.disabled = true;

        try {
          // If draft, create thread first
          if (!activeThread && activeDraftMsgId) {
            const titleInput = drawer.querySelector<HTMLInputElement>('#tp-new-title');
            const title = (titleInput?.value.trim() || defaultTitle || 'Thread').slice(0, 100);
            const createdRes = await opts.api('/api/threads', {
              messageId: activeDraftMsgId,
              title,
            });
            const thread: Thread = createdRes?.thread ?? createdRes;
            activeThread = thread;
            activeDraftMsgId = null;
            cacheThread(thread);
            opts.onThreadUpdate?.(thread);
          }

          if (!activeThread) return;
          const res = await opts.api(`/api/threads/${encodeURIComponent(activeThread.id)}/messages`, {
            text,
          });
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
          }
          renderDrawerBody();
          drawerBackdrop?.querySelector<HTMLTextAreaElement>('[data-tp-reply-form] textarea')?.focus();
        } catch (err) {
          toast((err as Error).message || 'Failed to send reply');
          if (sendBtn) sendBtn.disabled = false;
        }
      });

      setTimeout(() => textarea.focus(), 20);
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
    backdrop.innerHTML = `<aside class="tp-drawer" role="dialog" aria-label="Thread"></aside>`;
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
        <div class="tp-drawer-title-wrap"><h3 class="tp-drawer-title">Loading thread…</h3></div>
        <div class="tp-drawer-actions">
          <button type="button" class="ibtn" data-tp-close-drawer aria-label="Close">${IC_CLOSE}</button>
        </div>
      </header>
      <div class="tp-thread-msgs"><div class="tp-thread-empty">Loading messages…</div></div>
    `;
    drawer.querySelector('[data-tp-close-drawer]')?.addEventListener('click', closeThread);

    try {
      const res = await opts.api(`/api/threads/${encodeURIComponent(resolvedId)}/messages`);
      if (drawerBackdrop !== backdrop) return; // closed while loading
      const thread: Thread = res?.thread ??
        threadsById.get(String(resolvedId)) ?? {
          id: String(resolvedId),
          messageId: openOpts.messageId ?? '',
          title: openOpts.title || 'Thread',
        };
      activeThread = thread;
      activeMessages = Array.isArray(res?.messages) ? res.messages : [];
      cacheThread(thread);
      renderDrawerBody();
    } catch (err) {
      if (drawerBackdrop !== backdrop) return;
      toast((err as Error).message || 'Failed to load thread');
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
      if (kind === 'active') tab.textContent = `Active (${activeCount})`;
      if (kind === 'archived') tab.textContent = `Archived (${archivedCount})`;
    });

    if (!filtered.length) {
      listEl.innerHTML = `<div class="tp-thread-empty" style="padding:20px 10px">
        <span>${q ? 'No matching threads.' : listTab === 'active' ? 'No active threads yet.' : 'No archived threads.'}</span>
      </div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((t) => {
        const cnt = threadCountOf(t);
        const replyTxt = cnt === 1 ? '1 reply' : `${cnt} replies`;
        const ts = t.lastMessageAt ?? t.updated ?? t.created;
        return `<button type="button" class="tp-thread-item" data-tp-pick-thread="${esc(String(t.id))}">
          <div class="tp-thread-item-top">
            <span class="tp-thread-item-title">${esc(t.title || 'Untitled Thread')}</span>
            ${t.archived ? '<span class="tp-badge archived">Archived</span>' : ''}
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
        <h3>Threads</h3>
        <div class="tp-tabs">
          <button type="button" class="tp-tab active" data-tp-tab="active">Active</button>
          <button type="button" class="tp-tab" data-tp-tab="archived">Archived</button>
        </div>
      </div>
      <div class="tp-pop-search">
        <input type="text" placeholder="Search threads…" aria-label="Search threads" />
      </div>
      <div class="tp-pop-list"><div class="tp-thread-empty" style="padding:20px 10px">Loading threads…</div></div>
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
      if (listEl) listEl.innerHTML = `<div class="tp-thread-empty" style="padding:20px 10px">${esc((err as Error).message || 'Failed to load threads')}</div>`;
    }
  }

  // ---------- 4. Poll Composer Modal ----------
  function closePollComposer() {
    pollModalBackdrop?.remove();
    pollModalBackdrop = null;
  }

  function openPollComposer(target: PollTarget): void {
    closePollComposer();
    const backdrop = document.createElement('div');
    backdrop.className = 'tp-modal-backdrop';
    let optionsState = ['', ''];

    backdrop.innerHTML = `
      <form class="tp-poll-modal" role="dialog" aria-modal="true" aria-label="Create a Poll" novalidate>
        <div class="tp-modal-head">
          <h2>${IC_POLL} Create a Poll</h2>
          <button type="button" class="ibtn" data-tp-poll-cancel aria-label="Close">${IC_CLOSE}</button>
        </div>
        <div class="tp-modal-body">
          <div class="tp-field">
            <div class="tp-field-label">
              <span>Question</span>
              <span class="tp-field-count" data-tp-qcount>0 / 300</span>
            </div>
            <textarea name="question" rows="2" maxlength="300" placeholder="Ask a question…" required></textarea>
          </div>

          <div class="tp-field">
            <div class="tp-field-label">
              <span>Answers</span>
              <span class="tp-field-count" data-tp-ocount>2 / 10</span>
            </div>
            <div class="tp-options-list" data-tp-opts></div>
            <button type="button" class="tp-add-opt" data-tp-add-opt>${IC_PLUS} Add another answer</button>
          </div>

          <div class="tp-poll-settings">
            <label class="tp-switch-label">
              <input type="checkbox" class="tp-switch" name="multi" />
              <span>Allow multiple answers</span>
            </label>
            <label class="tp-dur-wrap">
              <span>Duration</span>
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
          <button type="button" class="btn sec" data-tp-poll-cancel>Cancel</button>
          <button type="submit" class="btn" data-tp-poll-submit>Post Poll</button>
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
          <input type="text" maxlength="100" data-tp-opt-idx="${idx}" value="${esc(val)}" placeholder="Option ${idx + 1}" />
          <button type="button" class="tp-opt-del" data-tp-opt-del="${idx}" title="Remove option" aria-label="Remove option"${optionsState.length <= 2 ? ' disabled' : ''}>${IC_TRASH}</button>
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

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', onKey);
        closePollComposer();
      }
    };
    document.addEventListener('keydown', onKey);

    const closeAll = () => {
      document.removeEventListener('keydown', onKey);
      closePollComposer();
    };

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeAll();
    });
    backdrop.querySelectorAll('[data-tp-poll-cancel]').forEach((b) => b.addEventListener('click', closeAll));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const question = qInput.value.trim();
      const cleaned = optionsState.map((o) => o.trim()).filter(Boolean);
      if (!question) {
        errBox.textContent = 'Please enter a poll question.';
        qInput.focus();
        return;
      }
      if (cleaned.length < 2) {
        errBox.textContent = 'Please provide at least 2 answers.';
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
          pollsById.set(String(poll.id), poll);
          opts.onPollUpdate?.(poll);
        }
        closeAll();
      } catch (err) {
        errBox.textContent = (err as Error).message || 'Failed to create poll.';
        submitBtn.disabled = false;
      }
    });

    setTimeout(() => qInput.focus(), 20);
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
    const remaining = ended ? 'Ended' : formatRemaining(exp);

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
        const voteTxt = votes === 1 ? '1 vote' : `${votes} votes`;
        return `<button type="button" class="${classes}" data-tp-poll-vote="${esc(String(opt.id))}" data-tp-poll-id="${esc(String(poll.id))}"${ended ? ' disabled' : ''}>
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

    const totalTxt = totalVotes === 1 ? '1 vote' : `${totalVotes} votes`;

    return `
      <div class="tp-poll-head">
        <h4 class="tp-poll-q">${esc(poll.question)}</h4>
        <div class="tp-poll-sub">${poll.multi ? 'Select one or more answers' : 'Select one answer'}</div>
      </div>
      <div class="tp-poll-opts">${optsHtml}</div>
      <div class="tp-poll-foot">
        <div class="tp-poll-meta">
          <span>${esc(totalTxt)}</span>
          <span>·</span>
          ${ended ? '<span class="tp-poll-ended">Ended</span>' : `<span>${esc(remaining)}</span>`}
        </div>
        ${
          isAuthor && !ended
            ? `<button type="button" class="tp-poll-close-btn" data-tp-poll-close="${esc(String(poll.id))}">Close Poll</button>`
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
        toast((err as Error).message || 'Failed to vote');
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
        toast((err as Error).message || 'Failed to close poll');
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
          const existing = threadsById.get(tid);
          const nextThread: Thread | undefined = ev.thread
            ? ev.thread
            : existing
              ? {
                  ...existing,
                  messageCount: threadCountOf(existing) + 1,
                  lastMessageAt: msg?.created ?? Date.now(),
                }
              : undefined;
          if (nextThread) {
            cacheThread(nextThread);
            patchThreadBadgeInDom(nextThread);
            opts.onThreadUpdate?.(nextThread);
          }

          if (activeThread && String(activeThread.id) === tid && msg) {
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
          pollsById.set(String(poll.id), poll);
          opts.onPollUpdate?.(poll);
          opts.onRerender?.();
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
    openThreadsList,
    closeThreadsList,
    openPollComposer,
    renderPollCard,
    handleWs,
    destroy,
  };
}
