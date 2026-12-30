/**
 * Rules, in code, for a sentence that the extraction pass said holds no claim. The
 * extraction pass reads the job post and the company's pages, so its "no claim" is the word
 * of something that outside text could have talked to. A sentence that trips one of these
 * rules states a fact whatever any AI says, and without evidence it is not kept.
 *
 * The rules lean towards removing: a plain greeting, question or plan passes; anything
 * with a figure, a date, a named employer or a first-person statement of record does not.
 */

/**
 * A number may stand in a sentence with no claim only as the length or the time of a
 * meeting or a plan: "20 minutes", "the first 90 days", "4 pm", "4:30 pm", "the 14th".
 */
const PLAN_UNIT =
  /^([-\s]?(minutes?|mins?|hours?|hrs?|days?|weeks?|am|pm|a\.m\.|p\.m\.)|st|nd|rd|th)(?![\w])/i;
const NUMBER = /\d[\d.,:]*/g;
/** "Days 30 to 60" and "weeks 1-4", which are only times when the sentence is a proposal. */
const PLAN_SPAN = /\b(days?|weeks?|months?)\s+\d{1,3}\s*(to|and|-|\u2013)\s*\d{1,3}\b(?!\s*%)/gi;
const PROPOSAL = /\bI(\s+would|\s+will|['\u2019]d|['\u2019]ll)\b/;

const SPELLED =
  'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|several|dozens?|many';

/**
 * A small count as a plan has it: "ten merchants", "2 stores", "weeks 1 to 4". Not after a word
 * that says whose they are or that they are there ("your 40 engineers"), and never a share, an
 * amount or a growth, which the patterns below still see.
 */
const PLANNED_COUNT = new RegExp(
  `(?<!\\b(?:your|our|the|its|their|my|has|have|had|are|is|were|was)\\s)\\b(?:(?:weeks?|days?|months?)\\s+\\d{1,3}(?:\\s*(?:to|and|-|\u2013)\\s*\\d{1,3})?|\\d{1,2}|${SPELLED})\\b(?![.,:]?\\d|\\s*(?:%|percent|per cent|x\\b|times\\b|lakhs?|crores?|hundreds?|thousands?|millions?|billions?))`,
  'gi',
);

const PATTERNS: RegExp[] = [
  // Growth and size said in words.
  /\b(doubled|tripled|trebled|quadrupled|halved|two-?fold|three-?fold|ten-?fold)\b/i,
  /\b(hundreds?|thousands?|millions?|billions?|lakhs?|crores?|percent|per cent)\b/i,
  // Money.
  /[₹$€£]/,
  // A count of people, years or things, spelled out.
  new RegExp(
    `\\b(${SPELLED})\\s+(years?|months?|quarters?|people|engineers?|designers?|analysts?|managers?|reports?|teams?|customers?|clients?|merchants?|users?|countries|cities|markets?|products?|patents?|awards?|companies|startups?)\\b`,
    'i',
  ),
  new RegExp(`\\b(team|staff|group)\\s+of\\s+(${SPELLED})\\b`, 'i'),
  // Dates.
  /\b(january|february|march|april|june|july|august|september|october|november|december)\b/i,
  // What someone is or was, and what they did.
  /\b(I am|I'm|I was|I have been|I've been|I work|I worked|I serve|I served)\s+(as\s+)?(a|an|the)\b/i,
  /\b(I|we)\s+(have\s+|had\s+|also\s+|previously\s+|recently\s+)*(led|managed|grew|launched|shipped|founded|co-founded|won|built|ran|reduced|increased|cut|saved|scaled|hired|raised|earned|graduated|studied|headed|delivered|designed|owned|drove)\b/i,
  /\b(award|prize|patent|degree|certified|certification|promoted|ranked)\b/i,
];

/** The sentence without the small counts that only a plan has: "ten merchants", "weeks 1 to 4". */
export const withoutPlannedCounts = (text: string) => text.replace(PLANNED_COUNT, ' ');
/** "I would…", "I'll…": what the candidate proposes. */
export const isProposal = (text: string) => PROPOSAL.test(text);

const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** A name as it would be written in a sentence: without a bracketed note after it. */
export const bareName = (name: string) => fold(name.replace(/\([^)]*\)/g, ' '));

/**
 * Whether the sentence states something that needs evidence, by rule. `entities` are the
 * names of the candidate's employers and schools: a sentence that names one is about the
 * candidate's record. `isPlan`: a line of a plan, where "sit with ten merchants" is a step and
 * not a count of anything that is there.
 */
export function statesFactByRule(text: string, entities: string[] = [], isPlan = false): boolean {
  if (isPlan) return statesFactByRule(text.replace(PLANNED_COUNT, ' '), entities);
  const counted = PROPOSAL.test(text) ? text.replace(PLAN_SPAN, '$1') : text;
  for (const match of counted.matchAll(NUMBER)) {
    const digits = match[0].replace(/[.,:]+$/, '');
    const after = counted.slice((match.index ?? 0) + digits.length);
    if (!PLAN_UNIT.test(after)) return true;
  }
  if (PATTERNS.some((pattern) => pattern.test(text))) return true;
  const folded = fold(text);
  return entities.map(bareName).some((name) => name.length >= 3 && folded.includes(name));
}

/** Whether the sentence is said by the candidate about themselves. */
export function isFirstPerson(text: string): boolean {
  return /\b(I|I'm|I've|I'd|I'll|me|my|mine|myself|we|our|ours|us)\b/.test(
    text.replace(/[\u2018\u2019]/g, "'"),
  );
}

/** Asking for a talk: it opens with the ask itself, and names a way of talking. */
const ASKS = /^(could|can|would|may|shall|will|do|are|is|when|what)\b/i;
const TALK =
  /\b(speak|talk|call|meet|chat|connect|discuss|minutes?|coffee|time|free|available|suits?)\b/i;
const MAX_ASK_WORDS = 20;

/**
 * "Could we speak this week?" is a question and not a claim: there is nothing in it to check.
 * Only a short one that asks for a talk. Any other question can carry a fact inside it.
 */
export function isPlainAsk(text: string, entities: string[] = []): boolean {
  const asked = text.trim();
  return (
    asked.endsWith('?') &&
    ASKS.test(asked) &&
    TALK.test(asked) &&
    asked.split(/\s+/).length <= MAX_ASK_WORDS &&
    !statesFactByRule(asked, entities)
  );
}
