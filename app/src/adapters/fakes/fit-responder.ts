import type { LlmTextRequest } from '@/ports/llm';

const small = new Set(
  'and the for with from that this have has you your our are was more'.split(' '),
);
const wordsOf = (text: string) =>
  new Set(
    (text.toLowerCase().match(/[a-z]{3,}/g) ?? [])
      .filter((word) => !small.has(word))
      .map((word) => word.slice(0, 5)),
  );

/** Reads a posting by plain rules: its list items, each with the line sharing most words. For tests only. */
export function fitReadFrom(request: LlmTextRequest): unknown {
  const text = (label: string) =>
    request.data?.find((section) => section.label === label)?.text ?? '';
  const lines = [...text('person').matchAll(/\[(\d+)\] ([^\n;]*)/g)].map((match) => ({
    number: Number(match[1]),
    words: wordsOf(match[2] as string),
  }));
  const asks = text('posting')
    .split('\n')
    .filter((line) => /^\s*[•*-]\s/.test(line))
    .map((line) => line.replace(/^\s*[•*-]\s+/, '').trim())
    .slice(0, 10);
  return {
    asks: asks.map((ask) => {
      const own = wordsOf(ask);
      const best = lines
        .map(({ number, words }) => ({
          number,
          shared: [...own].filter((word) => words.has(word)).length,
        }))
        .sort((a, b) => b.shared - a.shared)[0];
      const shared = best?.shared ?? 0;
      return {
        ask,
        must: !/nice|plus|bonus|preferred/i.test(ask),
        lines: best && shared > 0 ? [best.number] : [],
        fit: shared >= 2 ? 'full' : shared === 1 ? 'part' : 'none',
      };
    }),
  };
}
