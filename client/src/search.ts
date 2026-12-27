import './search.css';

export type SearchHasFilter = 'file' | 'image' | 'voice' | 'link';

export type SearchTarget = {
  peer?: string | number;
  group?: string | number;
  channel?: string | number;
};

export type SearchMessage = {
  id: string | number;
  sender: string | number;
  text: string;
  created: number;
  sname?: string;
  file?: { name: string; type?: string; media?: string | null } | null;
};

export type SearchOptions = {
  api: (path: string, body?: unknown) => Promise<any>;
  getTarget?: () => SearchTarget | null;
  getUserName?: (id: string | number) => string;
  getUserAvatar?: (id: string | number) => string | null | undefined;
  resolveUserId?: (username: string) => string | number | null;
  jumpToMessage?: (msgId: string, msg: SearchMessage) => void;
  toast?: (msg: string) => void;
  topbarContainer?: HTMLElement | null;
  panelContainer?: HTMLElement | null;
};

export type SearchApi = {
  mount: (topbarContainer: HTMLElement, panelContainer?: HTMLElement | null) => void;
  focus: () => void;
  close: () => void;
  clear: () => void;
  runSearch: () => Promise<void>;
  destroy: () => void;
};

const SEARCH_SVG =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';

const CLOSE_SVG =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
  '<path d="M18 6L6 18M6 6l12 12"/></svg>';

const FILE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';

const FILTER_CHIPS: { key: string; label: string; token: string }[] = [
  { key: 'from', label: 'От кого', token: 'from:' },
  { key: 'has:file', label: 'Файлы', token: 'has:file' },
  { key: 'has:image', label: 'Фото', token: 'has:image' },
  { key: 'has:voice', label: 'Голосовые', token: 'has:voice' },
  { key: 'has:link', label: 'Ссылки', token: 'has:link' },
];

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const escRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function formatDateTime(ts: number): string {
  const ms = ts < 1e12 ? ts * 1000 : ts;
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

type ParsedQuery = {
  text: string;
  from: string | null;
  has: SearchHasFilter | null;
};

function parseQuery(raw: string): ParsedQuery {
  let from: string | null = null;
  let has: SearchHasFilter | null = null;
  const parts: string[] = [];

  for (const token of raw.trim().split(/\s+/).filter(Boolean)) {
    const lower = token.toLowerCase();
    if (lower.startsWith('from:')) {
      const val = token.slice(5).replace(/^@/, '').trim();
      if (val) from = val;
      continue;
    }
    if (lower === 'has:file' || lower === 'has:image' || lower === 'has:voice' || lower === 'has:link') {
      has = lower.slice(4) as SearchHasFilter;
      continue;
    }
    parts.push(token);
  }

  return { text: parts.join(' '), from, has };
}

function highlightMatches(text: string, query: string): string {
  const safe = esc(text);
  const terms = query
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (!terms.length) return safe;
  const pattern = new RegExp(`(${terms.map(escRegex).join('|')})`, 'gi');
  return safe.replace(pattern, '<mark class="srch-hl">$1</mark>');
}

function defaultScrollAndFlash(msgId: string, toast?: (s: string) => void): void {
  const el = document.querySelector<HTMLElement>(`[data-mid="${cssEscape(msgId)}"]`);
  if (!el) {
    toast?.('Сообщение выше в истории или в другом чате');
    return;
  }
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.remove('srch-jump-flash');
  void el.offsetWidth;
  el.classList.add('srch-jump-flash');
}

export function initSearch(opts: SearchOptions): SearchApi {
  let wrapEl: HTMLElement | null = null;
  let boxEl: HTMLElement | null = null;
  let inputEl: HTMLInputElement | null = null;
  let clearBtn: HTMLButtonElement | null = null;
  let dropdownEl: HTMLElement | null = null;
  let panelEl: HTMLElement | null = null;
  let summaryEl: HTMLElement | null = null;
  let hitsEl: HTMLElement | null = null;
  let filtersEl: HTMLElement | null = null;
  let resultsEl: HTMLElement | null = null;

  let isOpen = false;
  let mountedFor = '';
  let reqSeq = 0;
  let debounceTimer = 0;
  let loadedMessages: SearchMessage[] = [];
  let totalHits = 0;
  let lastParsed: ParsedQuery = { text: '', from: null, has: null };

  const closeDropdown = () => {
    dropdownEl?.remove();
    dropdownEl = null;
  };

  const syncBoxState = () => {
    if (!boxEl || !inputEl || !clearBtn) return;
    const hasVal = inputEl.value.trim().length > 0;
    boxEl.classList.toggle('has-value', hasVal);
    clearBtn.hidden = !hasVal;
    updateDropdownChips();
  };

  const updateDropdownChips = () => {
    if (!dropdownEl || !inputEl) return;
    const parsed = parseQuery(inputEl.value);
    dropdownEl.querySelectorAll<HTMLElement>('.srch-chip').forEach((btn) => {
      const key = btn.dataset.chip || '';
      const active =
        (key === 'from' && Boolean(parsed.from)) ||
        (key.startsWith('has:') && parsed.has === key.slice(4));
      btn.classList.toggle('on', active);
    });
  };

  const applyFilterChip = (token: string) => {
    if (!inputEl) return;
    const raw = inputEl.value;
    if (token === 'from:') {
      if (!/(^|\s)from:/i.test(raw)) {
        inputEl.value = (raw.trim() ? raw.trim() + ' ' : '') + 'from:';
      }
      inputEl.focus();
      inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
      syncBoxState();
      return;
    }

    // Toggle has:* chip (only one has:* active at a time)
    const regex = new RegExp(`(^|\\s)${escRegex(token)}(?=\\s|$)`, 'i');
    if (regex.test(raw)) {
      inputEl.value = raw.replace(regex, ' ').replace(/\s+/g, ' ').trim();
    } else {
      const stripped = raw.replace(/(^|\s)has:(file|image|voice|link)(?=\s|$)/gi, ' ').replace(/\s+/g, ' ').trim();
      inputEl.value = (stripped ? stripped + ' ' : '') + token;
    }
    syncBoxState();
    inputEl.focus();
    void runSearch();
  };

  const openDropdown = () => {
    if (!boxEl || dropdownEl) return;
    wrapEl?.classList.add('searching');
    const dd = document.createElement('div');
    dd.className = 'srch-dropdown';
    dd.setAttribute('role', 'listbox');
    dd.innerHTML = `
      <div class="srch-dd-title">Фильтры поиска</div>
      <div class="srch-chips">
        ${FILTER_CHIPS.map(
          (c) => `<button type="button" class="srch-chip" data-chip="${esc(c.key)}" data-token="${esc(c.token)}">${esc(c.label)}</button>`
        ).join('')}
      </div>
      <div class="srch-dd-hint">Нажмите Enter для поиска по чату</div>
    `;
    document.body.appendChild(dd);
    dropdownEl = dd;

    const r = boxEl.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.right - dd.offsetWidth, window.innerWidth - dd.offsetWidth - 8));
    const top = Math.max(8, Math.min(r.bottom + 6, window.innerHeight - dd.offsetHeight - 8));
    dd.style.left = `${left}px`;
    dd.style.top = `${top}px`;

    dd.addEventListener('mousedown', (ev) => {
      // Prevent blur on input while clicking a chip
      ev.preventDefault();
    });
    dd.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('.srch-chip');
      if (!btn?.dataset.token) return;
      applyFilterChip(btn.dataset.token);
    });

    updateDropdownChips();
  };

  const renderActiveFilters = (parsed: ParsedQuery) => {
    if (!filtersEl) return;
    const tags: string[] = [];
    if (parsed.from) {
      tags.push(
        `<span class="srch-active-tag">from:${esc(parsed.from)}<button type="button" data-rm-filter="from" aria-label="Убрать фильтр">×</button></span>`
      );
    }
    if (parsed.has) {
      tags.push(
        `<span class="srch-active-tag">has:${esc(parsed.has)}<button type="button" data-rm-filter="has" aria-label="Убрать фильтр">×</button></span>`
      );
    }
    filtersEl.innerHTML = tags.join('');
  };

  const renderResults = (append = false) => {
    if (!resultsEl || !summaryEl || !hitsEl) return;
    hitsEl.textContent = String(totalHits);

    if (!loadedMessages.length) {
      resultsEl.innerHTML = `<div class="srch-state">${SEARCH_SVG}<span>Ничего не найдено</span></div>`;
      return;
    }

    const cardsHtml = loadedMessages
      .map((m) => {
        const mid = String(m.id);
        const author = opts.getUserName ? opts.getUserName(m.sender) : m.sname || String(m.sender);
        const avUrl = opts.getUserAvatar?.(m.sender);
        const avHtml = avUrl ? `<img src="${esc(avUrl)}" alt="">` : esc((author || '?').slice(0, 1).toUpperCase());
        const textHtml = m.text
          ? `<p class="srch-card-text">${highlightMatches(m.text, lastParsed.text)}</p>`
          : '';
        const attHtml = m.file?.name
          ? `<div class="srch-card-att">${FILE_SVG}<span>${esc(m.file.name)}</span></div>`
          : '';
        return `
          <article class="srch-card" data-srch-mid="${esc(mid)}">
            <div class="srch-card-head">
              <span class="srch-card-av">${avHtml}</span>
              <span class="srch-card-author">${esc(author)}</span>
              <time class="srch-card-time">${esc(formatDateTime(m.created))}</time>
              <button type="button" class="srch-jump" data-srch-jump="${esc(mid)}">Перейти</button>
            </div>
            ${textHtml}
            ${attHtml}
          </article>
        `;
      })
      .join('');

    const moreHtml =
      loadedMessages.length < totalHits
        ? `<button type="button" class="srch-more" data-srch-more>Загрузить ещё (${totalHits - loadedMessages.length})</button>`
        : '';

    const prevScroll = append ? resultsEl.scrollTop : 0;
    resultsEl.innerHTML = cardsHtml + moreHtml;
    if (append) resultsEl.scrollTop = prevScroll;
  };

  const fetchPage = async (before?: string | number) => {
    if (!inputEl || !panelEl || !resultsEl || !hitsEl) return;
    const parsed = parseQuery(inputEl.value);
    if (!parsed.text && !parsed.from && !parsed.has) {
      close();
      return;
    }
    lastParsed = parsed;

    const mySeq = ++reqSeq;
    isOpen = true;
    panelEl.classList.add('open');
    renderActiveFilters(parsed);

    if (!before) {
      loadedMessages = [];
      totalHits = 0;
      hitsEl.textContent = '…';
      resultsEl.innerHTML = '<div class="srch-state">Поиск…</div>';
    }

    const params = new URLSearchParams();
    if (parsed.text) params.set('q', parsed.text);
    if (parsed.from) {
      const resolved = opts.resolveUserId ? opts.resolveUserId(parsed.from) : null;
      params.set('from', String(resolved ?? parsed.from));
    }
    if (parsed.has) params.set('has', parsed.has);
    if (before !== undefined) params.set('before', String(before));
    params.set('limit', '25');

    const target = opts.getTarget?.();
    if (target?.peer !== undefined && target.peer !== '') params.set('peer', String(target.peer));
    if (target?.group !== undefined && target.group !== '') params.set('group', String(target.group));
    if (target?.channel !== undefined && target.channel !== '') params.set('channel', String(target.channel));

    try {
      const res = await opts.api(`/api/messages/search?${params.toString()}`);
      if (mySeq !== reqSeq) return;
      const page: SearchMessage[] = Array.isArray(res?.messages) ? res.messages : [];
      if (!before) totalHits = typeof res?.total === 'number' ? res.total : page.length;
      loadedMessages = before ? [...loadedMessages, ...page] : page;
      renderResults(Boolean(before));
    } catch (err) {
      if (mySeq !== reqSeq) return;
      hitsEl.textContent = '0';
      resultsEl.innerHTML = `<div class="srch-state"><span>${esc((err as Error)?.message || 'Ошибка поиска')}</span></div>`;
    }
  };

  const runSearch = async (): Promise<void> => {
    closeDropdown();
    await fetchPage();
  };

  const close = (): void => {
    isOpen = false;
    ++reqSeq;
    window.clearTimeout(debounceTimer);
    wrapEl?.classList.remove('searching');
    closeDropdown();
    panelEl?.classList.remove('open');
  };

  const clear = (): void => {
    window.clearTimeout(debounceTimer);
    if (inputEl) inputEl.value = '';
    loadedMessages = [];
    totalHits = 0;
    syncBoxState();
    close();
  };

  const focus = (): void => {
    if (!inputEl) return;
    wrapEl?.classList.add('searching');
    inputEl.focus();
    inputEl.select();
    openDropdown();
  };

  const onDocMouseDown = (ev: MouseEvent) => {
    const t = ev.target as Node | null;
    if (dropdownEl && t && !dropdownEl.contains(t) && !wrapEl?.contains(t)) {
      closeDropdown();
      if (!isOpen) wrapEl?.classList.remove('searching');
    }
  };

  const onDocKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && (dropdownEl || isOpen)) {
      if (dropdownEl) {
        closeDropdown();
      } else if (isOpen) {
        close();
      }
    }
  };

  const destroy = (): void => {
    close();
    mountedFor = '';
    document.removeEventListener('mousedown', onDocMouseDown, true);
    document.removeEventListener('keydown', onDocKeyDown, true);
    wrapEl?.remove();
    panelEl?.remove();
    wrapEl = null;
    boxEl = null;
    inputEl = null;
    clearBtn = null;
    panelEl = null;
    summaryEl = null;
    hitsEl = null;
    filtersEl = null;
    resultsEl = null;
  };

  const mount = (topbarContainer: HTMLElement, panelContainer?: HTMLElement | null): void => {
    const target = JSON.stringify(opts.getTarget?.());
    if (target === mountedFor && wrapEl && panelEl?.isConnected) {
      topbarContainer.append(wrapEl);
      return;
    }
    destroy();
    mountedFor = target;
    const wrap = document.createElement('div');
    wrap.className = 'srch-wrap';
    wrap.innerHTML = `
      <div class="srch-box">
        <span class="srch-ic">${SEARCH_SVG}</span>
        <input type="text" class="srch-input" placeholder="Поиск" enterkeyhint="search" autocomplete="off" spellcheck="false" aria-label="Поиск сообщений">
        <button type="button" class="srch-clear" hidden title="Очистить" aria-label="Очистить поиск">${CLOSE_SVG}</button>
      </div>
      <button type="button" class="srch-cancel" aria-label="Закрыть поиск">${CLOSE_SVG}</button>
    `;
    wrap.querySelector('.srch-cancel')?.addEventListener('click', close);
    topbarContainer.appendChild(wrap);

    const panel = document.createElement('aside');
    panel.className = panelContainer ? 'srch-panel inline' : 'srch-panel';
    panel.setAttribute('aria-label', 'Результаты поиска');
    panel.innerHTML = `
      <header class="srch-panel-head">
        <span class="srch-panel-summary">Результаты поиска <span class="srch-hits-badge">0</span></span>
        <button type="button" class="ibtn" data-srch-close aria-label="Закрыть поиск">${CLOSE_SVG}</button>
      </header>
      <div class="srch-panel-filters"></div>
      <div class="srch-results"></div>
    `;
    (panelContainer || document.body).appendChild(panel);

    wrapEl = wrap;
    boxEl = wrap.querySelector<HTMLElement>('.srch-box')!;
    inputEl = wrap.querySelector<HTMLInputElement>('.srch-input')!;
    clearBtn = wrap.querySelector<HTMLButtonElement>('.srch-clear')!;
    panelEl = panel;
    summaryEl = panel.querySelector<HTMLElement>('.srch-panel-summary')!;
    hitsEl = panel.querySelector<HTMLElement>('.srch-hits-badge')!;
    filtersEl = panel.querySelector<HTMLElement>('.srch-panel-filters')!;
    resultsEl = panel.querySelector<HTMLElement>('.srch-results')!;

    inputEl.addEventListener('focus', () => {
      openDropdown();
    });

    inputEl.addEventListener('input', () => {
      syncBoxState();
      if (isOpen) {
        window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(() => {
          if (inputEl && inputEl.value.trim()) void fetchPage();
          else close();
        }, 320);
      }
    });

    inputEl.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) {
        ev.preventDefault();
        window.clearTimeout(debounceTimer);
        void runSearch();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        if (dropdownEl) closeDropdown();
        else close();
        inputEl?.blur();
      }
    });

    clearBtn.addEventListener('click', () => {
      clear();
      inputEl?.focus();
    });

    panel.querySelector('[data-srch-close]')?.addEventListener('click', close);

    filtersEl.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-rm-filter]');
      if (!btn || !inputEl) return;
      const which = btn.dataset.rmFilter;
      if (which === 'from') {
        inputEl.value = inputEl.value.replace(/(^|\s)from:\S+/gi, ' ').replace(/\s+/g, ' ').trim();
      } else if (which === 'has') {
        inputEl.value = inputEl.value.replace(/(^|\s)has:(file|image|voice|link)(?=\s|$)/gi, ' ').replace(/\s+/g, ' ').trim();
      }
      syncBoxState();
      if (inputEl.value.trim()) void fetchPage();
      else close();
    });

    resultsEl.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;

      const jumpBtn = target.closest<HTMLElement>('[data-srch-jump]');
      if (jumpBtn) {
        const msgId = jumpBtn.dataset.srchJump!;
        const msg = loadedMessages.find((m) => String(m.id) === msgId);
        close();
        if (opts.jumpToMessage && msg) {
          opts.jumpToMessage(msgId, msg);
        } else {
          defaultScrollAndFlash(msgId, opts.toast);
        }
        return;
      }

      const moreBtn = target.closest<HTMLButtonElement>('[data-srch-more]');
      if (moreBtn && !moreBtn.disabled && loadedMessages.length) {
        moreBtn.disabled = true;
        moreBtn.textContent = 'Загрузка…';
        const last = loadedMessages[loadedMessages.length - 1];
        void fetchPage(last.id);
      }
    });

    document.addEventListener('mousedown', onDocMouseDown, true);
    document.addEventListener('keydown', onDocKeyDown, true);
    syncBoxState();
  };

  if (opts.topbarContainer) {
    mount(opts.topbarContainer, opts.panelContainer);
  }

  return {
    mount,
    focus,
    close,
    clear,
    runSearch,
    destroy,
  };
}
