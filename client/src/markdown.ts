import './markdown.css';

export type MarkdownOptions = {
  emojify?: (s: string) => string;
  onMentionLookup?: (name: string) => boolean;
  onChannelLookup?: (name: string) => string | null;
};

export type MarkdownInteractionOptions = {
  onMentionClick?: (user: string) => void;
  onChannelClick?: (channelId: string) => void;
};

const ESC_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC_MAP[c]!);
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

type FormatCtx = {
  emojify?: (s: string) => string;
  emojifyEscapes: boolean;
  onMentionLookup?: (name: string) => boolean;
  onChannelLookup?: (name: string) => string | null;
};

function formatPlain(raw: string, ctx: FormatCtx): string {
  if (!raw) return '';
  if (!ctx.emojify) return esc(raw);
  return ctx.emojifyEscapes ? ctx.emojify(raw) : ctx.emojify(esc(raw));
}

function formatMentionsAndChannels(raw: string, ctx: FormatCtx): string {
  // Match @mention or #channel only at start or after whitespace / opening punctuation
  const re = /(^|[\s(>\[])(?:@([a-zA-Z0-9_.\-\u0400-\u04FF]{1,32})|#([a-zA-Z0-9_\-\u0400-\u04FF]{1,64}))/g;
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(raw)) !== null) {
    const fullIdx = m.index;
    const prefix = m[1] || '';
    const mention = m[2];
    const channel = m[3];

    if (fullIdx > last) {
      out += formatPlain(raw.slice(last, fullIdx), ctx);
    }
    if (prefix) {
      out += formatPlain(prefix, ctx);
    }

    if (mention !== undefined) {
      const lower = mention.toLowerCase();
      const isBroadcast = lower === 'everyone' || lower === 'here';
      const isSelf = isBroadcast || Boolean(ctx.onMentionLookup?.(mention));
      const cls = isSelf ? 'md-mention md-mention-self' : 'md-mention';
      out += `<button type="button" class="${cls}" data-md-mention="${esc(mention)}">@${esc(mention)}</button>`;
    } else if (channel !== undefined) {
      if (ctx.onChannelLookup) {
        const chId = ctx.onChannelLookup(channel);
        if (chId) {
          out += `<button type="button" class="md-channel" data-md-channel="${esc(chId)}">#${esc(channel)}</button>`;
        } else {
          out += formatPlain('#' + channel, ctx);
        }
      } else if (/^[a-zA-Z\u0400-\u04FF]/.test(channel)) {
        out += `<button type="button" class="md-channel" data-md-channel="${esc(channel)}">#${esc(channel)}</button>`;
      } else {
        out += formatPlain('#' + channel, ctx);
      }
    }

    last = re.lastIndex;
  }

  if (last < raw.length) {
    out += formatPlain(raw.slice(last), ctx);
  }
  return out;
}

function renderInline(raw: string, ctx: FormatCtx, depth = 0): string {
  if (!raw) return '';
  if (depth > 8) return formatPlain(raw, ctx);

  // Stash inline code and safe URLs as opaque placeholders so markdown syntax inside them is never mangled.
  const stash: string[] = [];
  const hold = (html: string): string => {
    const idx = stash.push(html) - 1;
    return `\uE000${idx}\uE001`;
  };

  // 1. Inline code (`...` or ``...``)
  let work = raw.replace(/(``?)([^\n`]+?)\1/g, (_m, _ticks: string, code: string) =>
    hold(`<code class="md-inline-code">${esc(code)}</code>`),
  );

  // 2. Safe URL auto-linking
  work = work.replace(/https?:\/\/[^\s<>()]+/gi, (match) => {
    let url = match;
    let tail = '';
    while (url.length > 0 && /[.,;:!?)'"]$/.test(url)) {
      tail = url.slice(-1) + tail;
      url = url.slice(0, -1);
    }
    if (!isSafeHttpUrl(url)) return match;
    const escaped = esc(url);
    return hold(`<a class="chat-link md-link" href="${escaped}" target="_blank" rel="noopener noreferrer">${escaped}</a>`) + tail;
  });

  // 3. Recursive inline formatting tokens
  const formatRecursive = (input: string, d: number): string => {
    const re =
      /\|\|([^\n]+?)\|\||\*\*\*([^\n]+?)\*\*\*|\*\*([^\n]+?)\*\*|__([^\n]+?)__|~~([^\n]+?)~~|\*([^*\n]+?)\*|(^|[\s(>\[])_([^_\n]+?)_(?=$|[\s.,;:!?)\]])/g;
    let out = '';
    let last = 0;
    let m: RegExpExecArray | null;

    while ((m = re.exec(input)) !== null) {
      if (m.index > last) {
        out += formatSegment(input.slice(last, m.index), ctx);
      }

      if (m[1] !== undefined) {
        out += `<span class="md-spoiler" role="button" tabindex="0" aria-label="Показать спойлер" data-md-spoiler><span class="md-spoiler-inner">${formatRecursive(m[1], d + 1)}</span></span>`;
      } else if (m[2] !== undefined) {
        out += `<strong><em>${formatRecursive(m[2], d + 1)}</em></strong>`;
      } else if (m[3] !== undefined) {
        out += `<strong>${formatRecursive(m[3], d + 1)}</strong>`;
      } else if (m[4] !== undefined) {
        out += `<u>${formatRecursive(m[4], d + 1)}</u>`;
      } else if (m[5] !== undefined) {
        out += `<del>${formatRecursive(m[5], d + 1)}</del>`;
      } else if (m[6] !== undefined) {
        out += `<em>${formatRecursive(m[6], d + 1)}</em>`;
      } else if (m[8] !== undefined) {
        const pre = m[7] || '';
        if (pre) out += formatSegment(pre, ctx);
        out += `<em>${formatRecursive(m[8], d + 1)}</em>`;
      }

      last = re.lastIndex;
    }

    if (last < input.length) {
      out += formatSegment(input.slice(last), ctx);
    }
    return out;
  };

  const formatSegment = (seg: string, c: FormatCtx): string => {
    // Restore placeholders while formatting plain text between them
    const phRe = /\uE000(\d+)\uE001/g;
    let out = '';
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = phRe.exec(seg)) !== null) {
      if (m.index > last) {
        out += formatMentionsAndChannels(seg.slice(last, m.index), c);
      }
      out += stash[Number(m[1])] ?? '';
      last = phRe.lastIndex;
    }
    if (last < seg.length) {
      out += formatMentionsAndChannels(seg.slice(last), c);
    }
    return out;
  };

  return formatRecursive(work, depth);
}

function renderCodeBlock(lang: string, code: string): string {
  const cleanLang = lang.trim().replace(/[^a-zA-Z0-9_+#.-]/g, '').slice(0, 24);
  const label = cleanLang || 'text';
  const trimmedCode = code.replace(/\n$/, '');
  return (
    `<div class="md-codeblock">` +
    `<div class="md-codeblock-head">` +
    `<span class="md-codeblock-lang">${esc(label)}</span>` +
    `<button type="button" class="md-copy-btn" data-md-copy aria-label="Копировать код">Копировать</button>` +
    `</div>` +
    `<pre><code>${esc(trimmedCode)}</code></pre>` +
    `</div>`
  );
}

function renderBlocks(chunk: string, ctx: FormatCtx): string {
  const lines = chunk.split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;

    // Multi-line blockquote (>>> ...)
    if (/^>>>\s?/.test(line)) {
      const rest = [line.replace(/^>>>\s?/, ''), ...lines.slice(i + 1)];
      const inner = rest.map((l) => renderInline(l, ctx)).join('<br>');
      out.push(`<blockquote class="md-quote">${inner}</blockquote>`);
      break;
    }

    // Single-line / consecutive blockquotes (> ...)
    if (/^>\s?/.test(line)) {
      const qLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i]!)) {
        qLines.push(lines[i]!.replace(/^>\s?/, ''));
        i++;
      }
      const inner = qLines.map((l) => renderInline(l, ctx)).join('<br>');
      out.push(`<blockquote class="md-quote">${inner}</blockquote>`);
      continue;
    }

    // Headings (# / ## / ###)
    const hMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (hMatch) {
      const level = hMatch[1]!.length;
      out.push(`<div class="md-h${level}">${renderInline(hMatch[2]!, ctx)}</div>`);
      i++;
      continue;
    }

    // Unordered list (- or * followed by space)
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]!)) {
        items.push(`<li>${renderInline(lines[i]!.replace(/^\s*[-*]\s+/, ''), ctx)}</li>`);
        i++;
      }
      out.push(`<ul class="md-list">${items.join('')}</ul>`);
      continue;
    }

    // Plain inline line
    out.push(renderInline(line, ctx));
    i++;
  }

  // Join adjacent plain lines with <br>, avoid redundant <br> directly adjacent to block elements
  let html = '';
  const isBlock = (s: string) =>
    s.startsWith('<blockquote') || s.startsWith('<ul') || s.startsWith('<div class="md-h');

  for (let idx = 0; idx < out.length; idx++) {
    const part = out[idx]!;
    if (idx > 0 && !isBlock(part) && !isBlock(out[idx - 1]!)) {
      html += '<br>';
    }
    html += part;
  }
  return html;
}

export function renderMarkdown(text: string, opts?: MarkdownOptions): string {
  if (!text) return '';
  const normalized = text.replace(/\r\n?/g, '\n');
  const emojify = opts?.emojify;
  const ctx: FormatCtx = {
    emojify,
    emojifyEscapes: emojify ? emojify('<') === '&lt;' : false,
    onMentionLookup: opts?.onMentionLookup,
    onChannelLookup: opts?.onChannelLookup,
  };

  // Split out fenced code blocks first so nothing inside them is parsed
  const fenceRe = /```([^\n`]*)\n([\s\S]*?)```/g;
  let result = '';
  let last = 0;
  let m: RegExpExecArray | null;

  while ((m = fenceRe.exec(normalized)) !== null) {
    if (m.index > last) {
      const before = normalized.slice(last, m.index).replace(/\n$/, '');
      if (before) result += renderBlocks(before, ctx);
    }
    result += renderCodeBlock(m[1] || '', m[2] || '');
    last = fenceRe.lastIndex;
    if (normalized[last] === '\n') last++;
  }

  if (last < normalized.length) {
    result += renderBlocks(normalized.slice(last), ctx);
  }

  return result;
}

const boundContainers = new WeakMap<HTMLElement, MarkdownInteractionOptions>();

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function bindMarkdownInteractions(
  container: HTMLElement,
  opts?: MarkdownInteractionOptions,
): void {
  const alreadyBound = boundContainers.has(container);
  boundContainers.set(container, opts ?? {});
  if (alreadyBound) return;

  container.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const currentOpts = boundContainers.get(container);

    const copyBtn = target.closest<HTMLButtonElement>('[data-md-copy]');
    if (copyBtn) {
      e.preventDefault();
      e.stopPropagation();
      const codeEl = copyBtn.closest('.md-codeblock')?.querySelector('pre code');
      const code = codeEl?.textContent ?? '';
      void copyText(code).then((ok) => {
        if (!ok) return;
        const prev = copyBtn.textContent || 'Копировать';
        copyBtn.textContent = 'Скопировано!';
        copyBtn.classList.add('copied');
        window.setTimeout(() => {
          copyBtn.textContent = prev;
          copyBtn.classList.remove('copied');
        }, 1800);
      });
      return;
    }

    const spoiler = target.closest<HTMLElement>('[data-md-spoiler]');
    if (spoiler && !spoiler.classList.contains('revealed')) {
      e.preventDefault();
      e.stopPropagation();
      spoiler.classList.add('revealed');
      spoiler.removeAttribute('tabindex');
      return;
    }

    const mention = target.closest<HTMLElement>('[data-md-mention]');
    if (mention?.dataset.mdMention) {
      e.preventDefault();
      e.stopPropagation();
      currentOpts?.onMentionClick?.(mention.dataset.mdMention);
      return;
    }

    const channel = target.closest<HTMLElement>('[data-md-channel]');
    if (channel?.dataset.mdChannel) {
      e.preventDefault();
      e.stopPropagation();
      currentOpts?.onChannelClick?.(channel.dataset.mdChannel);
    }
  });

  container.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target as HTMLElement | null;
    const spoiler = target?.closest<HTMLElement>('[data-md-spoiler]');
    if (spoiler && !spoiler.classList.contains('revealed')) {
      e.preventDefault();
      spoiler.classList.add('revealed');
      spoiler.removeAttribute('tabindex');
    }
  });
}
