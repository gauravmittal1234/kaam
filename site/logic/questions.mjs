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

/** Questions that suit any work. They are shown when the kind is not known, and say that they are general. */
export const GENERAL = 'general';
/** Work we have no questions for. A post with one of these for a title is not read as something near it. */
const OTHERS = ['driver', 'chef', 'cook', 'lawyer', 'advocate', 'legal', 'electrician', 'plumber', 'security guard', 'pilot', 'cabin crew', 'civil engineer', 'mechanical engineer', 'electrical engineer', 'site engineer', 'interior designer', 'fashion designer', 'journalist', 'receptionist', 'housekeeping', 'trainer', 'translator', 'architect'];

const says = (title, name) => seek(name).test(title) || seek(`${name}s`).test(title);

/** The kind of work a post is about, or null when we cannot tell. The title, in the first two lines, counts for most. */
export function kindOf(post, bank) {
  const kinds = bank.filter((k) => k.kind !== GENERAL), text = flat(post);
  // A title is short: up to the first full stop, and the second line only when it is a short one.
  const [first = '', second = ''] = post.split('\n').map(flat).filter(Boolean).map((l) => l.split(/(?<=\w{4})[.;|] /)[0].slice(0, 90));
  for (const title of [first, second.length <= 60 ? second : '']) {
    const named = kinds.map((k) => ({ kind: k.kind, size: Math.max(0, ...k.titles.filter((name) => says(title, name)).map((name) => name.length)) })).sort((a, b) => b.size - a.size);
    if (named[0].size) return named[0].size > named[1].size || points(named[0].kind) >= points(named[1].kind) ? named[0].kind : named[1].kind;
    if (OTHERS.some((name) => says(title, name))) return null;
  }
  // No title we know: only many words of one kind, and clearly more than of the next, are enough.
  const [best, next] = kinds.map((k) => ({ kind: k.kind, has: points(k.kind) })).sort((a, b) => b.has - a.has);
  return best.has >= 8 && best.has - next.has >= 3 ? best.kind : null;
  function points(kind) {
    const k = kinds.find((one) => one.kind === kind);
    return [...new Set([...k.titles, ...k.questions.flatMap((q) => q.words)])].filter((word) => seek(word).test(text)).length;
  }
}

/** Whether something reads like a job post: a few different words, and some that every English post has. */
export function isPost(text) {
  const words = new Set(text.toLowerCase().match(/[a-z]{2,}/g) ?? []);
  return words.size >= 6 && ['the', 'and', 'to', 'of', 'for', 'in', 'with', 'you', 'we', 'our', 'will', 'or', 'at'].some((w) => words.has(w));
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
