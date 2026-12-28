// "The missing line in your resume": pasted text to lines, and lines to a few questions. The rules that read
// a line come from the app (resumerules.mjs). Nothing here guesses, suggests or works out a figure.
import { resumeRules } from './resumerules.mjs';

const BULLET = /^\s*(?:[•●▪◦‣⁃∙·■□➢➤►✓✔★*\uf0a7\uf0b7\uf0d8–—-]+\s*|o\s+(?=[A-Z])|\d{1,2}[.)]\s+)/u;
const ONLY_BULLET = /^\s*(?:[•●▪◦‣⁃∙·■□➢➤►✓✔★*\uf0a7\uf0b7\uf0d8–—-]|o)\s*$/u;
const WORK = /^(?:(?:work|professional|relevant|industry)\s+)?(?:experience|history|employment|internships?|projects?|achievements?|accomplishments|responsibilities|key responsibilities|roles? and responsibilities|positions? of responsibility|leadership|volunteer\w*|extra-?curricular\w*|activities|career history|academic projects?|key projects?|personal projects?)\b/i;
const OTHER = /^(?:(?:professional|career|executive|technical|key|core|personal|educational|academic|other)\s+)?(?:summary|objective|profile|about(?: me)?|education|qualifications?|skills?|tools|technologies|competenc\w+|certifications?|certificates?|courses?|languages?|hobbies|interests?|personal (?:details|information)|details|contact|references?|declaration|strengths?)\b/i;
const DATED = /\b(?:19|20)\d\d\s*(?:-|–|—|to)\s*(?:(?:[a-z]{3,9}\.?,?\s*)?(?:19|20)\d\d|present|current|now|till date|date)\b/i;
const CONTACT = /\S@\S|\bhttps?:|\bwww\.|linkedin\.com|github\.com|(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/i;
const SHORT_FORMS = /\b(?:pvt|ltd|co|inc|corp|dr|mr|mrs|ms|st|no|vs|approx|sr|jr|dept|govt|rs|e\.g|i\.e)$/i;
/** A line that stops here has gone on to the next one. */
const HANGS = /(?:,|&|\b(?:a|an|the|of|for|to|in|on|at|by|with|and|or|from|across))$/i;
export const MOST_LETTERS = 30000;
export const MOST_QUESTIONS = 5;

const flat = (text) => text.replace(/\s+/g, ' ').trim();
/** A short line that names a part of the resume: 'work', 'other', or null when it is not a heading. */
function headingOf(text) {
  const bare = flat(text).replace(/^[^\p{L}]+|[\s:|_–—-]+$/gu, '');
  if (!bare || bare.split(' ').length > 5 || /[.,;]/.test(bare)) return null;
  // "Experience" and "WORK EXPERIENCE" are headings. "Languages: Hindi" is a line of its own part.
  return WORK.test(bare) ? 'work' : OTHER.test(bare) ? 'other' : null;
}

/** The lines of a resume, each with the place of its words in the text, so that it can be replaced there. */
export function linesOf(text) {
  const items = [];
  let part = 'work', at = 0, open = null, waiting = false;
  for (const raw of text.split('\n')) {
    const from = at;
    at += raw.length + 1;
    if (!raw.trim()) { if (!waiting) open = null; continue; }
    if (ONLY_BULLET.test(raw)) { open = null; waiting = true; continue; }
    const bullet = BULLET.exec(raw), own = bullet ? raw.slice(bullet[0].length) : raw;
    const heading = bullet ? null : headingOf(raw) ?? (/^\s*[a-z ]{4,24}:\s*\S/i.test(raw) && OTHER.test(raw.trim()) ? 'aside' : null);
    if (heading === 'work' || heading === 'other') { part = heading; open = null; waiting = false; continue; }
    const start = from + raw.length - own.trimStart().length, end = from + raw.trimEnd().length;
    if (end <= start) continue;
    // The rest of a line that was broken in two by the paste.
    const before = open && text.slice(open.start, open.end);
    const goesOn = open && !bullet && !waiting && !DATED.test(own) && !/[.;:]$/.test(before)
      && (/^\s*[a-z(&,]/.test(own) || HANGS.test(before) || (open.isListed && open.last >= 60 && !resumeRules?.openingVerb(flat(own))));
    if (goesOn && heading !== 'aside') { open.end = end; open.last = raw.trimEnd().length; continue; }
    open = { start, end, isListed: Boolean(bullet) || waiting, last: raw.trimEnd().length, part: heading === 'aside' ? 'other' : part };
    waiting = false;
    items.push(open);
  }
  // One paragraph may hold several sentences. Each is read by itself.
  return items.flatMap((item) => {
    const words = text.slice(item.start, item.end), cuts = [];
    for (const m of words.matchAll(/([a-z\d%)])\.\s+(?=[A-Z])/g)) if (!SHORT_FORMS.test(words.slice(0, m.index + 1))) cuts.push([m.index + 2, m.index + m[0].length]);
    let start = 0;
    return [...cuts, [words.length, words.length]].map(([end, next]) => {
      const one = { start: item.start + start, end: item.start + end, isListed: item.isListed, part: item.part, text: flat(words.slice(start, end)) };
      start = next;
      return one;
    });
  });
}

const isChange = (title) => /^(?:Better|Down)/.test(title);
/** Verbs offered for a thing the rules do not know read badly ("Led React and Redux"), so those are left out. */
const sound = (options) => options.some((o) => o.id === 'own') ? [] : options;

/** What to ask about one line, or null. `family` is the kind of work, when a title gives it away. */
export function askAbout(line, tense = 'past', family = null) {
  const r = resumeRules, { text } = line;
  if (text.length > 320 || text.split(' ').length < 2) return null;
  const weak = r.weakOpening(text, tense), opening = weak ?? r.firstPerson(text, tense) ?? r.passive(text, tense);
  if (!opening && !line.isListed && !r.openingVerb(text)) return null;
  const options = opening ? sound(opening.options) : [], first = options[0];
  // "Responsible for managing a team" is asked about as "Managed a team", so one answer mends both.
  const base = first && !first.note && first.parts?.every((p) => typeof p === 'string') ? first.parts.join('') : text;
  const about = { quote: text, start: line.start, end: line.end };
  const number = r.missingNumber(base, family) ?? r.missingNumber(text, family);
  // The app offers milliseconds first for any "response time". Outside tech work, people mean minutes.
  const inMinutes = (o) => o.id !== 'ms' ? o : { ...o, id: 'minutes', label: 'Minutes', parts: o.parts.map((p) => typeof p === 'string' ? p.replace('milliseconds', 'minutes') : { ...p, label: p.label.replace('milliseconds', 'minutes') }) };
  if (number && family !== 'tech' && !/\b(?:api|page|query|server|load|latency)\b/i.test(text)) number.options = number.options.map(inMinutes);
  if (number) return { ...about, kind: 'number', weight: isChange(number.title) || number.title === 'How many people?' ? 90 : 80, title: number.title, why: 'A reader remembers a number.', options: number.options, without: r.withoutNumber(base) };
  const from = r.missingBase(text);
  if (from) return { ...about, kind: 'base', weight: 75, title: from.title, why: 'A percentage says more when a reader knows where it began.', options: from.options };
  if (weak && options.length) return { ...about, kind: 'opening', weight: 60, mark: weak.mark, title: 'What did you do here?', why: `“${text.slice(...weak.mark)}” does not say. Start with the work itself.`, options };
  return null;
}

/**
 * The few questions worth asking about a whole resume, the most useful first.
 * Numbers are asked for until half the lines have one: a resume where every line has a figure reads like a sum.
 */
export function readResume(text) {
  const r = resumeRules;
  const all = linesOf(text);
  const secrets = [...new Set(all.map((l) => r.personal(l.text)?.what).filter(Boolean))];
  const family = all.filter((l) => !l.isListed && l.text.split(' ').length <= 12 && !r.openingVerb(l.text)).map((l) => r.familyOf(l.text)).find(Boolean) ?? null;
  const work = all.filter((l) => l.part === 'work' && !CONTACT.test(l.text) && !DATED.test(l.text) && !r.personal(l.text) && !r.declaration(l.text)
    && (l.isListed || r.openingVerb(l.text) || r.weakOpening(l.text, 'past') || r.firstPerson(l.text, 'past') || r.passive(l.text, 'past')) && l.text.split(' ').length > 1);
  const forms = work.map((l) => r.openingVerb(l.text)?.form);
  const tense = forms.filter((f) => f === 'base' || f === 's').length > forms.filter((f) => f === 'past').length ? 'now' : 'past';
  const withNumber = work.filter((l) => r.hasFigure(l.text)).length;
  let wanted = Math.ceil(work.length / 2) - withNumber;
  const perTitle = new Map();
  const questions = work.map((l) => askAbout(l, tense, family)).filter(Boolean)
    .sort((a, b) => b.weight - a.weight || a.start - b.start)
    .filter((q) => {
      const same = perTitle.get(q.title) ?? 0;
      if (same >= 2 || (q.kind === 'number' && q.weight < 90 && wanted <= 0)) return false;
      if (q.kind === 'number') wanted -= 1;
      perTitle.set(q.title, same + 1);
      return true;
    }).slice(0, MOST_QUESTIONS);
  return { questions, lines: work.length, withNumber, secrets };
}

export const isBlank = (part) => typeof part === 'object' && 'id' in part;
/** The finished line, or the line with a gap where nothing has been typed. */
export function lineOf(parts, values, gap = '____') {
  return parts.map((p) => typeof p === 'string' ? p : isBlank(p) ? values[p.id]?.trim() || gap : values[p.of]?.trim() === '1' ? p.one : p.many).join('');
}
/** The first blank that still needs something, and what to say about it. Null when the line is finished. */
export function blankProblem(parts, values) {
  for (const part of parts) {
    if (!isBlank(part)) continue;
    const typed = values[part.id]?.trim() ?? '', say = (text) => ({ id: part.id, text, isEmpty: !typed });
    if (!typed) return say(part.kind === 'number' ? 'Type your number.' : 'Fill in the blank.');
    if (part.kind !== 'number') continue;
    if (!/^\d[\d,]*(?:\.\d+)?$/.test(typed)) return say('Type only the number, with no words or signs.');
    const n = Number(typed.replaceAll(',', ''));
    if (n === 0 && !/after/i.test(part.label)) return say('A zero will not help this line. Skip it instead.');
    if (n > 100 && /^percent/i.test(part.label) && !/target/i.test(part.label) && !/^(?:grew|increased|improved|raised|boosted|doubled|expanded|scaled)/i.test(typeof parts[0] === 'string' ? parts[0] : '')) return say('This is more than 100 percent. Check it.');
  }
  return null;
}
/** The text with one line changed: the copy of it nearest to where it stood. Null when it is no longer there. */
export function putLine(text, was, line, near = 0) {
  let best = -1;
  for (let at = text.indexOf(was); at >= 0; at = text.indexOf(was, at + 1)) if (best < 0 || Math.abs(at - near) < Math.abs(best - near)) best = at;
  return best < 0 ? null : text.slice(0, best) + line + text.slice(best + was.length);
}
