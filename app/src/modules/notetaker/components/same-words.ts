/** Short words say nothing about whether two lines tell the same. */
const wordsOf = (text: string): Set<string> =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
      .filter((word) => word.length > 3 || /\p{N}/u.test(word))
      // "ship" and "shipping", "round" and "rounds".
      .map((word) => word.slice(0, 5)),
  );

/** Half of what a quote says already stands in the line above it, so it need not be read twice. */
export function saysTheSame(text: string, quote: string): boolean {
  const said = wordsOf(quote);
  const above = wordsOf(text);
  if (said.size === 0) return true;
  const shared = [...said].filter((word) => above.has(word)).length;
  return shared / Math.min(said.size, Math.max(above.size, 1)) >= 0.5;
}
