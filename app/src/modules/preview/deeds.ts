/**
 * Whether a line of a resume says what the person did, by the word it starts with, and the same
 * line said in the first person. When unsure it is not one: an ambition, a list of skills or a
 * job title is never shown as something they did.
 */

const words = (text: string) => new Set(text.split(' '));

/** Past tense that does not end in "ed". */
const PAST = words(
  'led built rebuilt ran grew cut wrote rewrote made drove won set took sold taught began oversaw held kept brought spoke gave hit met sent spent spun undertook chose dealt',
);
/** Ends in "ed" and still says nothing was done. */
const NOT_DONE = words(
  'experienced skilled motivated dedicated detailed certified qualified seasoned accomplished talented interested limited united advanced related needed based distributed embedded applied focused committed driven organized organised unmatched varied tired married required preferred expected',
);
const NOW = words(
  'manage lead own run build handle drive write maintain coordinate oversee analyse analyze conduct prepare',
);
const GOING_ON = words(
  'managing leading handling building running driving designing developing writing maintaining coordinating creating analysing analyzing conducting overseeing preparing supporting selling reconciling processing recruiting negotiating auditing',
);
/** Not done, not done yet, or not done by them. */
const DOUBT =
  /\b(?:not|never|no (?:experience|knowledge|prior)|without (?:any )?(?:experience|knowledge)|basic|basics|beginner|learning|learnt|learned|familiar|familiarity|interested|aspiring|course|courses|coursework|certification|attended|enrolled|studied|completed training|seeking|looking for|willing)\b|n['’]t\b/i;

interface Start {
  kind: 'past' | 'now' | 'going_on' | 'responsible';
  /** Where the saying starts, past an "I" or "Successfully". */
  text: string;
}

function startOf(line: string): Start | null {
  const text = line.replace(/^I (?:have |had |also )?(?=[a-z])/, '');
  const [, first = '', next = ''] =
    /^(?:(?:[A-Z][a-z]+ly|Also|Single-handedly)\s+)?([A-Za-z-]+)\s+(\S)/.exec(text) ?? [];
  const word = first.toLowerCase();
  // A title goes on with a capital: "Lead Engineer", "Managing Director".
  const isSentence = /[a-z0-9₹$(~]/.test(next);
  if (word === 'responsible' && /\bresponsible for\b/i.test(text))
    return { kind: 'responsible', text };
  if (PAST.has(word)) return { kind: 'past', text };
  if (/^[a-z-]{3,}ed$/.test(word) && !NOT_DONE.has(word) && !/(?<!agr|guarant)eed$/.test(word))
    return { kind: 'past', text };
  if (NOW.has(word) && isSentence) return { kind: 'now', text };
  if (GOING_ON.has(word) && isSentence) return { kind: 'going_on', text };
  return null;
}

export const startsWithDeed = (line: string): boolean => startOf(line) !== null;

export const isDeed = (line: string): boolean =>
  line.length <= 300 && line.split(' ').length >= 4 && !DOUBT.test(line) && startOf(line) !== null;

/** "Led pricing for 3 markets" as "I led pricing for 3 markets." No other word is changed. */
export function inFirstPerson(line: string): string | null {
  const start = startOf(line);
  if (!start) return null;
  const said = start.text.replace(/^\S+/, (word) =>
    /^[A-Z]{2,}$/.test(word) ? word.toLowerCase() : word.charAt(0).toLowerCase() + word.slice(1),
  );
  const lead = {
    past: 'I ',
    now: 'I ',
    going_on: 'My work included ',
    responsible: 'I was ',
  }[start.kind];
  return `${lead}${said.replace(/[\s.;:,]+$/, '')}.`;
}
