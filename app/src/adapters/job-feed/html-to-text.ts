/**
 * Turns a job post's HTML into plain text that is safe to store and show.
 *
 * Nothing from the markup survives: tags, attributes, scripts and styles are removed, and
 * what is left is text that screens render escaped. Paragraphs are kept as blank-line
 * separated blocks and list items as lines starting with "• ".
 */

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  rupee: '₹',
  euro: '€',
  pound: '£',
};

function codePoint(value: number): string {
  if (!Number.isInteger(value) || value <= 0 || value > 0x10ffff) return '';
  if (value >= 0xd800 && value <= 0xdfff) return '';
  return String.fromCodePoint(value);
}

/** Decode character references, once. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      return codePoint(Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10));
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

const BLOCK =
  /^<\/?(?:p|div|section|article|header|footer|h[1-6]|ul|ol|table|tr|blockquote|pre|hr)\b/i;

export interface HtmlToTextOptions {
  /** The HTML itself arrives entity-escaped (Greenhouse does this): decode it first. */
  escaped?: boolean;
  maxChars?: number;
}

export const DEFAULT_MAX_DESCRIPTION_CHARS = 30_000;

/**
 * No more than this much input is ever read. Every step below takes time in proportion
 * to its input, so this bounds the work whatever a site sends.
 */
export const MAX_HTML_CHARS = 2_000_000;

/** Elements whose contents are never text for a reader, and comments. */
const NOT_TEXT = /<(?:(script|style|noscript|iframe|object|embed|template|svg|head)\b|!--)/gi;

/**
 * Removes comments and the elements whose contents are not text, in one pass. Each closer
 * is looked for once, from where its opener is, and reading resumes after it; an element
 * that is never closed takes the rest of the text with it. Nothing is ever scanned from
 * the same place twice, which is what the earlier patterns did.
 */
export function dropNonText(html: string): string {
  const kept: string[] = [];
  const opener = new RegExp(NOT_TEXT.source, 'gi');
  let from = 0;
  let commentsCanClose = true;
  for (let found = opener.exec(html); found; found = opener.exec(html)) {
    const name = found[1];
    let resume: number;
    if (name === undefined) {
      // A comment. One that never closes is left for the tag step to deal with.
      if (!commentsCanClose) continue;
      const end = html.indexOf('-->', found.index + 4);
      if (end < 0) {
        commentsCanClose = false;
        continue;
      }
      resume = end + 3;
    } else {
      const closer = new RegExp(`</${name}\\s*>`, 'gi');
      closer.lastIndex = opener.lastIndex;
      resume = closer.exec(html) ? closer.lastIndex : html.length;
    }
    kept.push(html.slice(from, found.index), ' ');
    from = resume;
    opener.lastIndex = resume;
  }
  kept.push(html.slice(from));
  return kept.join('');
}

/** What one tag becomes in the text. */
function tagAsText(tag: string): string {
  if (/^<br\s*\/?>$/i.test(tag)) return '\n';
  if (/^<li\b/i.test(tag)) return '\n• ';
  if (/^<\/li\s*>$/i.test(tag)) return '\n';
  if (/^<\/(?:td|th)\s*>$/i.test(tag)) return ' ';
  if (BLOCK.test(tag)) return '\n\n';
  return '';
}

/**
 * Turns tags into line breaks and bullets, or nothing. Tags are only looked for up to the
 * last ">" in the text: before it every tag that opens also closes, so each one is read
 * once. After it nothing can close, and a tag cut off there is dropped with what follows.
 */
function dropTags(text: string): string {
  const lastClose = text.lastIndexOf('>');
  const head = text.slice(0, lastClose + 1).replace(/<(?:\/?[a-z]|!)[^>]*>/gi, tagAsText);
  const joined = head + text.slice(lastClose + 1);
  // A tag cut off by the end of the text.
  const cut = /<\/?[a-z]/gi;
  cut.lastIndex = joined.lastIndexOf('>') + 1;
  const open = cut.exec(joined);
  return open ? joined.slice(0, open.index) : joined;
}

export function htmlToText(html: string, options: HtmlToTextOptions = {}): string {
  const maxChars = options.maxChars ?? DEFAULT_MAX_DESCRIPTION_CHARS;
  let text = html.slice(0, MAX_HTML_CHARS);
  if (options.escaped) text = decodeEntities(text);
  text = dropTags(dropNonText(text).replace(/\s+/g, ' '));
  text = decodeEntities(text)
    // Control characters, zero-width characters and direction overrides.
    .replace(
      /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,
      '',
    )
    .replace(/[ \t\u00a0]+/g, ' ');
  const lines = text.split('\n').map((line) => line.trim());
  const out: string[] = [];
  let blank = 0;
  // A list item whose text sits in its own paragraph: the bullet waits for the text.
  let bullet = false;
  for (const raw of lines) {
    if (raw === '•') {
      bullet = true;
      continue;
    }
    if (raw === '') {
      if (!bullet) blank += 1;
      continue;
    }
    const line = bullet && !raw.startsWith('• ') ? `• ${raw}` : raw;
    bullet = false;
    if (out.length > 0) {
      const previous = out[out.length - 1] as string;
      const bothBullets = line.startsWith('• ') && previous.startsWith('• ');
      if (blank >= 2 && !bothBullets) out.push('');
    }
    out.push(line);
    blank = 0;
  }
  return out.join('\n').slice(0, maxChars).trim();
}
