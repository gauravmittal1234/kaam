/**
 * What the candidate typed as reasons, as sentences: bullets go, each line that starts a new
 * point becomes a sentence, and every word stays as they wrote it.
 */
export function asSentences(typed: string): string {
  const points: string[] = [];
  for (const line of typed.split('\n')) {
    const text = line.trim().replace(/^[-*•–]\s+/, '');
    if (!text) continue;
    const isNewPoint = /^\s*[-*•–]\s/.test(line) || /^\p{Lu}/u.test(text);
    const last = points.at(-1);
    if (last === undefined || isNewPoint || /[.!?]$/.test(last)) points.push(text);
    else points[points.length - 1] = `${last} ${text}`;
  }
  return points
    .map((point) => {
      // "iOS" stays "iOS".
      const start = /^\p{Ll}(?!\p{Lu})/u.test(point) ? point[0]!.toUpperCase() : point[0]!;
      return `${start}${point.slice(1)}${/[.!?…:;,]$/.test(point) ? '' : '.'}`;
    })
    .join(' ');
}
