type App = { id: string; owner: number; name: string; slug: string; description: string; published: number; document: string; updated: number };
type Opts = {
  api(path: string, body?: unknown): Promise<any>;
  server(): string;
  token(): string;
  esc(s: string): string;
  ic(name: string, size?: number): string;
  toast(s: string): void;
  share(command: string): boolean;
  onEnter(): void;
  onReturn(): void;
};
let O: Opts;
let selected: App | null = null;
let request = 0;
export function initApps(o: Opts) { O = o; }
export function resetApps() {
  request++; selected = null;
  document.getElementById('app-room')?.remove();
  document.querySelector('.main')?.classList.remove('apps-open');
  document.querySelector('[data-act="apps"]')?.classList.remove('sel');
}
export const appCommand = (text: string) => /^\/app\s+([\p{L}\p{N}_-]{1,80})\s*$/u.exec(text.trim())?.[1] || '';
export function appCard(text: string) {
  const slug = appCommand(text);
  return slug ? `<section class="chat-app-card" data-app-slug="${O.esc(slug)}"><header><span class="app-symbol">${O.ic('code', 22)}</span><div><b data-app-title="${O.esc(slug)}">${O.esc(slug)}</b><span>Приложение Startrack</span></div><button class="ibtn" data-app-expand title="Развернуть приложение">${O.ic('fs', 20)}</button></header><div class="chat-app-preview"><span class="muted">Загружаю приложение…</span></div></section>` : '';
}
const pending = new Map<string, Promise<App>>();
function fetchApp(slug: string) {
  let promise = pending.get(slug);
  if (!promise) {
    promise = O.api('/api/apps/view?id=' + encodeURIComponent(slug)).finally(() => pending.delete(slug));
    pending.set(slug, promise!);
  }
  return promise!;
}
class AppStage extends HTMLElement {
  private frame = document.createElement('iframe');
  private width = 1280;
  private height = 720;
  private resizeObserver = new ResizeObserver(() => this.fit());
  private fit() {
    const scale = Math.min(this.clientWidth / this.width, this.clientHeight / this.height);
    this.frame.style.width = this.width + 'px';
    this.frame.style.height = this.height + 'px';
    this.frame.style.transform = `translate(-50%, -50%) scale(${scale})`;
  }
  private receiveSize = (event: MessageEvent) => {
    if (event.source !== this.frame.contentWindow || event.origin !== 'null') return;
    const { type, width, height } = event.data ?? {};
    if (type !== 'startrack-app-viewport' ||
        !Number.isInteger(width) || !Number.isInteger(height) ||
        width < 1 || height < 1 || width > 16384 || height > 16384) return;
    this.width = width;
    this.height = height;
    this.fit();
  };
  show(app: App) {
    this.frame.title = app.name;
    this.frame.setAttribute('sandbox', 'allow-scripts');
    this.frame.setAttribute('allow', "autoplay *; camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'");
    this.frame.referrerPolicy = 'no-referrer';
    this.frame.src = O.server() + app.document;
    this.append(this.frame);
  }
  connectedCallback() {
    this.fit();
    this.resizeObserver.observe(this);
    window.addEventListener('message', this.receiveSize);
  }
  disconnectedCallback() {
    this.resizeObserver.disconnect();
    window.removeEventListener('message', this.receiveSize);
  }
}
customElements.define('startrack-app-stage', AppStage);
function appFrame(app: App) {
  const stage = new AppStage();
  stage.show(app);
  return stage;
}
export function fillAppCards(box: HTMLElement) {
  box.querySelectorAll<HTMLElement>('.chat-app-card').forEach(async (card) => {
    if (card.dataset.loading) return;
    card.dataset.loading = '1';
    const slug = card.dataset.appSlug!;
    card.querySelector<HTMLButtonElement>('[data-app-expand]')!.onclick = () => {
      if (document.fullscreenElement === card) document.exitFullscreen().catch(() => {});
      else card.requestFullscreen().catch(() => O.toast('Не удалось развернуть приложение'));
    };
    try {
      const a = await fetchApp(slug);
      if (!card.isConnected) return;
      card.querySelector('[data-app-title]')!.textContent = a.name;
      card.querySelector('.chat-app-preview')!.replaceChildren(appFrame(a));
    } catch {
      if (card.isConnected) card.querySelector('.chat-app-preview')!.textContent = 'Приложение удалено или недоступно';
    }
  });
}

function room() {
  document.getElementById('lkfloat')?.classList.add('folded');
  document.querySelector('.main')?.classList.add('apps-open');
  document.querySelector('[data-act="apps"]')?.classList.add('sel');
  let box = document.getElementById('app-room');
  if (!box) {
    O.onEnter();
    box = document.createElement('section'); box.id = 'app-room';
    document.querySelector('.main > .body')!.before(box);
    box.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-app-action]');
      if (b) { e.stopPropagation(); action(b).catch((err) => O.toast(err.message)); }
    });
  }
  box.hidden = false;
  return box;
}
function heading(title: string, subtitle: string, buttons = '') {
  return `<header class="activity-head">
    <button class="ibtn" data-app-action="close" title="Назад" aria-label="Назад">${O.ic('arrowOut', 20)}</button>
    <span class="app-symbol">${O.ic('code', 22)}</span>
    <div><b title="${O.esc(title)}">${O.esc(title)}</b><small>${O.esc(subtitle)}</small></div>
    ${buttons ? `<nav class="app-actions" aria-label="Действия с приложением">${buttons}</nav>` : ''}
  </header>`;
}
export async function openApps() {
  const seq = ++request;
  selected = null;
  const box = room();
  box.innerHTML = heading('Мои приложения', 'Черновики и опубликованные приложения') + '<div class="apps-content muted">Загружаю приложения…</div>';
  try {
    const { apps } = await O.api('/api/apps');
    if (seq !== request || !box.isConnected) return;
    box.innerHTML = heading('Мои приложения', 'Черновики видны только вам', '<button class="btn sm sec" data-app-action="import">Загрузить HTML</button>')
      + `<div class="apps-content"><div class="apps-grid">${(apps as App[]).map((a) => `<article class="app-library-card"><span class="app-status ${a.published ? 'published' : ''}">${a.published ? 'Опубликовано' : 'Черновик'}</span><h3>${O.esc(a.name)}</h3><p>${O.esc(a.description || 'HTML-приложение')}</p><code>/app ${O.esc(a.slug)}</code><div><button class="btn sm ${a.published ? 'sec' : ''}" data-app-action="open" data-id="${a.id}">${a.published ? 'Открыть' : 'Предпросмотр'}</button>${a.published ? `<button class="btn sm" data-app-action="share" data-slug="${O.esc(a.slug)}">В чат</button>` : ''}<button class="ibtn" data-app-action="delete" data-id="${a.id}" title="Удалить">${O.ic('trash', 16)}</button></div></article>`).join('') || '<div class="apps-empty"><h3>Здесь появятся ваши приложения</h3><p>Загрузите HTML-файл или попросите помощника создать приложение. До публикации черновик виден только вам.</p></div>'}</div></div>`;
  } catch (err) {
    if (seq === request) box.innerHTML = heading('Мои приложения', 'Startrack') + `<div class="apps-content"><p>Не удалось загрузить приложения: ${O.esc((err as Error).message)}</p><button class="btn sm sec" data-app-action="library">Повторить</button></div>`;
  }
}
export async function openApp(id: string) {
  const seq = ++request, box = room();
  box.innerHTML = heading('Приложение', 'Загружаю…') + '<div class="apps-content muted">Открываю приложение…</div>';
  try {
    const a: App = await O.api('/api/apps/view?id=' + encodeURIComponent(id));
    if (seq !== request || !box.isConnected) return;
    selected = a;
    box.innerHTML = heading(a.name, a.published ? `/app ${a.slug}` : 'Личный черновик',
      `<button class="btn sm sec" data-app-action="library">Мои приложения</button><button class="ibtn" data-app-action="reload" title="Перезапустить">${O.ic('play', 18)}</button>${a.published ? '<button class="btn sm" data-app-action="share-current">В чат</button>' : '<button class="btn sm" data-app-action="publish">Опубликовать</button>'}`)
      + (a.published ? '' : `<form class="app-publish-form"><label>Название <input name="name" maxlength="60" value="${O.esc(a.name)}" required></label><span>После публикации появится команда для отправки друзьям.</span></form>`)
      + '<div class="app-preview"></div>';
    box.querySelector('form')?.addEventListener('submit', (e) => { e.preventDefault(); box.querySelector<HTMLButtonElement>('[data-app-action="publish"]')?.click(); });
    box.querySelector('.app-preview')!.append(appFrame(a));
  } catch (err) {
    if (seq === request) box.innerHTML = heading('Приложение недоступно', 'Startrack') + `<div class="apps-content"><p>${O.esc((err as Error).message)}</p><button class="btn sm sec" data-app-action="library">Мои приложения</button></div>`;
  }
}
async function uploadHtmlApp(html: Blob, name: string) {
  const r = await fetch(O.server() + '/api/apps/upload?name=' + encodeURIComponent(name), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + O.token(), 'Content-Type': 'text/html; charset=utf-8' },
    body: html,
  });
  const a = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(a.error || 'Ошибка загрузки: HTTP ' + r.status);
  O.toast('Черновик сохранён в «Мои приложения»');
  await openApp(a.id);
}
export async function saveHtmlApp(html: string, name = 'Новое приложение') {
  await uploadHtmlApp(new Blob([html], { type: 'text/html' }), name);
}
async function action(b: HTMLElement) {
  switch (b.dataset.appAction) {
    case 'close': resetApps(); O.onReturn(); return;
    case 'library': return openApps();
    case 'open': return openApp(b.dataset.id!);
    case 'reload': if (selected) return openApp(selected.id); return;
    case 'share': return share(b.dataset.slug!);
    case 'share-current': if (selected) share(selected.slug); return;
    case 'publish': {
      if (!selected || b.hasAttribute('disabled')) return;
      const a = selected;
      const name = room().querySelector<HTMLInputElement>('[name="name"]')?.value.trim();
      if (!name) return O.toast('Введите название приложения');
      b.setAttribute('disabled', '');
      try { await O.api('/api/apps/publish', { id: a.id, name }); O.toast('Опубликовано. Теперь приложение можно отправить в чат'); await openApp(a.id); }
      finally { b.removeAttribute('disabled'); }
      return;
    }
    case 'delete': {
      b.dataset.appAction = 'confirm-delete'; b.textContent = 'Удалить?'; b.title = 'Подтвердить удаление приложения'; return;
    }
    case 'confirm-delete': await O.api('/api/apps/delete', { id: b.dataset.id }); return openApps();
    case 'import': {
      const file = document.createElement('input'); file.type = 'file'; file.accept = '.html,.htm,text/html';
      file.onchange = async () => {
        const f = file.files?.[0]; if (!f) return;
        O.toast('Загружаю HTML…');
        try { await uploadHtmlApp(f, f.name.replace(/\.html?$/i, '') || 'Новое приложение'); }
        catch (err) { O.toast((err as Error).message); }
      };
      file.click(); return;
    }
  }
}
function share(slug: string) {
  if (O.share('/app ' + slug)) { resetApps(); O.onReturn(); O.toast('Команда добавлена в поле сообщения'); document.querySelector<HTMLTextAreaElement>('#send textarea')?.focus(); }
  else O.toast('Откройте чат и отправьте /app ' + slug);
}
