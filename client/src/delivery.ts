import { NetError } from './network';

export type Destination = { key: string; name: string; to: Record<string, number | string> };
export type Attachment = {
  file: File; media?: string; duration?: number; album?: string; sent: number;
  controller?: AbortController;
};
export type Pending = {
  id: string; chat: Destination; text: string; reply?: number; attachment?: Attachment;
  state: 'waiting' | 'sending' | 'failed'; error?: string;
  uncertain?: boolean;
};

type DeliveryOptions<T> = {
  send(item: Pending): Promise<T>;
  received(chat: Destination, message: T): void;
  changed(key: string): void;
  online(): boolean;
  retrySafe(): boolean;
};

const tabKey = 'startrack:unsent:v1';
type SavedText = Pick<Pending, 'id' | 'text' | 'reply' | 'state' | 'error' | 'uncertain'> & { key: string };
type Snapshot = { owner: string; drafts: [string, string][]; queue: SavedText[] };

function destination(key: string): Destination | undefined {
  if (typeof key !== 'string') return;
  const id = key.slice(1);
  if (/^c[a-zA-Z0-9_-]{1,80}$/.test(key)) return { key, name: '', to: { channel: id } };
  if (!/^[ug][1-9]\d*$/.test(key) || !Number.isSafeInteger(Number(id))) return;
  return { key, name: '', to: { [key[0] === 'g' ? 'group' : 'peer']: Number(id) } };
}

// A pending message belongs to the conversation, never to a textarea that may have
// been reused or removed while the request was in flight.
export class Outbox<T> {
  private items = new Map<string, Pending>();
  private active = new Map<string, string>();
  private owner = '';
  private drafts = new Map<string, string>();
  private draftTimer = 0;
  private opts: DeliveryOptions<T>;
  constructor(opts: DeliveryOptions<T>) { this.opts = opts; }

  // This tab only. Never store credentials, file bytes, or file captions on their own.
  restore(owner: string, drafts: Map<string, string>) {
    this.owner = owner;
    this.drafts = drafts;
    let snapshot: Snapshot | null = null;
    try { snapshot = JSON.parse(sessionStorage.getItem(tabKey) || 'null'); } catch {}
    if (snapshot?.owner !== owner || !Array.isArray(snapshot.queue) || !Array.isArray(snapshot.drafts)) {
      this.save();
      return;
    }
    for (const pair of snapshot.drafts) {
      if (!Array.isArray(pair)) continue;
      const [key, value] = pair;
      if (destination(key) && typeof value === 'string' && value.length <= 4000) drafts.set(key, value);
    }
    for (const row of snapshot.queue) {
      const chat = destination(row?.key);
      if (!chat || typeof row.id !== 'string' || !/^[a-f0-9]{32}$/.test(row.id)
          || typeof row.text !== 'string' || !row.text.trim() || row.text.length > 4000) continue;
      const reply = row.reply && Number.isSafeInteger(row.reply) && row.reply > 0 ? row.reply : undefined;
      this.items.set(row.id, {
        id: row.id, chat, text: row.text, reply,
        state: row.state === 'failed' ? 'failed' : 'waiting',
        error: typeof row.error === 'string' ? row.error : undefined,
        uncertain: row.state === 'sending' || row.uncertain === true,
      });
    }
  }

  draft(key: string, text: string) {
    if (text) this.drafts.set(key, text);
    else this.drafts.delete(key);
    window.clearTimeout(this.draftTimer);
    this.draftTimer = window.setTimeout(() => this.save(), 180);
  }

  save() {
    window.clearTimeout(this.draftTimer);
    if (!this.owner) return;
    const queue: SavedText[] = [];
    for (const { id, chat, text, reply, attachment, state, error, uncertain } of this.items.values()) {
      if (!attachment) queue.push({ id, key: chat.key, text, reply, state, error, uncertain });
    }
    try {
      if (!queue.length && !this.drafts.size) sessionStorage.removeItem(tabKey);
      else sessionStorage.setItem(tabKey, JSON.stringify({ owner: this.owner, drafts: [...this.drafts], queue }));
    } catch {
      // A stale snapshot could replay discarded messages after a quota error.
      try { sessionStorage.removeItem(tabKey); } catch {}
    }
  }

  list(key: string) { return [...this.items.values()].filter(item => item.chat.key === key); }
  clear() {
    for (const item of this.items.values()) item.attachment?.controller?.abort();
    this.items.clear();
    this.active.clear();
    this.owner = '';
    this.drafts.clear();
    window.clearTimeout(this.draftTimer);
    try { sessionStorage.removeItem(tabKey); } catch {}
  }

  add(chat: Destination, text: string, reply?: number, attachment?: Attachment) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    this.items.set(id, { id, chat, text, reply, attachment, state: 'waiting' });
    this.save();
    this.opts.changed(chat.key);
    this.flush();
  }

  acknowledge(id: string | undefined) {
    const item = id && this.items.get(id);
    if (!item) return;
    this.items.delete(item.id);
    this.save();
    if (this.active.get(item.chat.key) === item.id) {
      this.active.delete(item.chat.key);
      // A WS receipt can arrive while the matching HTTP response is still in flight.
      queueMicrotask(() => this.flush());
    }
  }

  retry(id: string) {
    const item = this.items.get(id);
    if (!item || item.state === 'sending') return;
    item.state = 'waiting';
    item.uncertain = false;
    this.save();
    this.opts.changed(item.chat.key);
    this.flush();
  }

  discard(id: string) {
    const item = this.items.get(id);
    if (!item || (item.state === 'sending' && !item.attachment)) return;
    item.attachment?.controller?.abort();
    this.items.delete(id);
    this.save();
    this.opts.changed(item.chat.key);
  }

  flush() {
    if (!navigator.onLine) return;
    for (const item of this.items.values()) {
      if (item.state !== 'waiting' || this.active.has(item.chat.key)) continue;
      if (item.uncertain && !this.opts.retrySafe()) {
        if (!this.opts.online()) continue;
        item.state = 'failed';
        item.error = 'Нет подтверждения. Проверьте чат перед повтором.';
        this.save();
        this.opts.changed(item.chat.key);
        continue;
      }
      void this.deliver(item);
    }
  }

  private async deliver(item: Pending) {
    const key = item.chat.key;
    this.active.set(key, item.id);
    if (item.attachment) {
      item.attachment.sent = 0;
      item.attachment.controller = new AbortController();
    }
    item.state = 'sending';
    this.save();
    this.opts.changed(key);
    try {
      const result = await this.opts.send(item);
      if (!this.items.has(item.id)) return; // WebSocket acknowledgement or logout won the race
      this.items.delete(item.id);
      this.opts.received(item.chat, result);
    } catch (err) {
      if (!this.items.has(item.id)) return;
      if (err instanceof NetError && !this.opts.online() && this.opts.retrySafe()) {
        item.state = 'waiting';
        item.uncertain = true;
      } else {
        item.state = 'failed';
        item.error = (err as Error).message;
      }
    } finally {
      if (this.active.get(key) === item.id) {
        this.active.delete(key);
        this.save();
        this.opts.changed(key);
        if (item.state !== 'waiting') this.flush();
      }
    }
  }
}

type Row = { id: number };

// Replace only the range actually covered by the server snapshot. Retain rows
// received via the socket during the request, and avoid stitching a gap between
// a stale cache and a new full page.
export function mergePage<T extends Row>(existing: T[], latest: T[], before: Set<number>, limit: number, received = latest.length) {
  const full = received >= limit;
  const overlap = full && latest.some(m => before.has(m.id));
  const lower = latest[0]?.id ?? Infinity;
  const older = overlap ? existing.filter(m => m.id < lower) : [];
  const byId = new Map([...older, ...latest].map(m => [m.id, m]));
  for (const m of existing) {
    if (!before.has(m.id) && !byId.has(m.id) && (m.id >= lower || !full || overlap)) byId.set(m.id, m);
  }
  return { list: [...byId.values()].sort((a, b) => a.id - b.id), full, overlap };
}
