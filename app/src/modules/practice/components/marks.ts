import { fillerSpans } from '../measure';

/** The words of an answer in pieces, each with what it is: an example, a result, a filler. */
export interface Piece {
  text: string;
  is: 'example' | 'result' | null;
  isFiller: boolean;
}

/** Where a quote stands, forgiving spacing and capitals. The quote itself was checked before. */
function find(body: string, quote: string): [number, number] | null {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const pattern = words
    .map((word) =>
      word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['\u2018\u2019]/g, "['\u2018\u2019]"),
    )
    .join('\\s+');
  const match = new RegExp(pattern, 'i').exec(body);
  return match ? [match.index, match.index + match[0].length] : null;
}

export function piecesOf(
  body: string,
  { example, result, isSpoken }: { example: string; result: string; isSpoken: boolean },
): Piece[] {
  const spans = {
    example: find(body, example),
    // The same words are not marked twice: what came of it says more.
    result: find(body, result),
  };
  const fillers = isSpoken ? fillerSpans(body) : [];
  const edges = new Set([0, body.length]);
  for (const span of [spans.example, spans.result, ...fillers])
    span?.forEach((at) => edges.add(at));
  const inside = (span: [number, number] | null, at: number) =>
    span !== null && at >= span[0] && at < span[1];
  const order = [...edges].sort((a, b) => a - b);
  return order.slice(0, -1).map((from, index) => ({
    text: body.slice(from, order[index + 1]),
    is: inside(spans.result, from) ? 'result' : inside(spans.example, from) ? 'example' : null,
    isFiller: fillers.some((span) => inside(span, from)),
  }));
}
