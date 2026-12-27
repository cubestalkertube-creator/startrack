import './msg-edit-pin.css';

export type EditableMessage = {
  id: string | number;
  sender: string | number;
  text: string;
  created?: number;
  edited?: number | null;
  pinned?: boolean;
  poll?: unknown;
  kind?: string | null;
  sname?: string;
  file?: { name: string; type?: string } | null;
};

export type PinTarget = {
  peer?: string | number;
  group?: string | number;
  channel?: string | number;
};

export type ForwardTarget = {
  type: 'dm' | 'group' | 'channel';
  id: string | number;
  name: string;
  subtitle?: string;
  avatarUrl?: string | null;
};

export type MsgEditPinOptions = {
  api: (path: string, body?: unknown) => Promise<any>;
  apiDelete?: (path: string) => Promise<any>;
  server?: () => string;
  token?: () => string;
  me: () => string | number;
  getMessages: () => EditableMessage[];
  getForwardTargets?: (hasFile: boolean) => ForwardTarget[];
  onForwarded?: (message: any) => void;
  getUserName?: (id: string | number) => string;
  getUserAvatar?: (id: string | number) => string | null | undefined;
  renderText?: (text: string) => string;
  jumpToMessage?: (msgId: string) => void;
  toast?: (msg: string) => void;
  onEdited?: (msgId: string, text: string, edited: number) => void;
  onEditEnd?: () => void;
  enterSends?: () => boolean;
  canUnpin?: () => boolean;
  onPinChange?: (msgId: string, pinned: boolean) => void;
  onBookmarkChange?: (msgId: string, saved: boolean) => void;
};

export type MsgEditPinApi = {
  startEdit: (msgId: string, currentText: string, msgEl: HTMLElement) => void;
  cancelEdit: () => void;
  editLastOwnMessage: () => boolean;
  onMessageEdited: (ev: { id: string | number; text: string; edited: number }) => void;
  renderEditedBadge: (edited?: number | null) => string;
  togglePin: (msgId: string, pinned: boolean) => Promise<void>;
  openPinsPopover: (anchorEl: HTMLElement, target: PinTarget) => Promise<void>;
  onPinUpdate: (ev: { id: string | number; pinned: boolean }) => void;
  openForwardModal: (msgId: string) => void;
  toggleBookmark: (msgId: string, saved: boolean) => Promise<boolean>;
  closeAll: () => void;
};

const CLOSE_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
  '<path d="M18 6L6 18M6 6l12 12"/></svg>';

const PIN_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';

const FILE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const coerceId = (id: string | number): string | number => {
  if (typeof id === 'number') return id;
  return /^\d+$/.test(id) ? Number(id) : id;
};

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function formatFullTimestamp(ts: number): string {
  const ms = ts < 1e12 ? ts * 1000 : ts;
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function formatShortTime(ts?: number): string {
  if (!ts) return '';
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  try {
    if (sameDay) {
      return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
  } catch {
    return d.toLocaleDateString();
  }
}

function defaultJumpToMessage(msgId: string, toast?: (s: string) => void): void {
  const el = document.querySelector<HTMLElement>(`[data-mid="${cssEscape(msgId)}"]`);
  if (!el) {
    toast?.('Сообщение выше в истории или уже удалено');
    return;
  }
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.remove('mep-jump-flash');
  void el.offsetWidth;
  el.classList.add('mep-jump-flash');
}

export function initMsgEditPin(opts: MsgEditPinOptions): MsgEditPinApi {
  let activeEditCleanup: (() => void) | null = null;
  let activePinsClose: (() => void) | null = null;
  let activePinsAnchor: HTMLElement | null = null;
  let activePinsEl: HTMLElement | null = null;
  let activeModalClose: (() => void) | null = null;

  const renderEditedBadge = (edited?: number | null): string => {
    if (!edited) return '';
    const full = formatFullTimestamp(edited);
    return `<span class="mep-edited" title="Изменено: ${esc(full)}" aria-label="Изменено ${esc(full)}">(изменено)</span>`;
  };

  const applyMessageTextToDom = (msgEl: HTMLElement, text: string, edited?: number | null): void => {
    let p = msgEl.querySelector<HTMLParagraphElement>(':scope > p');
    if (!p) {
      p = document.createElement('p');
      const tools = msgEl.querySelector('.msg-tools');
      if (tools) msgEl.insertBefore(p, tools);
      else msgEl.appendChild(p);
    }
    const html = opts.renderText ? opts.renderText(text) : esc(text);
    const badge = renderEditedBadge(edited);
    // Preserve receipt icon if present inside <p>
    const receipt = p.querySelector('.msg-receipt')?.outerHTML ?? '';
    p.innerHTML = `${html}${badge}${receipt}`;
  };

  const cancelEdit = (): void => {
    activeEditCleanup?.();
    activeEditCleanup = null;
  };

  const startEdit = (msgId: string, currentText: string, msgEl: HTMLElement): void => {
    cancelEdit();

    const p = msgEl.querySelector<HTMLElement>(':scope > p, :scope > .md-body');
    const prevDisplay = p ? p.style.display : '';
    if (p) p.style.display = 'none';

    const wrap = document.createElement('div');
    wrap.className = 'mep-editor';
    wrap.dataset.editMsg = msgId;
    wrap.innerHTML = `
      <div class="mep-editor-box">
        <textarea rows="1" maxlength="4000" spellcheck="true" aria-label="Редактировать сообщение"></textarea>
      </div>
      <div class="mep-editor-hint">
        <button type="button" data-ed="cancel">Отмена<span> · Esc</span></button>
        <button type="button" data-ed="save">Сохранить<span> · ${opts.enterSends?.() === false ? 'Ctrl + ' : ''}Enter</span></button>
      </div>
      <div class="mep-editor-err" hidden></div>
    `;

    const ta = wrap.querySelector<HTMLTextAreaElement>('textarea')!;
    const cancelBtn = wrap.querySelector<HTMLButtonElement>('[data-ed="cancel"]')!;
    const saveBtn = wrap.querySelector<HTMLButtonElement>('[data-ed="save"]')!;
    const errEl = wrap.querySelector<HTMLElement>('.mep-editor-err')!;

    ta.value = currentText;

    const autoResize = () => {
      ta.style.height = 'auto';
      ta.style.height = Math.min(260, Math.max(24, ta.scrollHeight)) + 'px';
    };

    let saving = false;

    const cleanup = () => {
      const visible = wrap.isConnected;
      wrap.remove();
      if (p) p.style.display = prevDisplay;
      if (visible && opts.onEditEnd) queueMicrotask(opts.onEditEnd);
      if (activeEditCleanup === cleanup) activeEditCleanup = null;
    };
    activeEditCleanup = cleanup;

    const save = async () => {
      if (saving) return;
      const next = ta.value.trim();
      if (!next) {
        errEl.textContent = 'Сообщение не может быть пустым';
        errEl.hidden = false;
        return;
      }
      if (next === currentText.trim()) {
        cleanup();
        return;
      }
      saving = true;
      ta.disabled = true;
      saveBtn.disabled = true;
      cancelBtn.disabled = true;
      errEl.hidden = true;

      try {
        const res = await opts.api('/api/messages/edit', {
          id: coerceId(msgId),
          text: next,
        });
        const finalText = typeof res?.text === 'string' ? res.text : next;
        const editedTs = typeof res?.edited === 'number' ? res.edited : Date.now();
        cleanup();
        if (opts.onEdited) opts.onEdited(msgId, finalText, editedTs);
        else applyMessageTextToDom(msgEl, finalText, editedTs);
      } catch (err) {
        saving = false;
        ta.disabled = false;
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
        errEl.textContent = (err as Error)?.message || 'Не удалось сохранить изменения';
        errEl.hidden = false;
        ta.focus();
      }
    };

    ta.addEventListener('input', () => {
      errEl.hidden = true;
      autoResize();
    });

    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        cleanup();
      } else if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && (opts.enterSends?.() !== false || ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault();
        void save();
      }
    });

    cancelBtn.addEventListener('click', cleanup);
    saveBtn.addEventListener('click', () => void save());

    if (p) {
      p.insertAdjacentElement('afterend', wrap);
    } else {
      msgEl.appendChild(wrap);
    }

    autoResize();
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  };

  const editLastOwnMessage = (): boolean => {
    const meStr = String(opts.me());
    const list = opts.getMessages();
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i];
      if (!m || m.kind || m.poll) continue;
      if (String(m.sender) !== meStr) continue;
      if (!m.text) continue;
      const msgId = String(m.id);
      const msgEl = document.querySelector<HTMLElement>(`[data-mid="${cssEscape(msgId)}"]`);
      if (!msgEl) continue;
      msgEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      startEdit(msgId, m.text, msgEl);
      return true;
    }
    return false;
  };

  const onMessageEdited = (ev: { id: string | number; text: string; edited: number }): void => {
    const msgId = String(ev.id);
    if (opts.onEdited) return opts.onEdited(msgId, ev.text, ev.edited);
    const msgEl = document.querySelector<HTMLElement>(`[data-mid="${cssEscape(msgId)}"]`);
    if (!msgEl) return;
    // If user isn't actively editing this exact message, update DOM immediately
    if (!msgEl.querySelector(`.mep-editor[data-edit-msg="${cssEscape(msgId)}"]`)) {
      applyMessageTextToDom(msgEl, ev.text, ev.edited);
    }
  };

  const togglePin = async (msgId: string, pinned: boolean): Promise<void> => {
    try {
      await opts.api('/api/messages/pin', { id: coerceId(msgId), pinned });
      opts.onPinChange?.(msgId, pinned);
      opts.toast?.(pinned ? 'Сообщение закреплено' : 'Сообщение откреплено');
      if (!pinned && activePinsEl) {
        const card = activePinsEl.querySelector<HTMLElement>(`[data-pin-id="${cssEscape(msgId)}"]`);
        card?.remove();
        updatePinsCount();
      }
    } catch (err) {
      opts.toast?.((err as Error)?.message || 'Не удалось изменить закрепление');
    }
  };

  const updatePinsCount = () => {
    if (!activePinsEl) return;
    const listEl = activePinsEl.querySelector<HTMLElement>('.mep-pins-list');
    const countEl = activePinsEl.querySelector<HTMLElement>('.mep-pins-count');
    if (!listEl || !countEl) return;
    const cards = listEl.querySelectorAll('.mep-pin-card').length;
    countEl.textContent = String(cards);
    if (cards === 0 && !listEl.querySelector('.mep-pins-empty')) {
      listEl.innerHTML = `<div class="mep-pins-empty">${PIN_SVG}<span>В этом чате пока нет закреплённых сообщений</span></div>`;
    }
  };

  const onPinUpdate = (ev: { id: string | number; pinned: boolean }): void => {
    const msgId = String(ev.id);
    opts.onPinChange?.(msgId, ev.pinned);
    if (!ev.pinned && activePinsEl) {
      activePinsEl.querySelector<HTMLElement>(`[data-pin-id="${cssEscape(msgId)}"]`)?.remove();
      updatePinsCount();
    }
  };

  const openPinsPopover = async (anchorEl: HTMLElement, target: PinTarget): Promise<void> => {
    if (activePinsAnchor === anchorEl && activePinsClose) {
      activePinsClose();
      return;
    }
    activePinsClose?.();

    const pop = document.createElement('section');
    pop.className = 'mep-pins-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Закреплённые сообщения');
    pop.innerHTML = `
      <header class="mep-pins-head">
        <span class="mep-pins-title">${PIN_SVG} Закреплённые сообщения <span class="mep-pins-count">…</span></span>
        <button type="button" class="ibtn" data-pins-close aria-label="Закрыть">${CLOSE_SVG}</button>
      </header>
      <div class="mep-pins-list">
        <div class="mep-pins-empty">Загрузка…</div>
      </div>
    `;

    document.body.appendChild(pop);
    activePinsAnchor = anchorEl;
    activePinsEl = pop;

    const position = () => {
      const r = anchorEl.getBoundingClientRect();
      const left = Math.max(8, Math.min(r.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 8));
      const top = Math.max(8, Math.min(r.bottom + 8, window.innerHeight - pop.offsetHeight - 8));
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
    };
    position();

    const onOutside = (ev: MouseEvent) => {
      const t = ev.target as Node | null;
      if (t && !pop.contains(t) && !anchorEl.contains(t)) close();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        close();
      }
    };
    const close = () => {
      document.removeEventListener('mousedown', onOutside, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', position);
      pop.remove();
      if (activePinsClose === close) activePinsClose = null;
      if (activePinsAnchor === anchorEl) activePinsAnchor = null;
      if (activePinsEl === pop) activePinsEl = null;
    };
    activePinsClose = close;

    pop.querySelector('[data-pins-close]')?.addEventListener('click', close);
    document.addEventListener('mousedown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', position);

    const listEl = pop.querySelector<HTMLElement>('.mep-pins-list')!;
    const countEl = pop.querySelector<HTMLElement>('.mep-pins-count')!;

    try {
      const params = new URLSearchParams();
      if (target.peer !== undefined && target.peer !== '') params.set('peer', String(target.peer));
      if (target.group !== undefined && target.group !== '') params.set('group', String(target.group));
      if (target.channel !== undefined && target.channel !== '') params.set('channel', String(target.channel));
      const res = await opts.api(`/api/messages/pins?${params.toString()}`);
      if (activePinsEl !== pop) return;

      const pins: EditableMessage[] = Array.isArray(res?.pins) ? res.pins : Array.isArray(res) ? res : [];
      countEl.textContent = String(pins.length);

      if (!pins.length) {
        listEl.innerHTML = `<div class="mep-pins-empty">${PIN_SVG}<span>В этом чате пока нет закреплённых сообщений</span></div>`;
        position();
        return;
      }

      listEl.innerHTML = pins
        .map((m) => {
          const mid = String(m.id);
          const author = opts.getUserName ? opts.getUserName(m.sender) : m.sname || String(m.sender);
          const avUrl = opts.getUserAvatar?.(m.sender);
          const initials = (author || '?').slice(0, 1).toUpperCase();
          const avHtml = avUrl
            ? `<img src="${esc(avUrl)}" alt="">`
            : esc(initials);
          const textHtml = m.text
            ? `<div class="mep-pin-text">${opts.renderText ? opts.renderText(m.text) : esc(m.text)}</div>`
            : '';
          const attHtml = m.file?.name
            ? `<div class="mep-pin-att">${FILE_SVG}<span>${esc(m.file.name)}</span></div>`
            : '';
          return `
            <article class="mep-pin-card" data-pin-id="${esc(mid)}">
              <div class="mep-pin-meta">
                <span class="mep-pin-av">${avHtml}</span>
                <span class="mep-pin-author">${esc(author)}</span>
                <time class="mep-pin-time">${esc(formatShortTime(m.created))}</time>
                <div class="mep-pin-actions">
                  <button type="button" class="mep-jump-btn" data-pin-jump="${esc(mid)}">Перейти</button>
                  ${opts.canUnpin?.() === false ? '' : `<button type="button" class="mep-unpin-btn" data-pin-unpin="${esc(mid)}" title="Открепить" aria-label="Открепить">${CLOSE_SVG}</button>`}
                </div>
              </div>
              ${textHtml}
              ${attHtml}
            </article>
          `;
        })
        .join('');

      listEl.addEventListener('click', (ev) => {
        const el = ev.target as HTMLElement | null;
        if (!el) return;
        const jumpBtn = el.closest<HTMLElement>('[data-pin-jump]');
        if (jumpBtn) {
          const id = jumpBtn.dataset.pinJump!;
          close();
          if (opts.jumpToMessage) opts.jumpToMessage(id);
          else defaultJumpToMessage(id, opts.toast);
          return;
        }
        const unpinBtn = el.closest<HTMLButtonElement>('[data-pin-unpin]');
        if (unpinBtn) {
          const id = unpinBtn.dataset.pinUnpin!;
          unpinBtn.disabled = true;
          void togglePin(id, false).finally(() => {
            unpinBtn.disabled = false;
          });
        }
      });

      position();
    } catch (err) {
      if (activePinsEl !== pop) return;
      countEl.textContent = '0';
      listEl.innerHTML = `<div class="mep-pins-empty"><span>${esc((err as Error)?.message || 'Не удалось загрузить закреплённые сообщения')}</span></div>`;
    }
  };

  const openForwardModal = (msgId: string): void => {
    activeModalClose?.();

    const srcMsg = opts.getMessages().find((m) => String(m.id) === String(msgId));
    const targets = opts.getForwardTargets?.(!!srcMsg?.file) ?? [];
    const pendingKeys = new Set<string>();
    const srcAuthor = srcMsg
      ? (opts.getUserName ? opts.getUserName(srcMsg.sender) : srcMsg.sname || String(srcMsg.sender))
      : '';
    const srcSnippet = srcMsg ? (srcMsg.text || srcMsg.file?.name || 'Вложение').slice(0, 160) : '';

    const overlay = document.createElement('div');
    overlay.className = 'mep-modal-overlay';
    overlay.innerHTML = `
      <section class="mep-fwd-modal" role="dialog" aria-modal="true" aria-label="Переслать сообщение">
        <header class="mep-fwd-head">
          <h3>Переслать сообщение</h3>
          <button type="button" class="ibtn" data-fwd-close aria-label="Закрыть">${CLOSE_SVG}</button>
        </header>
        <div class="mep-fwd-search">
          <input type="search" placeholder="Поиск чата, группы или канала…" autocomplete="off" spellcheck="false">
        </div>
        ${srcMsg ? `<div class="mep-fwd-preview"><b>${esc(srcAuthor)}</b><span>${esc(srcSnippet)}</span></div>` : ''}
        <div class="mep-fwd-list"></div>
      </section>
    `;

    document.body.appendChild(overlay);
    const input = overlay.querySelector<HTMLInputElement>('input')!;
    const listEl = overlay.querySelector<HTMLElement>('.mep-fwd-list')!;
    const sentKeys = new Set<string>();

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        close();
      }
    };
    const close = () => {
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      if (activeModalClose === close) activeModalClose = null;
    };
    activeModalClose = close;

    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) close();
    });
    overlay.querySelector('[data-fwd-close]')?.addEventListener('click', close);
    document.addEventListener('keydown', onKey, true);

    const groupTitles: Record<ForwardTarget['type'], string> = {
      dm: 'Личные сообщения',
      group: 'Группы',
      channel: 'Каналы серверов',
    };

    const draw = () => {
      const q = input.value.trim().toLowerCase();
      const filtered = q
        ? targets.filter(
            (t) =>
              t.name.toLowerCase().includes(q) ||
              (t.subtitle && t.subtitle.toLowerCase().includes(q))
          )
        : targets;

      if (!filtered.length) {
        listEl.innerHTML = `<div class="mep-fwd-empty">${
          targets.length ? 'Ничего не найдено' : 'Нет доступных чатов для пересылки'
        }</div>`;
        return;
      }

      const byType: Record<ForwardTarget['type'], ForwardTarget[]> = {
        dm: [],
        group: [],
        channel: [],
      };
      for (const t of filtered) byType[t.type].push(t);

      const sections: string[] = [];
      for (const type of ['dm', 'group', 'channel'] as const) {
        const items = byType[type];
        if (!items.length) continue;
        sections.push(`<div class="mep-fwd-group-h">${groupTitles[type]}</div>`);
        for (const item of items) {
          const key = `${item.type}:${item.id}`;
          const isSent = sentKeys.has(key);
          const pending = pendingKeys.has(key);
          const icContent =
            item.type === 'channel'
              ? '#'
              : item.avatarUrl
                ? `<img src="${esc(item.avatarUrl)}" alt="">`
                : esc((item.name || '?').slice(0, 1).toUpperCase());
          sections.push(`
            <div class="mep-fwd-row">
              <span class="mep-fwd-ic${item.type === 'channel' ? ' ch' : ''}">${icContent}</span>
              <div class="mep-fwd-info">
                <span class="mep-fwd-name">${esc(item.name)}</span>
                ${item.subtitle ? `<span class="mep-fwd-sub">${esc(item.subtitle)}</span>` : ''}
              </div>
              <button type="button" class="mep-fwd-send${isSent ? ' sent' : ''}"
                data-fwd-type="${item.type}" data-fwd-id="${esc(String(item.id))}"
                ${isSent || pending ? 'disabled' : ''}>
                ${isSent ? 'Отправлено ✓' : pending ? '…' : 'Отправить'}
              </button>
            </div>
          `);
        }
      }
      listEl.innerHTML = sections.join('');
    };

    listEl.addEventListener('click', async (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('.mep-fwd-send');
      if (!btn || btn.disabled) return;
      const type = btn.dataset.fwdType as ForwardTarget['type'];
      const targetId = btn.dataset.fwdId!;
      const key = `${type}:${targetId}`;
      if (pendingKeys.has(key) || sentKeys.has(key)) return;
      pendingKeys.add(key);
      btn.disabled = true;
      btn.textContent = '…';

      const body: Record<string, unknown> = { id: coerceId(msgId) };
      if (type === 'dm') body.toPeer = coerceId(targetId);
      else if (type === 'group') body.toGroup = coerceId(targetId);
      else body.toChannel = coerceId(targetId);

      try {
        const result = await opts.api('/api/messages/forward', body);
        sentKeys.add(key);
        if (result?.message) opts.onForwarded?.(result.message);
      } catch (err) {
        opts.toast?.((err as Error)?.message || 'Не удалось переслать сообщение');
      } finally {
        pendingKeys.delete(key);
        if (overlay.isConnected) draw();
      }
    });

    input.addEventListener('input', draw);
    draw();
    input.focus();
  };

  const callDelete = async (path: string): Promise<any> => {
    if (opts.apiDelete) return opts.apiDelete(path);
    const base = opts.server ? opts.server() : '';
    const tok = opts.token ? opts.token() : '';
    const headers: Record<string, string> = {};
    if (tok) headers.Authorization = `Bearer ${tok}`;
    const r = await fetch(base + path, { method: 'DELETE', headers });
    let data: any = null;
    try {
      data = await r.json();
    } catch {
      // ignore non-json body
    }
    if (!r.ok) {
      throw new Error(data?.error || `HTTP ${r.status}`);
    }
    return data;
  };

  const toggleBookmark = async (msgId: string, saved: boolean): Promise<boolean> => {
    try {
      if (saved) {
        await opts.api('/api/bookmarks', { messageId: coerceId(msgId) });
        opts.onBookmarkChange?.(msgId, true);
        opts.toast?.('Сохранено в закладки');
        return true;
      } else {
        await callDelete(`/api/bookmarks/${encodeURIComponent(msgId)}`);
        opts.onBookmarkChange?.(msgId, false);
        opts.toast?.('Удалено из закладок');
        return false;
      }
    } catch (err) {
      opts.toast?.((err as Error)?.message || 'Не удалось обновить закладку');
      return !saved;
    }
  };

  const closeAll = (): void => {
    cancelEdit();
    activePinsClose?.();
    activeModalClose?.();
  };

  return {
    startEdit,
    cancelEdit,
    editLastOwnMessage,
    onMessageEdited,
    renderEditedBadge,
    togglePin,
    openPinsPopover,
    onPinUpdate,
    openForwardModal,
    toggleBookmark,
    closeAll,
  };
}
