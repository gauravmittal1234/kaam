import { z } from 'zod';
import { askedByRule, hasYears, toolsLacking } from './asks';
import { finder, type OwnPlace } from './lines';
import { ASK_MAX, MOST_ASKS, MOST_PROOFS, type Answer, type Ask } from './types';

/**
 * What the AI may say: which words of the posting are a thing asked for, and the numbers of the
 * person's own lines that answer it. Every word on the page comes from the posting or from the
 * profile, and here is where that is made sure of.
 */

export const answerSchema = z.object({
  asks: z
    .array(
      z.object({
        ask: z.string(),
        must: z.boolean(),
        lines: z.array(z.number().int()),
        fit: z.enum(['full', 'part', 'none']),
      }),
    )
    .max(30),
});
export type AiAnswer = z.infer<typeof answerSchema>;

/** The numbers the lines have in the request, and the ids behind them. */
export function numberedLines(places: readonly OwnPlace[]): { text: string; ids: string[] } {
  const ids: string[] = [];
  const next = (id: string) => ids.push(id);
  const said = places.flatMap((place) => {
    if (place.kind === 'skills') {
      return [
        `Skills listed: ${place.lines
          .slice(0, 30)
          .map(({ id, text }) => `[${next(id)}] ${text}`)
          .join('; ')}`,
      ];
    }
    const name = [place.title, place.org, place.dates].filter(Boolean).join(', ');
    const head = place.kind === 'more' ? `${place.title}:` : `[${next(place.id)}] ${name}`;
    return [head, ...place.lines.slice(0, 8).map(({ id, text }) => `  [${next(id)}] ${text}`)];
  });
  return { text: said.join('\n'), ids };
}

const flat = (text: string) =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const isWordEdge = (text: string, at: number) =>
  at <= 0 ||
  at >= text.length ||
  !/[\p{L}\d]/u.test(text[at - 1]!) ||
  !/[\p{L}\d]/u.test(text[at]!);

/** Whether a phrase stands in the posting as whole words, whatever its spaces and capitals. */
export function occursIn(phrase: string, posting: string): boolean {
  const [needle, text] = [flat(phrase), flat(posting)];
  if (!needle) return false;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) {
    if (isWordEdge(text, at) && isWordEdge(text, at + needle.length)) return true;
  }
  return false;
}

const FIT: Record<'full' | 'part' | 'none', Answer> = {
  full: 'proven',
  part: 'partly',
  none: 'gap',
};

export function keepVerified(
  answer: AiAnswer,
  posting: string,
  places: readonly OwnPlace[],
  ids: readonly string[],
): Ask[] {
  const find = finder(places);
  const kept: Omit<Ask, 'id'>[] = [];
  for (const said of answer.asks) {
    const text = said.ask
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.;,:]+$/, '');
    if (text.length < 2 || text.length > ASK_MAX || !occursIn(text, posting)) continue;
    const key = flat(text);
    // One inside another is the same thing asked twice.
    if (kept.some((ask) => flat(ask.text).includes(key) || key.includes(flat(ask.text)))) continue;
    const proofs = [...new Set(said.lines)]
      .flatMap((number) => ids[number - 1] ?? [])
      .filter((id) => find(id))
      .slice(0, MOST_PROOFS);
    let kind = proofs.length === 0 ? 'gap' : FIT[said.fit];
    // Two things that can be checked are checked: a tool nobody named, and years not worked.
    const isShort = toolsLacking(text, places).length > 0 || hasYears(text, places) === false;
    if (kind === 'proven' && isShort) kind = 'partly';
    kept.push({
      text,
      isMust: said.must,
      answer: kind,
      proofs: kind === 'gap' ? [] : proofs,
      note: '',
      isOff: false,
    });
  }
  const musts = kept.filter(({ isMust }) => isMust);
  const others = kept.filter(({ isMust }) => !isMust);
  return [...musts, ...others]
    .slice(0, MOST_ASKS)
    .map((ask, index) => ({ id: `a${index + 1}`, ...ask }));
}

/** Too little that holds up is no page: the rules' own reading stands instead. */
export const ENOUGH = 3;
export function bestOf(verified: Ask[], posting: string, places: readonly OwnPlace[]): Ask[] {
  if (verified.length >= ENOUGH) return verified;
  const ruled = askedByRule(posting, places);
  return ruled.length > verified.length ? ruled : verified;
}
