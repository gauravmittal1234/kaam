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
  /<\/?(?:p|div|section|article|header|footer|h[1-6]|ul|ol|table|tr|blockquote|pre|hr)\b[^>]*>/gi;

export interface HtmlToTextOptions {
  /** The HTML itself arrives entity-escaped (Greenhouse does this): decode it first. */
  escaped?: boolean;
  maxChars?: number;
}

export const DEFAULT_MAX_DESCRIPTION_CHARS = 30_000;

export function htmlToText(html: string, options: HtmlToTextOptions = {}): string {
  const maxChars = options.maxChars ?? DEFAULT_MAX_DESCRIPTION_CHARS;
  let text = options.escaped ? decodeEntities(html) : html;
  text = text
    // Whole elements whose contents are never text for a reader.
    .replace(
      /<(script|style|noscript|iframe|object|embed|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi,
      ' ',
    )
    .replace(/<(script|style|noscript|iframe|object|embed|template|svg|head)\b[\s\S]*$/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<\/li\s*>/gi, '\n')
    .replace(/<\/(?:td|th)\s*>/gi, ' ')
    .replace(BLOCK, '\n\n')
    .replace(/<\/?[a-z!][^>]*>/gi, '')
    // A tag cut off by the end of the text.
    .replace(/<\/?[a-z][^>]*$/i, '');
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
