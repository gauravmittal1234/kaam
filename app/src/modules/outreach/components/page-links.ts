export type LetterPart =
  { kind: 'text'; text: string } | { kind: 'page'; href: string; host: string };

/** The page of a pitch: /p/ and its long token. Nothing else in a letter becomes a link. */
const PAGE = /https?:\/\/[^\s/]+\/p\/[\w-]{20,}(?![\w/-])/g;

/** The candidate's own sent letter, cut at the addresses of its pitch page. */
export function splitPageLinks(body: string): LetterPart[] {
  const parts: LetterPart[] = [];
  let from = 0;
  for (const match of body.matchAll(PAGE)) {
    if (match.index > from) parts.push({ kind: 'text', text: body.slice(from, match.index) });
    parts.push({ kind: 'page', href: match[0], host: new URL(match[0]).host });
    from = match.index + match[0].length;
  }
  if (from < body.length) parts.push({ kind: 'text', text: body.slice(from) });
  return parts;
}
