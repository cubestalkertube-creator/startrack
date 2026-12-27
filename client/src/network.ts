export class NetError extends Error {}
export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';
export type LinkState = 'connecting' | 'connected' | 'offline' | 'retrying' | 'stopped';

export function serverAddress(input: string) {
  const url = new URL(input.trim());
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Некорректный адрес сервера');
  }
  return url.href.replace(/\/+$/, '');
}

// Bound the whole fetch (including the response body). Never treat a truncated JSON response
// as an acknowledgement. Mutating requests only retry if the caller explicitly opts in.
export async function requestJson(
  url: string, token: string, method: HttpMethod, body?: unknown, timeoutMs = 15000,
  retries = method === 'GET' ? 1 : 0, current = () => true,
): Promise<any> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const payload = body !== undefined ? JSON.stringify(body) : undefined;
  for (let attempt = 0; ; attempt++) {
    if (!current()) throw new NetError('Сеанс завершён');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const r = await fetch(url, { method, headers, body: payload, signal: controller.signal, cache: 'no-store' });
      const data = r.status === 204 ? {} : await r.json().catch(() => null);
      if (!current()) throw new NetError('Сеанс завершён');
      if (!r.ok) {
        if ([408, 502, 503, 504].includes(r.status)) throw new NetError('Сервер временно недоступен');
        throw Object.assign(new Error(data?.error || 'Ошибка сервера HTTP ' + r.status), { status: r.status });
      }
      if (data === null) throw new NetError('Сервер прислал неполный ответ');
      return data;
    } catch (err) {
      if ((err as { status?: number }).status || !current()) throw err;
      if (attempt >= retries || !navigator.onLine || controller.signal.aborted) {
        if (err instanceof NetError && !controller.signal.aborted) throw err;
        throw new NetError(controller.signal.aborted
          ? 'Сервер не ответил за ' + timeoutMs / 1000 + ' с.'
          : 'Не удалось связаться с сервером.');
      }
    } finally {
      clearTimeout(timer);
    }
    await new Promise(resolve => setTimeout(resolve, 240 * 2 ** attempt + Math.random() * 160));
  }
}

type SocketHooks = {
  url(): string;
  change(state: LinkState): void;
  ready(reconnected: boolean): void;
  poll(): Promise<{ delivery: boolean } | undefined>;
  polled(): void;
  message(event: any): void;
  expired(): void;
};

export class Realtime {
  private ws: WebSocket | null = null;
  private state: LinkState = 'stopped';
  private attempt = 0;
  private joined = false;
  private timer = 0;
  private heartbeat = false;
  private pollTimer = 0;
  private pollEpoch = 0;
  fallback = false;
  private awaiting = 0;
  private listeners?: AbortController;
  private hooks: SocketHooks;
  latency?: number;
  delivery = false;

  constructor(hooks: SocketHooks) { this.hooks = hooks; }

  get connected() { return this.state === 'connected' && this.ws?.readyState === WebSocket.OPEN; }
  get status() { return this.state; }
  get canProbe() { return this.heartbeat; }

  private change(state: LinkState) {
    this.state = state;
    if (state === 'connecting' || state === 'retrying') {
      if (!this.pollTimer) this.schedulePoll(3200);
    } else this.stopPolling();
    this.hooks.change(state);
  }

  // Some proxies allow authenticated HTTP but never finish a WebSocket upgrade.
  // Do one bounded synchronization at a time, independent of socket backoff.
  private schedulePoll(delay: number) {
    const epoch = this.pollEpoch;
    this.pollTimer = window.setTimeout(async () => {
      const result = await this.hooks.poll().catch(() => undefined);
      if (epoch !== this.pollEpoch) return;
      if (result) this.delivery = result.delivery;
      if (this.fallback !== !!result) {
        this.fallback = !!result;
        this.hooks.change(this.state);
      }
      if (result) this.hooks.polled();
      this.schedulePoll(document.hidden ? 25000 : result ? 5000 : 12000);
    }, delay);
  }

  private stopPolling() {
    this.pollEpoch++;
    clearTimeout(this.pollTimer);
    this.pollTimer = 0;
    this.fallback = false;
  }

  start() {
    this.stop();
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    window.addEventListener('offline', () => this.retryLater(), { signal });
    window.addEventListener('online', () => this.retryNow(), { signal });
    window.addEventListener('pageshow', () => this.resume(), { signal });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.resume(); }, { signal });
    this.open();
  }

  private resume() {
    if (this.connected) this.probe();
    else if (!this.ws && navigator.onLine) this.open();
  }

  private drop() {
    clearTimeout(this.timer);
    this.awaiting = 0;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }

  stop() {
    this.listeners?.abort();
    this.listeners = undefined;
    this.drop();
    this.state = 'stopped';
    this.stopPolling();
    this.attempt = 0;
    this.joined = this.delivery = this.heartbeat = false;
    this.latency = undefined;
  }

  retryNow() {
    if (!this.listeners) return;
    this.attempt = 0;
    this.open();
  }

  private retryLater() {
    this.drop();
    if (!this.listeners) return;
    if (!navigator.onLine) return this.change('offline');
    this.change('retrying');
    const delay = Math.min(20000, 550 * 2 ** Math.min(6, this.attempt++));
    this.timer = window.setTimeout(() => this.open(), delay * (0.8 + Math.random() * 0.4));
  }

  private open() {
    this.drop();
    if (!navigator.onLine) return this.change('offline');
    this.change(this.joined || this.attempt ? 'retrying' : 'connecting');
    let ws: WebSocket;
    try { ws = new WebSocket(this.hooks.url()); }
    catch { return this.retryLater(); }
    this.ws = ws;
    // HTTP upgrade alone does not authenticate a user. Wait for the server's greeting.
    this.timer = window.setTimeout(() => this.retryLater(), 9000);
    ws.onmessage = ({ data }) => {
      if (ws !== this.ws) return;
      let ev;
      try { ev = JSON.parse(data); } catch { return; }
      if (!ev || typeof ev.type !== 'string') return;
      if (!this.connected) {
        if (ev.type !== 'me' || !ev.user) return;
        clearTimeout(this.timer);
        this.attempt = 0;
        this.heartbeat = ev.heartbeat === true;
        this.delivery = ev.delivery === true;
        const reconnected = this.joined;
        this.joined = true;
        this.change('connected');
        this.hooks.ready(reconnected);
        this.probe();
      }
      if (ev.type === 'pong') {
        if (this.awaiting && ev.at === this.awaiting) {
          this.latency = Math.max(0, Date.now() - this.awaiting);
          this.awaiting = 0;
          clearTimeout(this.timer);
          this.timer = window.setTimeout(() => this.probe(), document.hidden ? 45000 : 20000);
          this.hooks.change('connected');
        }
        return;
      }
      this.hooks.message(ev);
    };
    ws.onclose = ({ code }) => {
      if (ws !== this.ws) return;
      if (code === 4001) {
        this.stop();
        this.hooks.expired();
      } else this.retryLater();
    };
  }

  // Older servers still use native WebSocket pings. Only enable application pings
  // when the server advertised support, to avoid reconnect loops during rollout.
  probe() {
    if (!this.connected || !this.heartbeat || this.awaiting) return;
    clearTimeout(this.timer);
    this.awaiting = Date.now();
    if (this.send({ type: 'ping', at: this.awaiting })) {
      this.timer = window.setTimeout(() => this.retryLater(), 8000);
    }
  }

  send(event: object): boolean {
    if (!this.connected) return false;
    try {
      this.ws!.send(JSON.stringify(event));
      return true;
    } catch {
      this.retryLater();
      return false;
    }
  }
}
