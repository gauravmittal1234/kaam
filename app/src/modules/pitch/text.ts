import type { DocKind } from './schema';

/**
 * How a document's text is cut into the units that are checked one by one. The same
 * cut is used when drafting, when showing, and when working out what an edit changed,
 * so it must be exact and repeatable. No AI is involved.
 */

/** Blank-line or single-line breaks both start a new paragraph. */
export function paragraphsOf(body: string): string[] {
  return body
    .split(/\r?\n+/)
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter((line) => line !== '');
}

export function joinParagraphs(paragraphs: string[]): string {
  return paragraphs.join('\n\n');
}

/** Sentences of one paragraph. A break needs end punctuation, a space, then a capital or digit. */
export function sentencesOf(paragraph: string): string[] {
  return paragraph
    .split(/(?<=[.!?])\s+(?=["“‘'(]?[A-Z0-9])/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence !== '');
}

/** A resume is checked line by line; its layout (single line breaks) is kept as written. */
export function resumeLines(body: string): string[] {
  return body
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter((line) => line !== '');
}

/** Every unit of a document, in reading order: the title (if any), then sentences or lines. */
export function documentUnits(
  kind: DocKind,
  document: { title: string | null; body: string },
): string[] {
  const title = document.title?.trim();
  const head = title ? [title] : [];
  if (kind === 'resume') return [...head, ...resumeLines(document.body)];
  return [...head, ...paragraphsOf(document.body).flatMap(sentencesOf)];
}

/** A short line of the case study standing alone, with no full stop, reads as a heading. */
export function isHeadingLine(paragraph: string): boolean {
  return (
    paragraph.length <= 80 && !/[.!?:]$/.test(paragraph) && sentencesOf(paragraph).length === 1
  );
}

/** The body without the given sentences (or resume lines). Paragraphs left empty go too. */
export function removeSentences(kind: DocKind, body: string, remove: string[]): string {
  const gone = new Set(remove);
  if (kind === 'resume') {
    return body
      .split(/\r?\n/)
      .filter((line) => !gone.has(line.replace(/[ \t\u00a0]+/g, ' ').trim()))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  const before = paragraphsOf(body);
  const after = before.map((paragraph) =>
    sentencesOf(paragraph)
      .filter((sentence) => !gone.has(sentence))
      .join(' '),
  );
  if (kind === 'case_study') {
    // A heading whose whole section went would stand over nothing.
    before.forEach((paragraph, index) => {
      if (!isHeadingLine(paragraph)) return;
      const next = before.findIndex((other, at) => at > index && isHeadingLine(other));
      const end = next === -1 ? before.length : next;
      const hadText = end > index + 1;
      if (hadText && after.slice(index + 1, end).every((text) => text === '')) after[index] = '';
    });
  }
  return joinParagraphs(after.filter((paragraph) => paragraph !== ''));
}

/**
 * A quote must be long enough to mean something: at least this many characters and this
 * many words. A shorter one counts only when it is a whole item of the source, such as one
 * skill in a list or a whole line.
 */
export const MIN_QUOTE_CHARS = 10;
export const MIN_QUOTE_WORDS = 3;

function fold(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201a\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u2033]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Whether `quote` is literally in `source`, and is enough of it to count. Only spacing, letter case and the style of
 * quote marks and dashes are forgiven. This is the check that stops an invented quote:
 * it is done here, in code, never by the AI.
 */
export function containsQuote(source: string, quote: string): boolean {
  const needle = fold(quote);
  if (needle === '') return false;
  const isLongEnough =
    needle.length >= MIN_QUOTE_CHARS && needle.split(' ').length >= MIN_QUOTE_WORDS;
  if (isLongEnough) return fold(source).includes(needle);
  if (needle.length < 2) return false;
  // A short quote: only as a whole item, between the marks that separate items.
  return source.split(/[\n,;:|•·]/).some((item) => fold(item.replace(/^\s*-\s+/, '')) === needle);
}
