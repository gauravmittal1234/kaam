/**
 * Mail programs put the email being answered under the answer. This parts the two, so that a
 * reply reads as what the person wrote. When it is not sure, the whole text is the reply.
 */
const WROTE =
  /^\s*(On\b.{6,300}\bwrote|Le\b.{6,300}\ba écrit|Am\b.{6,300}\bschrieb.{0,80})\s*:\s*$/;
const ORIGINAL = /^\s*[-_]{4,}\s*(original message|forwarded message)?\s*[-_]*\s*$/i;
const HEADER = /^\s*\*?(from|sent|date|to|cc|subject)\s*:\*?\s*\S/i;
const MARKED = /^\s*>/;

/** The line an earlier email starts at, or -1. */
function quoteStart(lines: string[]): number {
  for (let at = 0; at < lines.length; at += 1) {
    // "On Sun, 27 Dec 2026 at 22:40, A Name <a@b.example>\nwrote:" is often cut into lines.
    for (let span = 1; span <= 3; span += 1) {
      if (WROTE.test(lines.slice(at, at + span).join(' '))) return at;
    }
    if (isHeaderBlock(lines, at)) return at;
    if (ORIGINAL.test(lines[at]!)) {
      const next = lines.findIndex((line, index) => index > at && line.trim() !== '');
      if (next > 0 && isHeaderBlock(lines, next)) return at;
    }
    // Marked lines with nothing over them that names the writer.
    if (MARKED.test(lines[at]!) && lines.slice(at).every((l) => !l.trim() || MARKED.test(l))) {
      return at;
    }
  }
  return -1;
}

/** Outlook's way: From, Sent, To and Subject, one under the other. */
function isHeaderBlock(lines: string[], at: number): boolean {
  if (!/^\s*\*?from\s*:/i.test(lines[at] ?? '')) return false;
  return lines.slice(at, at + 6).filter((line) => HEADER.test(line)).length >= 3;
}

export function splitQuoted(body: string): { own: string; quoted: string | null } {
  const whole = { own: body, quoted: null };
  const lines = body.split('\n');
  const at = quoteStart(lines);
  if (at < 0) return whole;
  const own = lines.slice(0, at).join('\n').trimEnd();
  // Nothing over the quote: the answer is under it or inside it.
  if (own.trim() === '') return whole;
  const after = lines.slice(at);
  const firstMark = after.findIndex((line) => MARKED.test(line));
  // Words between or under the marked lines are part of the answer.
  if (firstMark >= 0 && after.slice(firstMark).some((l) => l.trim() && !MARKED.test(l))) {
    return whole;
  }
  return { own, quoted: after.join('\n').trim() };
}
