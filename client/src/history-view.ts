// Store the source markup separately. Reading outerHTML after binding media,
// reactions and receipts would report changes even when the message is identical.
const markup = new WeakMap<HTMLElement, string>();

export class HistoryView {
  private readonly box: HTMLElement;
  private readonly previous = new Map<number, HTMLElement>();
  private readonly template = document.createElement('template');
  private readonly next: HTMLElement[] = [];
  private readonly media = new Map<string, HTMLElement>();

  constructor(box: HTMLElement) {
    this.box = box;
    for (const row of box.querySelectorAll<HTMLElement>(':scope > [data-mid]')) {
      this.previous.set(Number(row.dataset.mid), row);
    }
    for (const el of box.querySelectorAll<HTMLElement>('img[data-fid], video[data-fid], .audio-player[data-fid]')) {
      this.media.set(el.dataset.fid!, el);
    }
  }

  append(source: string, id?: number) {
    if (!source) return;
    const existing = id && this.previous.get(id);
    if (existing && (markup.get(existing) === source || existing.querySelector('.mep-editor'))) {
      this.next.push(existing);
      return;
    }
    this.template.innerHTML = source;
    for (const el of Array.from(this.template.content.children) as HTMLElement[]) {
      if (id) markup.set(el, source);
      this.next.push(el);
    }
  }

  commit() {
    // Keep unchanged rows attached, including the running games in their iframes.
    const retained = new Set(this.next);
    for (const el of Array.from(this.box.children)) if (!retained.has(el as HTMLElement)) el.remove();
    let cursor = this.box.firstChild;
    for (const el of this.next) {
      if (el === cursor) cursor = cursor.nextSibling;
      else this.box.insertBefore(el, cursor);
    }
    if (!this.media.size) return;
    for (const el of this.box.querySelectorAll<HTMLElement>('img[data-fid], video[data-fid], .audio-player[data-fid]')) {
      const old = this.media.get(el.dataset.fid!);
      if (old && old !== el) el.replaceWith(old);
    }
  }
}
