/** What a team may say when it vouches. Safe in client components. */

export const VOUCH_STATUSES = ['waiting', 'shown', 'hidden', 'removed'] as const;
export type VouchStatus = (typeof VOUCH_STATUSES)[number];

/** What they saw, from this list only. Each is something the case study or a talk can show. */
export const SAW = {
  clear_thinking: 'Thinks clearly',
  knew_users: 'Understood our users',
  good_plan: 'A plan we could start on',
  strong_craft: 'Strong at the craft',
  knows_field: 'Knows the field',
  talks_well: 'Explains things simply',
  good_questions: 'Asks good questions',
  careful_facts: 'Careful with facts',
} as const;
export type Saw = keyof typeof SAW;
export const SAW_KEYS = Object.keys(SAW) as Saw[];
export const isSaw = (value: unknown): value is Saw =>
  typeof value === 'string' && Object.hasOwn(SAW, value);
export const SAW_MOST = 3;

export const LINE_SHORTEST = 20;
export const LINE_LIMIT = 200;
export const VOUCHES_A_DAY = 20;

/** Said wherever it shows. */
export const VOUCHED_BY = 'Vouched for by a hiring team on Rolish';

const CONTACT =
  /@|https?:|www\.|\.(com|in|co|io|org|net|ai)\b|(\d[\s-]?){7,}|linkedin|telegram|whatsapp/i;
const wordsOf = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
/** Too common to say which firm or person is meant. */
const TELLING = 5;

/** Does the text say this name: whole, or by its first word when that is long enough to tell? */
export function saysName(text: string, name: string): boolean {
  const words = wordsOf(text);
  const parts = wordsOf(name.replace(/\(fictional\)/gi, ''));
  const [first = ''] = parts;
  if (parts.length === 0) return false;
  return (
    ` ${words.join(' ')} `.includes(` ${parts.join(' ')} `) ||
    (first.length >= TELLING && words.includes(first))
  );
}

/** Why the line cannot be sent as it is, in words for the screen. Null: it can. */
export function lineProblem(
  line: string,
  about: { candidateName: string; companyName: string; mayNameCompany: boolean },
): string | null {
  if (line.length < LINE_SHORTEST) return 'Say it in a sentence: what did they do well?';
  if (line.length > LINE_LIMIT) return `Keep it to ${LINE_LIMIT} characters.`;
  if (CONTACT.test(line)) return 'Leave out addresses, links and numbers to reach somebody.';
  const names = wordsOf(about.candidateName).filter((word) => word.length > 2);
  if (wordsOf(line).some((word) => names.includes(word))) {
    return 'Leave out their name. Other teams see this before they know who it is.';
  }
  if (!about.mayNameCompany && saysName(line, about.companyName)) {
    return 'Your line names your company. Take the name out, or tick that it may be named.';
  }
  return null;
}
