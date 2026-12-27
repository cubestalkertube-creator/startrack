import './reactions.css';
import { openPicker as defaultOpenEmojiPicker } from './emoji';

export type Reaction = {
  emoji: string;
  count: number;
  users: (string | number)[];
  userIds?: (string | number)[];
};

export type ReactionsOptions = {
  api: (path: string, body?: unknown) => Promise<any>;
  me: () => string | number;
  getUserName?: (id: string | number) => string;
  toast?: (msg: string) => void;
  openEmojiPicker?: (anchor: HTMLElement, onPick: (emoji: string) => void) => void;
  onReactionsChange?: (msgId: string, reactions: Reaction[]) => void;
};

export type ReactionsApi = {
  renderReactions: (msgId: string, reactions: Reaction[], me: string) => string;
  renderQuickReactBar: (msgId: string) => string;
  toggleReaction: (msgId: string, emoji: string) => Promise<void>;
  onReactionUpdate: (ev: { id: string | number; reactions: Reaction[] }) => void;
  bindReactions: (container: HTMLElement) => () => void;
};

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '😮'] as const;

const PLUS_SMILE_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="9"/>' +
  '<path d="M8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2"/>' +
  '<circle cx="9" cy="10" r=".8" fill="currentColor"/>' +
  '<circle cx="15" cy="10" r=".8" fill="currentColor"/>' +
  '<path d="M19 3v4M17 5h4"/>' +
  '</svg>';

const PLUS_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">' +
  '<path d="M12 5v14M5 12h14"/>' +
  '</svg>';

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

export function initReactions(opts: ReactionsOptions): ReactionsApi {
  const inflight = new Set<string>();

  const formatTooltip = (r: Reaction): string => {
    const names = (r.users || []).map((u, index) => {
      const id = r.userIds?.[index] ?? (typeof u === 'number' ? u : undefined);
      return (id !== undefined && opts.getUserName?.(id)) || String(u);
    });
    if (!names.length) return `${r.emoji} (${r.count})`;
    const maxShown = 8;
    const shown = names.slice(0, maxShown).join(', ');
    const extra = names.length > maxShown ? ` и ещё ${names.length - maxShown}` : '';
    return `${shown}${extra} — ${r.emoji}`;
  };

  const renderPillsInner = (msgId: string, reactions: Reaction[], me: string): string => {
    const meStr = String(me);
    const pills = reactions
      .filter((r) => r && r.count > 0 && r.emoji)
      .map((r) => {
        // Current API returns usernames in users and the stable IDs in userIds.
        const ids = r.userIds ?? r.users?.filter(u => typeof u === 'number');
        const mine = !!ids?.some(u => String(u) === meStr);
        const tip = formatTooltip(r);
        return (
          `<button type="button" class="rx-pill${mine ? ' mine' : ''}" ` +
          `data-rx-msg="${esc(msgId)}" data-rx-emoji="${esc(r.emoji)}" ` +
          `title="${esc(tip)}" aria-label="${esc(tip)}" aria-pressed="${mine ? 'true' : 'false'}">` +
          `<span class="emo">${esc(r.emoji)}</span>` +
          `<span class="rx-count">${r.count}</span>` +
          `</button>`
        );
      })
      .join('');

    if (!pills) return '';

    return (
      pills +
      `<button type="button" class="rx-add" data-rx-add="${esc(msgId)}" ` +
      `title="Добавить реакцию" aria-label="Добавить реакцию">${PLUS_SVG}</button>`
    );
  };

  const renderReactions = (msgId: string, reactions: Reaction[], me: string): string => {
    const inner = renderPillsInner(msgId, reactions || [], me);
    if (!inner) return '';
    return `<div class="rx-bar" data-rx-bar="${esc(msgId)}" role="group" aria-label="Реакции">${inner}</div>`;
  };

  const renderQuickReactBar = (msgId: string): string => {
    const buttons = QUICK_EMOJIS.map(
      (emoji) =>
        `<button type="button" class="rx-qbtn" data-rx-msg="${esc(msgId)}" data-rx-emoji="${esc(emoji)}" ` +
        `title="Реакция ${esc(emoji)}" aria-label="Поставить реакцию ${esc(emoji)}">` +
        `<span class="emo">${emoji}</span></button>`
    ).join('');

    return (
      `<span class="rx-quick" data-rx-quick="${esc(msgId)}">` +
      buttons +
      `<button type="button" class="rx-qmore" data-rx-add="${esc(msgId)}" ` +
      `title="Добавить реакцию" aria-label="Добавить реакцию">${PLUS_SMILE_SVG}</button>` +
      `</span>`
    );
  };

  const onReactionUpdate = (ev: { id: string | number; reactions: Reaction[] }): void => {
    const msgId = String(ev.id);
    const reactions = Array.isArray(ev.reactions) ? ev.reactions : [];
    opts.onReactionsChange?.(msgId, reactions);

    const selId = cssEscape(msgId);
    const msgEl = document.querySelector<HTMLElement>(`[data-mid="${selId}"]`);
    const existingBar =
      msgEl?.querySelector<HTMLElement>(`.rx-bar[data-rx-bar="${selId}"]`) ??
      document.querySelector<HTMLElement>(`.rx-bar[data-rx-bar="${selId}"]`);

    const meStr = String(opts.me());
    const valid = reactions.filter((r) => r && r.count > 0 && r.emoji);

    if (!valid.length) {
      existingBar?.remove();
      return;
    }

    if (existingBar) {
      // Snapshot previous counts to animate changed pills without full-message flicker
      const prevCounts = new Map<string, number>();
      existingBar.querySelectorAll<HTMLElement>('.rx-pill[data-rx-emoji]').forEach((p) => {
        const cnt = Number(p.querySelector('.rx-count')?.textContent || '0');
        prevCounts.set(p.dataset.rxEmoji || '', cnt);
      });

      existingBar.innerHTML = renderPillsInner(msgId, valid, meStr);

      existingBar.querySelectorAll<HTMLElement>('.rx-pill[data-rx-emoji]').forEach((p) => {
        const em = p.dataset.rxEmoji || '';
        const cnt = Number(p.querySelector('.rx-count')?.textContent || '0');
        if (prevCounts.get(em) !== cnt) {
          p.classList.add('rx-pop');
        }
      });
      return;
    }

    if (msgEl) {
      const bar = document.createElement('div');
      bar.className = 'rx-bar';
      bar.dataset.rxBar = msgId;
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Реакции');
      bar.innerHTML = renderPillsInner(msgId, valid, meStr);
      msgEl.appendChild(bar);
    }
  };

  const toggleReaction = async (msgId: string, emoji: string): Promise<void> => {
    const cleanEmoji = emoji.trim();
    if (!msgId || !cleanEmoji) return;
    const lockKey = `${msgId}::${cleanEmoji}`;
    if (inflight.has(lockKey)) return;
    inflight.add(lockKey);

    try {
      const res = await opts.api('/api/messages/react', {
        id: coerceId(msgId),
        emoji: cleanEmoji,
      });
      if (res && Array.isArray(res.reactions)) {
        onReactionUpdate({ id: res.id ?? msgId, reactions: res.reactions });
      }
    } catch (err) {
      opts.toast?.((err as Error)?.message || 'Не удалось обновить реакцию');
    } finally {
      inflight.delete(lockKey);
    }
  };

  const openPickerFor = (anchor: HTMLElement, msgId: string): void => {
    if (opts.openEmojiPicker) {
      opts.openEmojiPicker(anchor, (emoji) => {
        void toggleReaction(msgId, emoji);
      });
    } else {
      void defaultOpenEmojiPicker(anchor, (emoji) => {
        void toggleReaction(msgId, emoji);
      });
    }
  };

  const bindReactions = (container: HTMLElement): (() => void) => {
    const onClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;

      const addBtn = target.closest<HTMLElement>('[data-rx-add]');
      if (addBtn && container.contains(addBtn)) {
        ev.stopPropagation();
        const msgId = addBtn.dataset.rxAdd;
        if (msgId) openPickerFor(addBtn, msgId);
        return;
      }

      const pill = target.closest<HTMLElement>('[data-rx-emoji][data-rx-msg]');
      if (pill && container.contains(pill)) {
        ev.stopPropagation();
        const msgId = pill.dataset.rxMsg;
        const emoji = pill.dataset.rxEmoji;
        if (msgId && emoji) {
          void toggleReaction(msgId, emoji);
        }
      }
    };

    container.addEventListener('click', onClick);
    return () => container.removeEventListener('click', onClick);
  };

  return {
    renderReactions,
    renderQuickReactBar,
    toggleReaction,
    onReactionUpdate,
    bindReactions,
  };
}
