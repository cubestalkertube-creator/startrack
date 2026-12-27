import './chat-ux.css';

type BlockedUser = { id: number; username: string; display?: string; avatar?: string };
export type NotifyLevel = 'all' | 'mentions' | 'none';
export type ChatDensity = 'cozy' | 'compact';

export type ConvSetting = {
  muted: boolean;
  level: NotifyLevel;
};

export type MentionCandidate = {
  id: number | string;
  username: string;
  displayName?: string;
  avatar?: string;
  subtitle?: string;
  special?: boolean;
};

export type ChannelCandidate = {
  id: string;
  name: string;
  serverName?: string;
  type?: 'text' | 'voice';
};

export type InboxMentionItem = {
  id: number;
  convKey: string;
  convName: string;
  senderName: string;
  text: string;
  created?: number;
  unread?: boolean;
};

export type BookmarkItem = InboxMentionItem & { savedAt?: number };

export type ChatUxOptions = {
  api: (path: string, body?: unknown) => Promise<any>;
  server?: () => string;
  token?: () => string;
  del?: (path: string) => Promise<any>;
  esc?: (s: string) => string;
  toast?: (msg: string) => void;
  getMentions?: () => MentionCandidate[];
  getChannels?: () => ChannelCandidate[];
  loadMentions: () => Promise<InboxMentionItem[]>;
  loadBookmarks: () => Promise<BookmarkItem[]>;
  onBookmarkChange?: (messageId: number, saved: boolean) => void;
  onJumpToMessage?: (target: { convKey?: string; messageId: number }) => void;
  onSettingsChange?: (settings: Record<string, ConvSetting>) => void;
  onBlockChange?: (userId: number, blocked: boolean) => void;
};

export type ChatUxApi = {
  renderUnreadDivider: (label?: string) => string;
  attachJumpToPresent: (scrollContainer: HTMLElement, opts?: { onJump?: () => void }) => () => void;
  attachComposerAutocomplete: (textarea: HTMLTextAreaElement) => () => void;
  loadConvSettings: () => Promise<Record<string, ConvSetting>>;
  getConvSetting: (convKey: string) => ConvSetting;
  setConvSetting: (convKey: string, level: NotifyLevel) => Promise<ConvSetting>;
  openMutePopover: (anchor: HTMLElement, convKey: string) => void;
  openInboxPopover: (anchor: HTMLElement, initialTab?: 'mentions' | 'bookmarks') => void;
  saveBookmark: (messageId: number) => Promise<void>;
  removeBookmark: (messageId: number) => Promise<void>;
  getDensity: () => ChatDensity;
  setDensity: (density: ChatDensity) => void;
  getFontSize: () => number;
  setFontSize: (px: number) => void;
  renderAppearanceControls: (container: HTMLElement) => void;
  loadNotes: () => Promise<Record<number, string>>;
  getUserNote: (userId: number) => string;
  saveUserNote: (userId: number, note: string) => Promise<void>;
  renderUserNoteBox: (userId: number) => HTMLElement;
  loadBlocked: () => Promise<BlockedUser[]>;
  isUserBlocked: (userId: number) => boolean;
  toggleBlockUser: (userId: number) => Promise<boolean>;
  closePopovers: () => void;
};

const DENSITY_KEY = 'startrack_chat_density';
const FONT_SIZE_KEY = 'startrack_chat_font_size';
const MIN_FONT = 12;
const MAX_FONT = 20;

const defaultEsc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const store = {
  get: (k: string): string | null => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string): void => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};

function clampFontSize(px: number): number {
  if (!Number.isFinite(px)) return 15;
  return Math.max(MIN_FONT, Math.min(MAX_FONT, Math.round(px)));
}

function formatShortTime(ts?: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function initChatUx(opts: ChatUxOptions): ChatUxApi {
  const esc = opts.esc ?? defaultEsc;
  const notify = (msg: string) => opts.toast?.(msg);

  const convSettings = new Map<string, ConvSetting>();
  const userNotes = new Map<number, string>();
  const blockedUsers = new Set<number>();

  let activePopover: HTMLElement | null = null;
  let activePopoverCleanup: (() => void) | null = null;

  async function deleteRequest(path: string): Promise<any> {
    if (opts.del) return opts.del(path);
    if (opts.server && opts.token) {
      const r = await fetch(opts.server() + path, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + opts.token() },
      });
      const text = await r.text();
      let data: any = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {}
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      return data;
    }
    return opts.api(path, { _method: 'DELETE' });
  }

  function closePopovers(): void {
    activePopoverCleanup?.();
    activePopoverCleanup = null;
    activePopover?.remove();
    activePopover = null;
  }

  function positionPopover(pop: HTMLElement, anchor: HTMLElement): void {
    document.body.appendChild(pop);
    const ar = anchor.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    const margin = 8;

    let left = ar.right - pr.width;
    if (left < margin) left = ar.left;
    left = Math.max(margin, Math.min(left, window.innerWidth - pr.width - margin));

    let top = ar.bottom + 6;
    if (top + pr.height > window.innerHeight - margin) {
      top = Math.max(margin, ar.top - pr.height - 6);
    }

    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;

    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && !pop.contains(t) && !anchor.contains(t)) closePopovers();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePopovers();
    };
    window.setTimeout(() => {
      if (activePopover !== pop) return;
      document.addEventListener('pointerdown', onDown);
      document.addEventListener('keydown', onKey);
    }, 0);

    activePopover = pop;
    activePopoverCleanup = () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }

  // ---------- 1. Unread divider & Jump to Present ----------
  function renderUnreadDivider(label = 'НОВОЕ'): string {
    return `<div class="ux-unread-divider" role="separator" aria-label="${esc(label)}"><span>${esc(label)}</span></div>`;
  }

  function attachJumpToPresent(
    scrollContainer: HTMLElement,
    jumpOpts?: { onJump?: () => void },
  ): () => void {
    const host = scrollContainer.parentElement ?? scrollContainer;
    const prevPos = window.getComputedStyle(host).position;
    if (prevPos === 'static') host.style.position = 'relative';

    host.querySelectorAll('.ux-jump-present').forEach((el) => el.remove());

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ux-jump-present';
    btn.innerHTML = `<span>К последним сообщениям</span><span aria-hidden="true">↓</span>`;
    host.appendChild(btn);

    const update = () => {
      const distFromBottom =
        scrollContainer.scrollHeight - scrollContainer.scrollTop - scrollContainer.clientHeight;
      btn.classList.toggle('visible', distFromBottom > 180);
      btn.inert = distFromBottom <= 180;
    };

    const onClick = () => {
      scrollContainer.scrollTo({ top: scrollContainer.scrollHeight, behavior: 'auto' });
      jumpOpts?.onJump?.();
    };

    scrollContainer.addEventListener('scroll', update, { passive: true });
    btn.addEventListener('click', onClick);
    update();

    return () => {
      scrollContainer.removeEventListener('scroll', update);
      btn.removeEventListener('click', onClick);
      btn.remove();
    };
  }

  // ---------- 2. @mention & #channel composer autocomplete ----------
  function attachComposerAutocomplete(textarea: HTMLTextAreaElement): () => void {
    const host = textarea.closest('#send') ?? textarea.parentElement ?? document.body;
    let popup: HTMLElement | null = null;
    let mode: '@' | '#' | null = null;
    let triggerStart = -1;
    let selectedIdx = 0;
    let items: { insert: string; label: string; sub?: string; badge: string; avatar?: string }[] = [];

    const hide = () => {
      popup?.remove();
      popup = null;
      mode = null;
      triggerStart = -1;
      items = [];
    };

    const applyChoice = (idx: number) => {
      const chosen = items[idx];
      if (!chosen || triggerStart < 0) return;
      const pos = textarea.selectionStart ?? textarea.value.length;
      const before = textarea.value.slice(0, triggerStart);
      const after = textarea.value.slice(pos);
      const inserted = `${chosen.insert} `;
      textarea.value = before + inserted + after;
      const nextPos = before.length + inserted.length;
      textarea.setSelectionRange(nextPos, nextPos);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.focus();
      hide();
    };

    const renderPopup = () => {
      if (!items.length || !mode) {
        hide();
        return;
      }
      if (!popup) {
        popup = document.createElement('div');
        popup.className = 'ux-ac';
        popup.setAttribute('role', 'listbox');
        host.appendChild(popup);
        popup.addEventListener('mousedown', (e) => {
          e.preventDefault();
          const row = (e.target as HTMLElement).closest<HTMLElement>('[data-ac-idx]');
          if (row) applyChoice(Number(row.dataset.acIdx));
        });
      }
      const title = mode === '@' ? 'Участники' : 'Каналы';
      popup.innerHTML =
        `<div class="ux-ac-head">${title}</div>` +
        items
          .map((it, i) => {
            const ic = it.avatar
              ? `<span class="ux-ac-ic"><img src="${esc(it.avatar)}" alt=""></span>`
              : `<span class="ux-ac-ic">${esc(it.badge)}</span>`;
            const sub = it.sub ? `<span class="ux-ac-sub">${esc(it.sub)}</span>` : '';
            return (
              `<button type="button" class="ux-ac-row${i === selectedIdx ? ' sel' : ''}" role="option" aria-selected="${i === selectedIdx}" data-ac-idx="${i}">` +
              `${ic}<span class="ux-ac-name">${esc(it.label)}</span>${sub}` +
              `</button>`
            );
          })
          .join('');

      popup.querySelector<HTMLElement>('.ux-ac-row.sel')?.scrollIntoView({ block: 'nearest' });
    };

    const refresh = () => {
      const pos = textarea.selectionStart ?? 0;
      if (pos !== (textarea.selectionEnd ?? pos)) {
        hide();
        return;
      }
      const before = textarea.value.slice(0, pos);
      const match = /(^|[\s(>\[])([@#])([a-zA-Z0-9_.\-\u0400-\u04FF]{0,32})$/.exec(before);
      if (!match) {
        hide();
        return;
      }

      const trig = match[2] as '@' | '#';
      const q = (match[3] || '').toLowerCase();
      triggerStart = match.index + (match[1]?.length ?? 0);
      mode = trig;

      if (trig === '@') {
        const specials: MentionCandidate[] = [
          { id: 'everyone', username: 'everyone', displayName: '@everyone', subtitle: 'Упомянуть всех', special: true },
          { id: 'here', username: 'here', displayName: '@here', subtitle: 'Упомянуть онлайн', special: true },
        ];
        const users = opts.getMentions?.() ?? [];
        const all = [...users, ...specials];
        items = all
          .filter((u) => {
            if (!q) return true;
            return (
              u.username.toLowerCase().includes(q) ||
              (u.displayName?.toLowerCase().includes(q) ?? false)
            );
          })
          .slice(0, 10)
          .map((u) => ({
            insert: `@${u.username}`,
            label: u.displayName || u.username,
            sub: u.special ? u.subtitle : `@${u.username}`,
            badge: '@',
            avatar: u.avatar,
          }));
      } else {
        const channels = opts.getChannels?.() ?? [];
        items = channels
          .filter((ch) => !q || ch.name.toLowerCase().includes(q))
          .slice(0, 10)
          .map((ch) => ({
            insert: `#${ch.name}`,
            label: `#${ch.name}`,
            sub: ch.serverName,
            badge: ch.type === 'voice' ? '🔊' : '#',
          }));
      }

      selectedIdx = 0;
      renderPopup();
    };

    const onKeydown = (e: KeyboardEvent) => {
      if (!popup || !items.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectedIdx = (selectedIdx + 1) % items.length;
        renderPopup();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectedIdx = (selectedIdx - 1 + items.length) % items.length;
        renderPopup();
      } else if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        applyChoice(selectedIdx);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        hide();
      }
    };

    const onBlur = () => {
      window.setTimeout(hide, 120);
    };

    textarea.addEventListener('input', refresh);
    textarea.addEventListener('click', refresh);
    textarea.addEventListener('keydown', onKeydown, true);
    textarea.addEventListener('blur', onBlur);

    return () => {
      hide();
      textarea.removeEventListener('input', refresh);
      textarea.removeEventListener('click', refresh);
      textarea.removeEventListener('keydown', onKeydown, true);
      textarea.removeEventListener('blur', onBlur);
    };
  }

  // ---------- 3. Per-chat Mute / Notification settings ----------
  function settingsRecord(): Record<string, ConvSetting> {
    const out: Record<string, ConvSetting> = {};
    for (const [k, v] of convSettings.entries()) out[k] = v;
    return out;
  }

  let settingsVersion = 0;
  const pendingSettings = new Map<string, Promise<ConvSetting>>();
  async function loadConvSettings(): Promise<Record<string, ConvSetting>> {
    const version = settingsVersion;
    try {
      const res = await opts.api('/api/conversations/settings');
      if (version !== settingsVersion || pendingSettings.size) return settingsRecord();
      const raw = res?.settings ?? res ?? {};
      convSettings.clear();
      if (Array.isArray(raw)) {
        for (const row of raw) {
          if (row?.key) {
            const level: NotifyLevel =
              row.level === 'mentions' || row.level === 'none'
                ? row.level
                : row.muted
                  ? 'none'
                  : 'all';
            convSettings.set(String(row.key), { muted: Boolean(row.muted || level === 'none'), level });
          }
        }
      } else if (raw && typeof raw === 'object') {
        for (const [key, val] of Object.entries(raw as Record<string, any>)) {
          const level: NotifyLevel =
            val?.level === 'mentions' || val?.level === 'none'
              ? val.level
              : val?.muted
                ? 'none'
                : 'all';
          convSettings.set(key, { muted: Boolean(val?.muted || level === 'none'), level });
        }
      }
      opts.onSettingsChange?.(settingsRecord());
    } catch {}
    return settingsRecord();
  }

  function getConvSetting(convKey: string): ConvSetting {
    return convSettings.get(convKey) ?? { muted: false, level: 'all' };
  }

  // Serialize writes to each conversation so a slow response cannot undo a more recent choice.
  function setConvSetting(convKey: string, level: NotifyLevel): Promise<ConvSetting> {
    const write = async () => {
      const previous = getConvSetting(convKey);
      const next: ConvSetting = { muted: level === 'none', level };
      settingsVersion++;
      convSettings.set(convKey, next);
      opts.onSettingsChange?.(settingsRecord());
      try {
        await opts.api('/api/conversations/mute', { key: convKey, ...next });
        return next;
      } catch (err) {
        convSettings.set(convKey, previous);
        opts.onSettingsChange?.(settingsRecord());
        notify('Не удалось сохранить настройки уведомлений. ' + (err as Error).message);
        return previous;
      } finally { settingsVersion++; }
    };
    const job = (pendingSettings.get(convKey) ?? Promise.resolve()).then(write);
    pendingSettings.set(convKey, job);
    return job.finally(() => { if (pendingSettings.get(convKey) === job) pendingSettings.delete(convKey); });
  }

  function openMutePopover(anchor: HTMLElement, convKey: string): void {
    closePopovers();
    const cur = getConvSetting(convKey);
    const pop = document.createElement('div');
    pop.className = 'ux-pop ux-mute-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Уведомления чата');

    const choices: { level: NotifyLevel; title: string; desc: string }[] = [
      { level: 'all', title: 'Все сообщения', desc: 'Уведомлять обо всех новых сообщениях' },
      { level: 'mentions', title: 'Только @упоминания', desc: 'Только когда вас упомянули' },
      { level: 'none', title: 'Без звука', desc: 'Отключить уведомления в этом чате' },
    ];

    pop.innerHTML =
      `<div class="ux-mute-title">Уведомления</div>` +
      choices
        .map(
          (c) =>
            `<button type="button" class="ux-mute-opt${cur.level === c.level ? ' active' : ''}" data-level="${c.level}">` +
            `<span>${esc(c.title)}<small>${esc(c.desc)}</small></span>` +
            `<span class="ux-mute-radio" aria-hidden="true"></span>` +
            `</button>`,
        )
        .join('');

    pop.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
      if (!btn) return;
      const lvl = btn.dataset.level as NotifyLevel;
      void setConvSetting(convKey, lvl);
      closePopovers();
    });

    positionPopover(pop, anchor);
  }

  // ---------- 4. Topbar Inbox Popover (Mentions / Unread + Bookmarks) ----------
  async function saveBookmark(messageId: number): Promise<void> {
    await opts.api('/api/bookmarks', { messageId });
    opts.onBookmarkChange?.(messageId, true);
    notify('Сообщение добавлено в закладки');
  }

  async function removeBookmark(messageId: number): Promise<void> {
    await deleteRequest(`/api/bookmarks/${encodeURIComponent(String(messageId))}`);
    opts.onBookmarkChange?.(messageId, false);
  }

  function openInboxPopover(anchor: HTMLElement, initialTab: 'mentions' | 'bookmarks' = 'mentions'): void {
    closePopovers();
    let tab: 'mentions' | 'bookmarks' = initialTab;

    const pop = document.createElement('section');
    pop.className = 'ux-pop ux-inbox-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Входящие');
    pop.innerHTML =
      `<header class="ux-inbox-head">` +
      `<div class="ux-inbox-tabs" role="tablist">` +
      `<button type="button" class="ux-inbox-tab" role="tab" data-tab="mentions">Упоминания</button>` +
      `<button type="button" class="ux-inbox-tab" role="tab" data-tab="bookmarks">Закладки</button>` +
      `</div>` +
      `</header>` +
      `<div class="ux-inbox-body"></div>`;

    const bodyEl = pop.querySelector<HTMLElement>('.ux-inbox-body')!;
    const tabBtns = pop.querySelectorAll<HTMLButtonElement>('[data-tab]');

    // A response from a previously selected tab must not replace the current list.
    let revision = 0;
    const loadItems = async () => {
      const ticket = ++revision;
      const bookmarks = tab === 'bookmarks';
      bodyEl.innerHTML = '<div class="ux-inbox-empty" role="status">Загружаем…</div>';
      try {
        const rows = await (bookmarks ? opts.loadBookmarks() : opts.loadMentions());
        if (ticket !== revision || !pop.isConnected) return;
        bodyEl.innerHTML = rows.map(m => `
          <article class="ux-inbox-card" ${bookmarks ? 'data-bm-id="' + m.id + '"' : ''}>
            <div class="ux-inbox-card-head">
              <div class="ux-inbox-card-meta">
                <b>${esc(m.senderName)}</b><span>${esc(m.convName)}</span>
              </div>
              <time>${esc(formatShortTime(m.created))}</time>
            </div>
            <div class="ux-inbox-card-text">${esc(m.text || 'Вложение')}</div>
            <div class="ux-inbox-actions">
              <button type="button" class="ux-inbox-btn" data-jump-msg="${m.id}" data-jump-conv="${esc(m.convKey)}">Перейти</button>
              ${bookmarks ? `<button type="button" class="ux-inbox-btn danger" data-del-bm="${m.id}">Убрать из закладок</button>` : ''}
            </div>
          </article>`).join('') || `<div class="ux-inbox-empty">${bookmarks ? 'Сохранённых сообщений пока нет' : 'Упоминаний пока нет'}</div>`;
      } catch (err) {
        if (ticket === revision) bodyEl.innerHTML = `<div class="ux-inbox-empty">${esc((err as Error).message)}</div>`;
      }
    };

    const setTab = (next: 'mentions' | 'bookmarks') => {
      tab = next;
      tabBtns.forEach((b) => {
        const active = b.dataset.tab === tab;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      void loadItems();
    };

    pop.addEventListener('click', async (e) => {
      const target = e.target as HTMLElement;
      const tabBtn = target.closest<HTMLButtonElement>('[data-tab]');
      if (tabBtn?.dataset.tab) {
        setTab(tabBtn.dataset.tab as 'mentions' | 'bookmarks');
        return;
      }

      const jumpBtn = target.closest<HTMLElement>('[data-jump-msg]');
      if (jumpBtn) {
        const messageId = Number(jumpBtn.dataset.jumpMsg);
        const convKey = jumpBtn.dataset.jumpConv || undefined;
        closePopovers();
        opts.onJumpToMessage?.({ convKey, messageId });
        return;
      }

      const delBtn = target.closest<HTMLButtonElement>('[data-del-bm]');
      if (delBtn) {
        const messageId = Number(delBtn.dataset.delBm);
        delBtn.disabled = true;
        try {
          await removeBookmark(messageId);
          if (!delBtn.isConnected) return;
          delBtn.closest('.ux-inbox-card')?.remove();
          if (!bodyEl.querySelector('.ux-inbox-card')) {
            bodyEl.innerHTML = `<div class="ux-inbox-empty">Сохранённых сообщений пока нет</div>`;
          }
        } catch (err) {
          delBtn.disabled = false;
          notify('Не удалось удалить закладку: ' + (err as Error).message);
        }
      }
    });

    positionPopover(pop, anchor);
    setTab(tab);
  }

  // ---------- 5. Cozy / Compact density & Chat font size ----------
  let currentDensity: ChatDensity = store.get(DENSITY_KEY) === 'compact' ? 'compact' : 'cozy';
  let currentFontSize: number = clampFontSize(Number(store.get(FONT_SIZE_KEY) || 15));

  function applyAppearance(): void {
    document.body.classList.toggle('density-compact', currentDensity === 'compact');
    document.body.classList.toggle('density-cozy', currentDensity === 'cozy');
    document.body.classList.add('ux-font-scaled');
    document.body.style.setProperty('--chat-font-size', `${currentFontSize}px`);
  }

  function getDensity(): ChatDensity {
    return currentDensity;
  }

  function setDensity(density: ChatDensity): void {
    currentDensity = density === 'compact' ? 'compact' : 'cozy';
    store.set(DENSITY_KEY, currentDensity);
    applyAppearance();
  }

  function getFontSize(): number {
    return currentFontSize;
  }

  function setFontSize(px: number): void {
    currentFontSize = clampFontSize(px);
    store.set(FONT_SIZE_KEY, String(currentFontSize));
    applyAppearance();
  }

  function renderAppearanceControls(container: HTMLElement): void {
    container.innerHTML =
      `<div class="ux-appearance">` +
      `<div class="ux-appearance-group">` +
      `<div class="ux-appearance-label"><span>Отображение сообщений</span></div>` +
      `<div class="ux-seg">` +
      `<button type="button" class="ux-seg-btn${currentDensity === 'cozy' ? ' active' : ''}" data-density="cozy">Обычный</button>` +
      `<button type="button" class="ux-seg-btn${currentDensity === 'compact' ? ' active' : ''}" data-density="compact">Компактный</button>` +
      `</div>` +
      `</div>` +
      `<div class="ux-appearance-group">` +
      `<div class="ux-appearance-label"><span>Размер шрифта чата</span><b data-font-val>${currentFontSize}px</b></div>` +
      `<input class="ux-range" type="range" min="${MIN_FONT}" max="${MAX_FONT}" step="1" value="${currentFontSize}" aria-label="Размер шрифта чата">` +
      `</div>` +
      `</div>`;

    container.querySelectorAll<HTMLButtonElement>('[data-density]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.density as ChatDensity;
        setDensity(d);
        container.querySelectorAll<HTMLButtonElement>('[data-density]').forEach((b) => {
          b.classList.toggle('active', b.dataset.density === currentDensity);
        });
      });
    });

    const range = container.querySelector<HTMLInputElement>('.ux-range');
    const valEl = container.querySelector<HTMLElement>('[data-font-val]');
    range?.addEventListener('input', () => {
      setFontSize(Number(range.value));
      if (valEl) valEl.textContent = `${currentFontSize}px`;
    });
  }

  // Apply persisted appearance immediately on init
  applyAppearance();

  // ---------- 6. User Notes & Block / Unblock ----------
  async function loadNotes(): Promise<Record<number, string>> {
    try {
      const res = await opts.api('/api/users/notes');
      const raw = res?.notes ?? res ?? {};
      userNotes.clear();
      if (Array.isArray(raw)) {
        for (const row of raw) {
          if (row?.user != null) userNotes.set(Number(row.user), String(row.note ?? ''));
        }
      } else if (raw && typeof raw === 'object') {
        for (const [uid, note] of Object.entries(raw as Record<string, any>)) {
          userNotes.set(Number(uid), String(note ?? ''));
        }
      }
    } catch {}
    const out: Record<number, string> = {};
    for (const [k, v] of userNotes.entries()) out[k] = v;
    return out;
  }

  function getUserNote(userId: number): string {
    return userNotes.get(userId) ?? '';
  }

  async function saveUserNote(userId: number, note: string): Promise<void> {
    const trimmed = note.trim();
    await opts.api('/api/users/note', { user: userId, note: trimmed });
    if (trimmed) userNotes.set(userId, trimmed);
    else userNotes.delete(userId);
  }

  function renderUserNoteBox(userId: number): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'ux-note-box';
    wrap.innerHTML =
      `<div class="ux-note-head"><span>Заметка</span><span class="ux-note-status"></span></div>` +
      `<textarea class="ux-note-input" aria-label="Личная заметка" placeholder="Добавить заметку для себя…" maxlength="500"></textarea>`;

    const ta = wrap.querySelector<HTMLTextAreaElement>('.ux-note-input')!;
    const status = wrap.querySelector<HTMLElement>('.ux-note-status')!;
    ta.value = getUserNote(userId);
    let lastSaved = ta.value;

    const persist = async () => {
      const val = ta.value.trim();
      if (val === lastSaved) return;
      try {
        await saveUserNote(userId, val);
        lastSaved = val;
        status.textContent = 'Сохранено';
        window.setTimeout(() => {
          if (status.textContent === 'Сохранено') status.textContent = '';
        }, 1600);
      } catch (err) {
        notify('Не удалось сохранить заметку: ' + (err as Error).message);
      }
    };

    ta.addEventListener('blur', () => void persist());
    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        ta.blur();
      }
    });

    return wrap;
  }

  let blockVersion = 0;
  async function loadBlocked(): Promise<BlockedUser[]> {
    const version = blockVersion;
    const res = await opts.api('/api/users/blocked');
    const rows = Array.isArray(res) ? res : res?.blocked ?? [];
    const users: BlockedUser[] = rows.map((row: BlockedUser | number) =>
      typeof row === 'number' ? { id: row, username: 'Пользователь ' + row } : row);
    if (version === blockVersion) {
      blockedUsers.clear();
      for (const user of users) blockedUsers.add(user.id);
    }
    return users;
  }

  function isUserBlocked(userId: number): boolean {
    return blockedUsers.has(userId);
  }

  async function toggleBlockUser(userId: number): Promise<boolean> {
    const wasBlocked = blockedUsers.has(userId);
    if (wasBlocked) {
      await deleteRequest(`/api/users/block/${encodeURIComponent(String(userId))}`);
      blockVersion++;
      blockedUsers.delete(userId);
      opts.onBlockChange?.(userId, false);
      notify('Пользователь разблокирован');
      return false;
    } else {
      await opts.api('/api/users/block', { user: userId });
      blockVersion++;
      blockedUsers.add(userId);
      opts.onBlockChange?.(userId, true);
      notify('Пользователь заблокирован');
      return true;
    }
  }

  return {
    renderUnreadDivider,
    attachJumpToPresent,
    attachComposerAutocomplete,
    loadConvSettings,
    getConvSetting,
    setConvSetting,
    openMutePopover,
    openInboxPopover,
    saveBookmark,
    removeBookmark,
    getDensity,
    setDensity,
    getFontSize,
    setFontSize,
    renderAppearanceControls,
    loadNotes,
    getUserNote,
    saveUserNote,
    renderUserNoteBox,
    loadBlocked,
    isUserBlocked,
    toggleBlockUser,
    closePopovers,
  };
}
