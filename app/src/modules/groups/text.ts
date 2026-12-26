import type { SensitiveKind } from './constants';

/**
 * Text in groups is typed by other people. It is stored and shown as plain text. These
 * helpers have no server imports, so the browser can use them too.
 */

export type TextPart = { kind: 'text'; value: string } | { kind: 'link'; value: string };

function isSafeLink(candidate: string): boolean {
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    url.hostname.includes('.') &&
    candidate.length <= 2000
  );
}

/**
 * Split text into plain pieces and https links. Nothing is added, removed or decoded:
 * joining the pieces gives the text back. Only an address that starts with https:// and
 * parses as one becomes a link; the page renders it with rel="noopener noreferrer
 * nofollow ugc" and never fetches it.
 */
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  const push = (kind: TextPart['kind'], value: string) => {
    if (!value) return;
    const previous = parts[parts.length - 1];
    if (kind === 'text' && previous?.kind === 'text') previous.value += value;
    else parts.push({ kind, value });
  };
  for (const match of text.matchAll(/(?<![A-Za-z0-9+.-])https:\/\/[^\s<>"'`]+/g)) {
    // Punctuation that ends a sentence is not part of the address.
    const address = match[0].replace(/[.,;:!?)\]}]+$/, '');
    const start = match.index;
    push('text', text.slice(last, start));
    if (isSafeLink(address)) push('link', address);
    else push('text', address);
    last = start + address.length;
  }
  push('text', text.slice(last));
  return parts;
}

const PATTERNS: [SensitiveKind, RegExp][] = [
  ['phone', /(?<![\d/=#-])(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?![\d/])/],
  ['email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/],
  ['aadhaar', /(?<![\d/=#-])[2-9]\d{3}[\s-]\d{4}[\s-]\d{4}(?![\d/])/],
  ['pan', /\b[A-Za-z]{5}\d{4}[A-Za-z]\b/],
];

/**
 * A simple look for things that should not be posted about other people: something
 * shaped like a phone number, an email address, an Aadhaar number or a PAN. It warns;
 * it does not block, and it will miss things and sometimes be wrong.
 */
export function findSensitivePatterns(text: string): SensitiveKind[] {
  // Links are not personal details; numbers inside them are not phone numbers.
  const plain = linkify(text)
    .map((part) => (part.kind === 'text' ? part.value : ' '))
    .join('');
  return PATTERNS.filter(([, pattern]) => pattern.test(plain)).map(([kind]) => kind);
}

/**
 * Typed text as it is stored: line breaks kept (at most one blank line in a row),
 * control and direction-override characters removed, trimmed. Null when it is not
 * text, is empty, or is longer than `max`.
 */
export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(
      /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g,
      '',
    )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.length === 0 || text.length > max ? null : text;
}

/** One line of typed text (a name, a title): as `cleanText`, with line breaks made spaces. */
export function cleanLine(value: unknown, max: number): string | null {
  const text = cleanText(value, max * 4);
  if (text === null) return null;
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length === 0 || line.length > max ? null : line;
}

/** "Asha S." from "Asha Sample". Never an email address; "Candidate" when there is no name. */
export function defaultDisplayName(accountName: string | null): string {
  const words = (accountName ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0 || words.some((word) => word.includes('@'))) return 'Candidate';
  const first = (words[0] as string).slice(0, 30);
  if (words.length === 1) return first;
  const initial = [...(words[words.length - 1] as string)][0] ?? '';
  return `${first} ${initial.toUpperCase()}.`;
}
