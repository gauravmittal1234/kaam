/** The same answer for the same text, without working it out again. Starts empty when full. */
export function remember<Answer>(
  work: (text: string) => Answer,
  most = 20_000,
): (text: string) => Answer {
  const known = new Map<string, Answer>();
  return (text) => {
    const answer = known.get(text);
    if (answer !== undefined || known.has(text)) return answer as Answer;
    const worked = work(text);
    if (known.size >= most) known.clear();
    known.set(text, worked);
    return worked;
  };
}
