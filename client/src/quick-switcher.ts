import './quick-switcher.css';

export type QuickSwitcherItemType = 'dm' | 'group' | 'server' | 'channel' | 'voice' | 'friend';

export type QuickSwitcherItem = {
  id: string;
  type: QuickSwitcherItemType;
  name: string;
  subtitle?: string;
  unread?: number;
  online?: boolean;
  onSelect: () => void;
};

export type QuickSwitcherOptions = {
  getItems: () => QuickSwitcherItem[];
  onOpenSearch?: () => void;
  onOpenSettings?: () => void;
  onCycleConv?: (dir: -1 | 1) => void;
  onToggleMute?: () => void;
  onToggleDeafen?: () => void;
  esc?: (s: string) => string;
};

export type QuickSwitcherApi = {
  open: () => void;
  openShortcuts: () => void;
  close: () => void;
  destroy: () => void;
};

const defaultEsc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const TYPE_META: Record<QuickSwitcherItemType, { badge: string; label: string }> = {
  channel: { badge: '#', label: 'Канал' },
  voice: { badge: '🔊', label: 'Голос' },
  dm: { badge: '@', label: 'ЛС' },
  friend: { badge: '@', label: 'Друг' },
  group: { badge: '👥', label: 'Группа' },
  server: { badge: '★', label: 'Сервер' },
};

function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (!q) return 1;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 600 - (t.length - q.length);
  const subIdx = t.indexOf(q);
  if (subIdx !== -1) return 350 - subIdx * 4 - (t.length - q.length);

  // Subsequence fuzzy match
  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      streak++;
      const atBoundary = ti === 0 || /[\s_\-./]/.test(t[ti - 1]!);
      score += 10 + streak * 6 + (atBoundary ? 15 : 0);
    } else {
      streak = 0;
    }
  }
  return qi === q.length ? score : 0;
}

const SHORTCUTS: { desc: string; keys: string[] }[] = [
  { desc: 'Быстрый переход', keys: ['Ctrl', 'K'] },
  { desc: 'Поиск сообщений', keys: ['Ctrl', 'F'] },
  { desc: 'Предыдущий чат / канал', keys: ['Alt', '↑'] },
  { desc: 'Следующий чат / канал', keys: ['Alt', '↓'] },
  { desc: 'Микрофон', keys: ['Ctrl', 'Shift', 'M'] },
  { desc: 'Звук звонка', keys: ['Ctrl', 'Shift', 'D'] },
  { desc: 'Настройки', keys: ['Ctrl', ','] },
  { desc: 'Горячие клавиши', keys: ['Ctrl', '/'] },
  { desc: 'Изменить последнее сообщение', keys: ['↑'] },
  { desc: 'Отправить сообщение', keys: ['Ctrl', 'Enter'] },
  { desc: 'Перенос строки', keys: ['Shift', 'Enter'] },
  { desc: 'Закрыть окно', keys: ['Esc'] },
];

export function initQuickSwitcher(opts: QuickSwitcherOptions): QuickSwitcherApi {
  const esc = opts.esc ?? defaultEsc;
  let activeOverlay: HTMLDialogElement | null = null;
  let activeMode: 'switcher' | 'shortcuts' | null = null;

  function close(): void {
    if (activeOverlay) {
      activeOverlay.close();
      activeOverlay.remove();
      activeOverlay = null;
      activeMode = null;
    }
  }

  function makeDialog(title: string) {
    const overlay = document.createElement('dialog');
    overlay.className = 'qs-overlay';
    overlay.setAttribute('aria-label', title);
    overlay.addEventListener('cancel', e => { e.preventDefault(); close(); });
    overlay.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }, true);
    overlay.addEventListener('pointerdown', e => { if (e.target === overlay) close(); });
    return overlay;
  }

  function open(): void {
    if (activeMode === 'switcher') {
      close();
      return;
    }
    close();
    activeMode = 'switcher';

    const overlay = makeDialog('Быстрый переход');
    overlay.innerHTML =
      `<section class="qs-modal">` +
      `<div class="qs-input-wrap">` +
      `<input class="qs-input" type="text" role="combobox" aria-label="Беседа или канал" aria-expanded="true" aria-controls="qs-results" placeholder="Куда перейти?" autocomplete="off" spellcheck="false">` +
      `<button type="button" class="ks-close" aria-label="Закрыть">×</button>` +
      `</div>` +
      `<div class="qs-list" id="qs-results" role="listbox" aria-label="Результаты"></div>` +
      `<footer class="qs-foot">` +
      `<span><kbd>↑</kbd> <kbd>↓</kbd> выбор &nbsp; <kbd>Enter</kbd> открыть &nbsp; <kbd>Esc</kbd> закрыть</span>` +
      `<span><b>#</b> канал · <b>@</b> друг · <b>!</b> голос · <b>*</b> сервер</span>` +
      `</footer>` +
      `</section>`;

    const input = overlay.querySelector<HTMLInputElement>('.qs-input')!;
    const listEl = overlay.querySelector<HTMLElement>('.qs-list')!;
    let filtered: QuickSwitcherItem[] = [];
    let selectedIdx = 0;

    const filterAndRender = () => {
      const raw = input.value.trim();
      let typeFilter: QuickSwitcherItemType[] | null = null;
      let query = raw;

      if (raw.startsWith('#')) {
        typeFilter = ['channel'];
        query = raw.slice(1).trim();
      } else if (raw.startsWith('@')) {
        typeFilter = ['dm', 'friend'];
        query = raw.slice(1).trim();
      } else if (raw.startsWith('!')) {
        typeFilter = ['voice'];
        query = raw.slice(1).trim();
      } else if (raw.startsWith('*')) {
        typeFilter = ['server'];
        query = raw.slice(1).trim();
      }

      const items = opts.getItems();
      const scored: { item: QuickSwitcherItem; score: number }[] = [];

      for (const item of items) {
        if (typeFilter && !typeFilter.includes(item.type)) continue;
        if (!query) {
          // Prioritize unread conversations when query is empty
          const base = (item.unread ? 500 + item.unread : 0) + (item.online ? 20 : 0);
          scored.push({ item, score: base + 1 });
        } else {
          const sName = fuzzyScore(query, item.name);
          const sSub = item.subtitle ? Math.floor(fuzzyScore(query, item.subtitle) * 0.7) : 0;
          const best = Math.max(sName, sSub);
          if (best > 0) {
            scored.push({ item, score: best + (item.unread ? 30 : 0) });
          }
        }
      }

      scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
      filtered = scored.slice(0, 30).map((s) => s.item);
      if (selectedIdx >= filtered.length) selectedIdx = Math.max(0, filtered.length - 1);
      renderList();
    };

    const renderList = () => {
      if (!filtered.length) {
        input.removeAttribute('aria-activedescendant');
        listEl.innerHTML = `<div class="qs-empty">Ничего не найдено</div>`;
        return;
      }
      listEl.innerHTML = filtered
        .map((item, idx) => {
          const meta = TYPE_META[item.type] ?? TYPE_META.dm;
          const unreadHtml = item.unread && item.unread > 0
            ? `<span class="qs-unread">${item.unread > 99 ? '99+' : item.unread}</span>`
            : '';
          const onlineDot = item.online ? `<span class="qs-badge-dot" aria-hidden="true"></span>` : '';
          const subHtml = item.subtitle ? `<span class="qs-sub">${esc(item.subtitle)}</span>` : '';
          return (
            `<button type="button" class="qs-item${idx === selectedIdx ? ' active' : ''}" id="qs-result-${idx}" tabindex="-1" role="option" aria-selected="${idx === selectedIdx}" data-qs-idx="${idx}">` +
            `<span class="qs-badge">${meta.badge}${onlineDot}</span>` +
            `<span class="qs-meta"><span class="qs-name">${esc(item.name)}</span>${subHtml}</span>` +
            `${unreadHtml}` +
            `<span class="qs-type-tag">${esc(meta.label)}</span>` +
            `</button>`
          );
        })
        .join('');

      input.setAttribute('aria-activedescendant', 'qs-result-' + selectedIdx);
      const activeBtn = listEl.querySelector<HTMLElement>('.qs-item.active');
      activeBtn?.scrollIntoView({ block: 'nearest' });
    };

    const pick = (idx: number) => {
      const target = filtered[idx];
      if (!target) return;
      close();
      target.onSelect();
    };

    input.addEventListener('input', () => {
      selectedIdx = 0;
      filterAndRender();
    });

    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (filtered.length) {
          selectedIdx = (selectedIdx + 1) % filtered.length;
          renderList();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filtered.length) {
          selectedIdx = (selectedIdx - 1 + filtered.length) % filtered.length;
          renderList();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        pick(selectedIdx);
      }
    });

    listEl.addEventListener('mousemove', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-qs-idx]');
      if (!btn) return;
      const idx = Number(btn.dataset.qsIdx);
      if (idx !== selectedIdx) {
        selectedIdx = idx;
        const prev = listEl.querySelector('.qs-item.active');
        prev?.classList.remove('active');
        prev?.setAttribute('aria-selected', 'false');
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', btn.id);
      }
    });

    listEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-qs-idx]');
      if (btn) pick(Number(btn.dataset.qsIdx));
    });

    overlay.querySelector('.ks-close')?.addEventListener('click', close);
    document.body.appendChild(overlay);
    activeOverlay = overlay;
    overlay.showModal();
    filterAndRender();
    input.focus();
  }

  function openShortcuts(): void {
    if (activeMode === 'shortcuts') {
      close();
      return;
    }
    close();
    activeMode = 'shortcuts';

    const overlay = makeDialog('Горячие клавиши');
    const rows = SHORTCUTS.map(
      (s) =>
        `<div class="ks-row">` +
        `<span class="ks-desc">${esc(s.desc)}</span>` +
        `<span class="ks-keys">${s.keys.map((k) => `<kbd class="ks-kbd">${esc(k)}</kbd>`).join('')}</span>` +
        `</div>`,
    ).join('');

    overlay.innerHTML =
      `<section class="ks-modal">` +
      `<header class="ks-head"><h3>Горячие клавиши</h3><button type="button" class="ks-close" aria-label="Закрыть">×</button></header>` +
      `<div class="ks-grid">${rows}</div>` +
      `</section>`;

    overlay.querySelector('.ks-close')?.addEventListener('click', close);
    document.body.appendChild(overlay);
    activeOverlay = overlay;
    overlay.showModal();
  }

  const onGlobalKeydown = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    if (e.defaultPrevented || e.isComposing || (!mod && !e.altKey)) return;
    if (mod && !e.altKey && !e.shiftKey && (e.key === '/' || e.code === 'Slash')) {
      e.preventDefault();
      openShortcuts();
      return;
    }
    const blocked = document.querySelector('.settings, .dlg-bg, .tp-modal-backdrop, .tp-drawer, .srv-modal-bg, .lightbox');
    if (blocked && !e.shiftKey) return;
    if (mod && !e.altKey && !e.shiftKey && (e.key === ',' || e.code === 'Comma') && opts.onOpenSettings) {
      e.preventDefault();
      close();
      opts.onOpenSettings();
      return;
    }

    if (mod && !e.altKey && !e.shiftKey && (key === 'k' || e.code === 'KeyK')) {
      e.preventDefault();
      open();
      return;
    }

    if (mod && !e.altKey && !e.shiftKey && (key === 'f' || e.code === 'KeyF')) {
      if (opts.onOpenSearch) {
        e.preventDefault();
        close();
        opts.onOpenSearch();
      }
      return;
    }

    if (mod && e.shiftKey && !e.altKey && (key === 'm' || e.code === 'KeyM')) {
      if (opts.onToggleMute) {
        e.preventDefault();
        opts.onToggleMute();
      }
      return;
    }

    if (mod && e.shiftKey && !e.altKey && (key === 'd' || e.code === 'KeyD')) {
      if (opts.onToggleDeafen) {
        e.preventDefault();
        opts.onToggleDeafen();
      }
      return;
    }

    if (!activeOverlay && e.altKey && !mod && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      if (opts.onCycleConv) {
        e.preventDefault();
        opts.onCycleConv(e.key === 'ArrowUp' ? -1 : 1);
      }
    }
  };

  window.addEventListener('keydown', onGlobalKeydown);

  return {
    open,
    openShortcuts,
    close,
    destroy: () => {
      close();
      window.removeEventListener('keydown', onGlobalKeydown);
    },
  };
}
