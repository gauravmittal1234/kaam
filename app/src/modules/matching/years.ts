import type { MatchableRole } from '@/modules/roles';

/**
 * The years of work a posting asks for, read by fixed rules. The text comes from outside: it is
 * only ever searched for words. Where a number could be about something else, nothing is read.
 */

export interface YearsAsked {
  /** 0: somebody with no work behind them may apply. */
  min: number;
  /** Null: no upper end is given. */
  max: number | null;
}

/** Nobody asks for more; a larger number is something else. */
const MOST_YEARS = 25;
const LONGEST_SENTENCE = 600;

const NUMBERS = 'one two three four five six seven eight nine ten eleven twelve'.split(' ');
const N = `(?:\\d{1,2}(?:\\.\\d)?|${[...NUMBERS, 'fifteen'].join('|')})`;
const UNIT = '(?:year\\(s\\)|yr\\(s\\)|years?|yrs?|yoe)(?![a-z])';
const IN_WORDS = '(?: ?\\(\\w{1,8}\\))?';

/** "5+ years", "3 to 5 yrs", "5 years to 8 years", "three (3) years", "five or more years". */
const YEARS = new RegExp(
  `(?<![\\w₹$]|\\d[.,])(${N})${IN_WORDS} ?(\\+|plus\\b|or (?:more|above)\\b)?` +
    `(?: ?(?:(?:${UNIT})? ?(?:-|–|—|to\\b)|(and|or)\\b) ?(${N})${IN_WORDS})?` +
    ` ?(?:\\+|plus\\b|or (?:more|above)\\b)? ?[-–]? ?(${UNIT})`,
  'gi',
);
const MONTHS =
  /(?<![\w₹$]|\d[.,])(\d{1,2}) ?\+? ?(?:(?:-|–|to) ?(\d{1,2}) ?)?months?['’]? (?:of )?(?:\w+ ){0,2}experience\b/i;
/** "Experience: 3-5": a label, then a number and nothing else. */
const LABELLED =
  /\b(?:years? of (?:\w+ )?experience|exp(?:erience)?(?: required| level| range| needed)?(?: ?\(?(?:in )?(?:years?|yrs?)\)?)?) ?[:–-] ?(\d{1,2}) ?(?:\+|(?:-|–|to) ?(\d{1,2}) ?\+?)?(?= ?(?:$|[,;|)]))/i;

/** What the number is about when it is not the person's work. */
const NOT_WORK_AFTER = new RegExp(
  "^[\\s,'’)]*(?:ago|old|of age|or older|later|from now|in (?:business|operation|existence|a row)|" +
    '(?:of )?(?:(?:full[- ]?time|regular|integrated|formal|undergraduate|college|university|professional|engineering) )*' +
    '(?:degree|diploma|course|education(?! (?:sector|industry|domain|sales))|schooling|college|program(?:me)?(?! manag))|' +
    '(?:service |fixed[- ]?term )?(?:contract(?! manag)|bond|agreement|commitment|lock|warranty|vest|cliff|roadmap|plan\\b|tenure|anniversary|journey|history|legacy|sabbatical|visa)|' +
    'of (?:our|the company|tenure)\\b|' +
    'of (?:business|growth|innovation|excellence|history|existence|trust|legacy|service)(?= ?(?:$|[,.;)])))',
  'i',
);
const ELSEWHERE_AFTER =
  /^ ?(?:\w+ ){0,3}in (?:each|every|the same|a single|(?:your|their|the) (?:current|last|previous))\b|^[^,;]{0,60}\b(?:combined|collective(?:ly)?|between (?:us|them))\b/i;
const NOT_WORK_BEFORE =
  /\b(?:last|past|next|previous|coming|every|each|after|within|first|in|since|ages?|aged|contract|bond|duration|tenure|term|commitment|agreement|commit|period|vests?|vesting|stay|warranty)(?: (?:of|is|for|to|over|a|an|at least|minimum|just|under|only|about|around|limit|the))* ?[:–-]? ?$/i;
/** "A 3-year roadmap": one thing that lasts so long. */
const ONE_THING_BEFORE = /\b(?:a|an|the|our|this) ?$/i;

/** The sentence speaks of the company, or of people already there. */
const COMPANY =
  /\bwe\b|\b(?:our|the|this) (?:\w+ ){0,2}(?:company|firm|founders?|team|leaders\w*|group|studio|agency|brand|business|platform|product|organi[sz]ation)\b|\bfounders?\b|\b(?:founded|established|incorporated)\b/i;
/** "Acme has over 20 years of experience". */
const NAME_HAS = /^\W*[A-Z][\w&.]*(?: [A-Z][\w&.]*){0,3} (?:has|have|brings)\b[^,]{0,30}$/;
const COLLEAGUES =
  /\b(?:alongside|learn(?:ing)? from|(?:work|working|collaborate) (?:closely |directly )?with|led by|backed by|built by|founded by|team of|mentored by|guided by|reporting to)\b/i;
const SEEKS =
  /\b(?:look(?:ing)? for|seek\w*|need|require\w*|want|expect|hiring|must|should|ideal|you|your|candidates?|applicants?|someone|min(?:imum)?|at ?least|eligib\w*)\b/i;
/** "With over 25 years of experience, Acme is a leader". */
const COMPANY_LED = /^\W*(?:with|having|bringing|boasting)\b/i;
const THEN_COMPANY = /^[^,]*, (?!you\b|the (?:ideal|right)\b).*\b(?:is|are|has|have|we|our)\b/i;

const ABOUT_WORK =
  /\b(?:experienced?|exp|expertise|hands[- ]on|work(?:ed|ing) (?:in|with|on|as|at)|track record|background|qualification|pqe|relevant)\b/i;
const AT_LEAST = /\b(?:min(?:imum)?\.?|at ?least)(?: of)? ?:? ?$/i;
const AT_MOST = /\b(?:up ?to|less than|under|max(?:imum)?\.?(?: of)?|(?:not|no) more than) ?:? ?$/i;
/** "Someone with 3+ years": only in a sentence that asks. */
const HAS_BEFORE = /\b(?:with|have|has|having|bring) ?$/i;
const THEN_WORK = /^ ?(?:of|in|as|with|within|at|[a-z]+ing)\b/i;

const TOTAL = /\b(?:total|overall)\b/i;
/** "years of relevant work experience", and no word of in what. */
const WHOLE =
  /^['’]? ?(?:of )?(?:(?:professional|relevant|work|working|industry|proven|full[- ]time|hands[- ]on|prior|solid|strong) ){0,3}exp(?:erience)?\b ?(?:$|[.,;)]|is\b|required|needed)/i;
/** Skills and duties that years are asked for. */
const SKILLS =
  /\b(?:lead(?:ing)?|managing|mentoring|people management|leadership|python|java(?:script)?|typescript|golang|c\+\+|c#|php|ruby|kotlin|swift|scala|sql|nosql|postgres(?:ql)?|mysql|mongodb|redis|kafka|spark|airflow|snowflake|tableau|power bi|excel|aws|azure|gcp|docker|kubernetes|terraform|react|angular|vue|node(?:\.js)?|django|spring|figma|salesforce|sap|jira)(?![\w+#])/i;
const SKILL_NEXT = new RegExp(`^ ?(?:${SKILLS.source})`, 'i');
const SAYS_EXPERIENCE = /^['’]? ?(?:of )?(?:[\w/-]+ ){0,5}?experience\b/i;

const NICE_LINE =
  /\b(?:nice|good)[- ]to[- ]have\b|\ba (?:big |huge |strong |definite )?(?:plus|bonus|advantage)\b|\badded advantage\b|\bpreferred\b|\bdesirable\b/i;
const NICE_HEADING = /^\W*(?:nice|good)[- ]to[- ]have|^\W*(?:bonus|preferred|desir|even better)/i;
const HEADING =
  /^\W*(?:(?:key|core|basic|minimum|job|your|about|what|who|why|how|our|the) )?(?:requirement|qualif|must|responsib|skill|experience|benefit|perk|location|you\b|we\b|role|us\b)/i;
const EXPERIENCE_HEADING = /^\W*(?:[a-z]+ ){0,3}(?:experience|exp)\b[^.\d]{0,30}$/i;

const OR_WITH_DEGREE =
  /\bor\b(?: an?)?(?: \w+){0,2} ?$|\bor (?:an? )?(?:master|mba|m\.?tech|ph\.?d|bachelor|b\.?tech)/i;

const FRESH = '(?:freshers?|fresh (?:graduates?|grads?)|recent graduates?|new grad(?:uate)?s?)';
const FRESHER_TO = new RegExp(`\\b${FRESH} ?(?:to|-|–) ?$`, 'i');
const FRESH_YES = [
  new RegExp(
    `\\b${FRESH}\\b(?: (?:can|may|are|is|also|both|to))* ?(?:welcome|apply|eligible|encouraged|considered|okay|ok|preferred)\\b`,
    'i',
  ),
  new RegExp(
    `\\b(?:open to|only|(?:we are|we['’]re|now) hiring|looking for|suitable for|ideal for) (?:\\w+ ){0,2}${FRESH}\\b`,
    'i',
  ),
  new RegExp(`\\bexp(?:erience)?(?: \\w+)? ?[:–-] ?${FRESH}\\b`, 'i'),
  new RegExp(`^\\W*${FRESH}\\W*(?:only\\W*)?$`, 'i'),
  new RegExp(`\\b${FRESH} ?(?:to|or|-|–|/|&) ?${N}`, 'i'),
  /\bno (?:prior |previous |work ){0,2}experience (?:is )?(?:required|needed|necessary)\b(?! (?:in|with|of)\b)/i,
];
const FRESH_NO = /\b(?:not|no freshers|cannot|excuse|mentor\w*|train\w*|coach\w*)\b|n['’]t\b/i;
const BATCH =
  /\b(20\d\d)(?: ?(?:\/|,|-|&|and|or) ?(20\d\d))* (?:batch|pass[- ]?outs?|graduates?|grads?)\b|\b(?:batch(?:es)? of|class of|graduating in|passing out in) (20\d\d)\b/i;
const NOT_OUR_BATCH = /\b(?:founded|founders?|alumni|alumnus|started|by)\b/i;

const MAY_SAY = /year|yr|yoe|month|exp|fresh|batch|grad|pass|class/i;

const numberOf = (word: string) => {
  const at = NUMBERS.indexOf(word.toLowerCase());
  return at >= 0 ? at + 1 : word.toLowerCase() === 'fifteen' ? 15 : Number(word);
};

interface Found extends YearsAsked {
  isTotal: boolean;
  isNice: boolean;
  /** "or 3 years with a Master's degree": another way in, beside the one before it. */
  isOther: boolean;
}

const isSound = (min: number, max: number | null) =>
  min <= MOST_YEARS && (max === null || (max >= min && max <= 40));

/** What one sentence asks for. `heading`: the short line above it. */
function inSentence(sentence: string, heading: string, isNice: boolean): Found[] {
  const found: Found[] = [];
  const labelled = LABELLED.exec(sentence);
  if (labelled) {
    const min = Number(labelled[1]);
    const max = labelled[2] === undefined ? null : Number(labelled[2]);
    if (!isSound(min, max)) return [];
    return [{ min, max, isTotal: true, isNice, isOther: false }];
  }
  const all = [...sentence.matchAll(YEARS)];
  let from = 0;
  for (const [index, match] of all.entries()) {
    const end = match.index + match[0].length;
    const before = sentence.slice(from, match.index);
    const after = sentence.slice(end, all[index + 1]?.index ?? sentence.length);
    from = end;
    const [, first = '', plus, joined, second] = match;
    let min = Math.floor(numberOf(first));
    let max = second === undefined ? null : Math.ceil(numberOf(second));
    // "3 and 5 years" is a range only after "between".
    if (joined?.toLowerCase() === 'and' && !/\bbetween ?$/i.test(before)) {
      min = max ?? min;
      max = null;
    }
    const isFromFresher = FRESHER_TO.test(before);
    if (AT_MOST.test(before) || isFromFresher) {
      max = max ?? min;
      min = 0;
    } else if (/\d ?(?:months?|mos?) ?(?:-|–|to) ?$/i.test(before)) {
      max = max ?? min;
      min = 0;
    }
    if (!isSound(min, max)) continue;

    const near = after.slice(0, 90);
    const whole = sentence.slice(0, match.index);
    const isRange = plus !== undefined || second !== undefined || /\+/.test(match[0]);
    if (NOT_WORK_AFTER.test(near) || ELSEWHERE_AFTER.test(near)) continue;
    if (NOT_WORK_BEFORE.test(before.slice(-60))) continue;
    if (/\bage\b/i.test(before) && !ABOUT_WORK.test(near)) continue;
    if (ONE_THING_BEFORE.test(before) && !isRange && !SAYS_EXPERIENCE.test(near)) continue;
    if (
      [COMPANY, COLLEAGUES, NAME_HAS].some((pattern) => pattern.test(whole)) &&
      !SEEKS.test(whole)
    )
      continue;
    if (COMPANY_LED.test(whole) && THEN_COMPANY.test(after) && !SEEKS.test(after)) continue;

    const isUnderLabel =
      EXPERIENCE_HEADING.test(heading) && /^\W*$/.test(before) && /^\W*$/.test(after);
    const isAboutWork =
      isUnderLabel ||
      isFromFresher ||
      /yoe/i.test(match[5] ?? '') ||
      ABOUT_WORK.test(before.slice(-70)) ||
      ABOUT_WORK.test(near) ||
      AT_LEAST.test(before) ||
      (isRange &&
        (THEN_WORK.test(after) ||
          SKILL_NEXT.test(after) ||
          (HAS_BEFORE.test(before) && SEEKS.test(whole))));
    if (!isAboutWork) continue;
    found.push({
      min,
      max,
      isTotal:
        isUnderLabel ||
        TOTAL.test(before.slice(-40)) ||
        TOTAL.test(after.slice(0, 40)) ||
        /\bexp(?:erience)?(?: required| level| range)? ?[:–-] ?$/i.test(before) ||
        WHOLE.test(after),
      isNice: isNice || NICE_LINE.test(after),
      isOther: found.length > 0 && OR_WITH_DEGREE.test(before),
    });
  }
  if (found.length === 0 && all.length === 0) {
    const months = MONTHS.exec(sentence);
    if (months && !COMPANY.test(sentence.slice(0, months.index))) {
      found.push({
        min: Math.floor(Number(months[1]) / 12),
        max: months[2] === undefined ? null : Math.ceil(Number(months[2]) / 12),
        isTotal: false,
        isNice,
        isOther: false,
      });
    }
  }
  return found;
}

/** The years a posting asks for, and the people it is open to. Null: it does not say plainly. */
export function readYears(
  { title, descriptionText }: Pick<MatchableRole, 'title' | 'descriptionText'>,
  thisYear = new Date().getUTCFullYear(),
): YearsAsked | null {
  const found: Found[] = [];
  let isForFreshers = /\bfreshers?\b/i.test(title) && !FRESH_NO.test(title);
  let isNice = false;
  let heading = '';

  const isFresh = (sentence: string) => {
    if (FRESH_NO.test(sentence)) return false;
    if (FRESH_YES.some((pattern) => pattern.test(sentence))) return true;
    const batch = BATCH.exec(sentence);
    if (!batch || NOT_OUR_BATCH.test(sentence)) return false;
    return Number(batch[3] ?? batch[2] ?? batch[1]) >= thisYear - 1;
  };

  // In a title, a number of years says it by itself.
  const named = inSentence(`Experience ${title.replace(/\s+/g, ' ')}`, '', false)[0];
  if (named) found.push({ ...named, isTotal: true });

  for (const raw of descriptionText.split(/[\n\r•●▪◦·]+/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const isShort = line.length < 60 && !/\d/.test(line);
    if (isShort && NICE_HEADING.test(line)) isNice = true;
    else if (isShort && HEADING.test(line)) isNice = false;
    if (MAY_SAY.test(line)) {
      for (const each of line.split(/(?<!\b(?:min|max|exp|approx|yrs?|no))[.!?;] (?=[A-Z0-9])/)) {
        const sentence = each.slice(0, LONGEST_SENTENCE);
        if (!MAY_SAY.test(sentence)) continue;
        if (isFresh(sentence)) isForFreshers = true;
        found.push(...inSentence(sentence, heading, isNice));
      }
    }
    heading = isShort ? line : '';
  }

  const asked = choose(found);
  if (!isForFreshers) return asked;
  // "Freshers welcome" beside six years: two jobs in one text, or a line left from another.
  if (asked && asked.min >= 3) return null;
  return { min: 0, max: asked ? asked.max : 0 };
}

const lowest = (list: Found[]) =>
  list.reduce<Found | undefined>(
    (low, each) => (low && low.min <= each.min ? low : each),
    undefined,
  );

const highest = (list: Found[]) =>
  list.reduce<Found | undefined>(
    (high, each) => (high && high.min >= each.min ? high : each),
    undefined,
  );

/**
 * The one about all of somebody's work, when it says so. Else the most that is asked: five years
 * of Java and two of AWS need five years of work.
 */
function choose(all: Found[]): YearsAsked | null {
  const must = all.filter((each) => !each.isNice);
  // Preferred years count where no others are given, and never those for one skill.
  const list = must.length > 0 ? must : all.filter((each) => each.isTotal);
  const other = list.findIndex((each) => each.isOther);
  const chosen =
    other > 0
      ? lowest(list.slice(other - 1, other + 1))
      : (list.find((each) => each.isTotal) ?? highest(list));
  return chosen ? { min: chosen.min, max: chosen.max } : null;
}

// --- in words --------------------------------------------------------------------------------

export const yearsText = (years: number) => (years === 1 ? '1 year' : `${years} years`);

/** Nothing but "freshers welcome": no number of years to compare with. */
export const isForFreshers = ({ min, max }: YearsAsked): boolean => min === 0 && !max;

/** "Asks for 3 to 5 years.", "Open to freshers." */
export const asksText = ({ min, max }: YearsAsked): string =>
  isForFreshers({ min, max })
    ? 'Open to freshers.'
    : max === null || max === min
      ? `Asks for ${yearsText(min)}.`
      : `Asks for ${min} to ${yearsText(max)}.`;

/** The level someone with these years usually has. */
export const levelFor = (years: number): number =>
  years < 2 ? 1 : years < 5 ? 2 : years < 9 ? 3 : years < 14 ? 4 : 5;
