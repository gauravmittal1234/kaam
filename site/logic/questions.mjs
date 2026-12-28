// "The question they are likely to ask you": picks from a written bank by the words of a job post. The bank is
// questions.json. It stands on the page itself, so it can be read without scripts, and the page reads it from there.
const escape = (word) => word.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
/** "retention" finds that word alone; "forecast*" finds every word that begins with it. */
const seek = (word) => new RegExp(`(^|[^a-z0-9])(${escape(word).replace(/\*$/, '[a-z]*')})(?![a-z0-9])`, 'i');
const flat = (text) => text.replace(/\s+/g, ' ').trim();

/** The few words around a match, so the reader sees where in the post it came from. */
export function around(post, word, side = 28) {
  for (const raw of post.replace(/([a-z)][.;])\s/g, '$1\n').split('\n')) {
    const line = flat(raw).replace(/^[^\p{L}\d]+/u, ''), m = seek(word).exec(line);
    if (!m) continue;
    const at = m.index + m[1].length, end = at + m[2].length;
    let from = Math.max(0, at - side), to = Math.min(line.length, end + side);
    if (from > 0) from = line.indexOf(' ', from) + 1 || from;
    if (from > at) from = at;
    if (to < line.length) to = Math.max(end, line.lastIndexOf(' ', to));
    return { before: (from > 0 ? '…' : '') + line.slice(from, at), word: line.slice(at, end), after: line.slice(end, to).replace(/[\s,;:.]+$/, '') + (to < line.length ? '…' : '') };
  }
  return null;
}

/** The kind of work a post is about, or null. A title near the top counts for most. */
export function kindOf(post, bank) {
  const text = flat(post).toLowerCase(), top = text.slice(0, 160);
  const scored = bank.map((k) => {
    let points = 0;
    for (const title of k.titles) { if (seek(title).test(top)) points += 6 + title.length / 10; else if (seek(title).test(text)) points += 1.5; }
    for (const { words } of k.questions) for (const word of words) if (seek(word).test(text)) points += 0.4;
    return { kind: k.kind, points };
  }).sort((a, b) => b.points - a.points);
  return scored[0].points >= 1.5 ? scored[0].kind : null;
}

/**
 * Every question for a kind of work, the likeliest first. A question whose words are in the post comes before
 * one that is asked in most interviews of that kind, and says which words chose it.
 */
export function rank(post, kind, bank) {
  const { questions } = bank.find((k) => k.kind === kind), text = flat(post ?? '');
  return questions.map((item, at) => {
    const found = text ? item.words.filter((word) => seek(word).test(text)) : [];
    // A long, particular word says more than a short, common one.
    return { ...item, at, found, points: found.reduce((sum, word) => sum + 1 + Math.min(word.length, 14) / 14, 0) };
  }).sort((a, b) => b.points - a.points || a.at - b.at)
    .map((item) => ({ ...item, because: item.found.length ? around(post, [...item.found].sort((a, b) => b.length - a.length)[0]) : null }));
}
