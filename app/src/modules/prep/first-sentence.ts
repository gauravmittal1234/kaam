/** Words that end in a full stop without ending a sentence. */
const SHORT_FORM =
  /(?:^|[\s(])(?:Rs|Dr|Mr|Mrs|Ms|St|No|vs|approx|Inc|Ltd|Pvt|Co|e\.g|i\.e|\p{Lu})\.$/iu;

/** The first sentence, and whatever follows it. Packs written before this are cut the same way. */
export function firstSentence(text: string): { first: string; rest: string } {
  const all = text.trim();
  for (const match of all.matchAll(/[.!?]["”’)]?(?=\s+["“‘(]?[\p{Lu}\d₹])/gu)) {
    const end = match.index + match[0].length;
    const first = all.slice(0, end);
    if (!SHORT_FORM.test(first)) return { first, rest: all.slice(end).trim() };
  }
  return { first: all, rest: '' };
}
