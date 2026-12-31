import { isDay } from '@/lib/india-time';
import { currenciesIn, HOME_CURRENCY } from '@/lib/currencies';
import { moneyInWords } from '@/lib/rupees';

/**
 * What can be read, for certain, out of an offer somebody pastes. A figure counts only beside its
 * own word ("Fixed pay: ₹42 lakh", "36 LPA fixed"), a name only behind its label or in "offer you
 * the position of ... at ...". A CTC is kept apart: it does not say what is fixed. What the text
 * says in two ways is left out and named. Runs in the browser, with no AI, and guesses nothing.
 */
export interface LetterFacts {
  company?: string;
  role?: string;
  fixedYearly?: number;
  variableYearly?: number;
  joiningBonus?: number;
  /** The whole cost to the company. It fills no box. */
  ctcYearly?: number;
  startDate?: string;
  answerBy?: string;
  /** Another currency than rupees, named beside a figure. */
  currency?: string;
  unclear?: LetterFact[];
}
export type LetterFact = Exclude<keyof LetterFacts, 'unclear' | 'currency'>;

type Pay = 'fixedYearly' | 'variableYearly' | 'joiningBonus' | 'ctcYearly';
const LABELS: Record<Pay, string> = {
  joiningBonus: '(?:joining|sign(?:ing)?[\\s-]?on|signing)\\s+bonus',
  variableYearly:
    'variable(?:\\s+(?:pay|component|compensation))?|performance\\s+bonus|annual\\s+bonus',
  fixedYearly: 'fixed(?:\\s+(?:pay|salary|component|compensation|ctc))?|base(?:\\s+(?:pay|salary))',
  ctcYearly:
    'c\\.?t\\.?c\\b\\.?|cost[\\s-]+to[\\s-]+(?:the[\\s-]+)?company|total\\s+(?:annual\\s+)?compensation|(?:annual|total|pay|salary)\\s+package|package',
};
const PAYS = Object.keys(LABELS) as Pay[];
const AMOUNT =
  '(?:₹|\\brs\\.?|\\binr)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(crores?|cr|lakhs?|lacs?|lpa|l)?\\b(?!\\s*%)';
const TOKENS = new RegExp(
  `${PAYS.map((pay) => `(?<${pay}>\\b(?:${LABELS[pay]})(?!\\w))`).join('|')}|(?<amount>${AMOUNT})`,
  'gi',
);
/** Under this, a bare figure is a clause number or a year, not a year's pay. */
const LEAST = 10_000;
/** A label and its figure stand near each other. */
const NEAR = 40;

function rupees(figure: string, unit: string | undefined): number | undefined {
  const value = Number(figure.replace(/,/g, ''));
  const times = !unit ? 1 : /^cr/i.test(unit) ? 10_000_000 : 100_000;
  const amount = Math.round(value * times);
  return Number.isFinite(amount) && amount >= LEAST && amount <= 1_000_000_000 ? amount : undefined;
}

interface Token {
  pay: Pay | null;
  /** Null: a figure for a month, which is not one for a year. */
  amount: number | null;
  from: number;
  to: number;
}

/** The names of pay and the figures of one clause, in their order. */
function tokensOf(clause: string): Token[] {
  const tokens: Token[] = [];
  for (const match of clause.matchAll(TOKENS)) {
    const from = match.index;
    const to = from + match[0].length;
    const last = tokens.at(-1);
    const between = clause.slice(last?.to ?? 0, from);
    const pay = PAYS.find((each) => match.groups?.[each]) ?? null;
    if (pay) {
      // "Cost to company CTC" is one name; "fixed + variable" is a name for neither.
      if (last?.pay === pay) last.to = to;
      else if (last?.pay && /^\s*(?:\+|&|\/|and|plus)\s*$/i.test(between)) {
        tokens.pop();
      } else tokens.push({ pay, amount: null, from, to });
      continue;
    }
    const [figure, unit] = match.slice(-2);
    const amount = rupees(figure ?? '', unit);
    // Not the end of a longer number, such as a reference.
    if (!amount || /[\d/-]$/.test(clause.slice(0, from))) continue;
    const isMonthly =
      /\bmonthly\b|\b(?:per|a|each)\s+month\b/i.test(between) ||
      /^(?:\/-)?\s*(?:(?:per|a|each|every|\/)\s*)?month(?:ly)?\b|^(?:\/-)?\s*p\.?m\b/i.test(
        clause.slice(to),
      );
    tokens.push({ pay: null, amount: isMonthly ? null : amount, from, to });
  }
  return tokens;
}

/** Which figure belongs to which name. A name with a figure on both sides gets neither. */
function payIn(clause: string): [Pay, number][] {
  const tokens = tokensOf(clause);
  const isLabel = (at: number) => Boolean(tokens[at]?.pay);
  const alternates = tokens.every((_, at) => at === 0 || isLabel(at) !== isLabel(at - 1));
  const isNear = (a: Token, b: Token) => b.from - a.to <= NEAR;
  return tokens.flatMap((token, at): [Pay, number][] => {
    if (!token.pay) return [];
    const before = tokens[at - 1];
    const after = tokens[at + 1];
    const left = before && !before.pay && isNear(before, token) ? before : null;
    const right = after && !after.pay && isNear(token, after) ? after : null;
    // In "fixed 36, variable 4" the name comes first throughout; in "36 fixed, 4 variable" last.
    const mine = alternates ? (isLabel(0) ? right : left) : left && right ? null : (left ?? right);
    return mine?.amount ? [[token.pay, mine.amount]] : [];
  });
}

const clausesOf = (line: string): string[] =>
  line
    // "(CTC)" and "(per annum)" belong to the words before them; "(₹2 lakh a month)" does not.
    .replace(/\(([^()\d]*)\)/g, ' $1 ')
    .replace(/\brs\./gi, 'Rs')
    .split(/[();]|\.\s/);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = `(${MONTHS.join('|')})[a-z]*\\.?`;
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const DATES: [RegExp, (parts: (string | undefined)[]) => (string | undefined)[]][] = [
  [/\b(\d{4})-(\d{2})-(\d{2})\b/, ([year, month, day]) => [year, month, day]],
  // Written the Indian way: the day first.
  [/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/, ([day, month, year]) => [year, month, day]],
  [
    new RegExp(`\\b${DAY}(?:\\s+of)?[\\s-]+${MONTH}(?:[\\s,-]+(\\d{4})\\b)?`, 'i'),
    ([day, month, year]) => [year, month, day],
  ],
  [
    new RegExp(`\\b${MONTH}\\s+${DAY}\\b(?:[\\s,]+(\\d{4})\\b)?`, 'i'),
    ([month, day, year]) => [year, month, day],
  ],
];

/** The first day named in a piece of text. Without a year it is the next such day. */
function dayIn(text: string, today: string): string | null {
  const found = DATES.flatMap(([pattern, order]) => {
    const match = pattern.exec(text);
    return match ? [{ at: match.index, parts: order(match.slice(1)) }] : [];
  }).sort((a, b) => a.at - b.at)[0];
  if (!found) return null;
  const [year, month = '', day = ''] = found.parts;
  const number = /^\d+$/.test(month) ? Number(month) : MONTHS.indexOf(month.toLowerCase()) + 1;
  const write = (in_: string) =>
    `${in_}-${String(number).padStart(2, '0')}-${day.padStart(2, '0')}`;
  const thisYear = today.slice(0, 4);
  const written = write(year ?? thisYear);
  const next = !year && written < today ? write(String(Number(thisYear) + 1)) : written;
  return isDay(next) ? next : null;
}

const DAY_LABELS = {
  answerBy:
    /\b(?:(?:answer|reply|respond|revert|accept(?:ance)?|sign(?:ed)?|please confirm|let us know)\b[^.;\n\d]{0,60}?\b(?:on or before|by|until|till)|(?:valid|open)(?: for acceptance)? (?:till|until|up ?to|through)|valid(?:ity)?(?: till| until)?\s*:|(?:offer )?(?:expires|lapses)(?: on)?|last (?:date|day) (?:to|for|of) (?:accept|acceptance|reply|answer)\w*)/gi,
  startDate:
    /\b(?:date of (?:joining|commencement)|(?:joining|start(?:ing)?) date|doj|(?:join|joining|start|starting)(?: us| work)? (?:on|from))\b/gi,
};

const NAME_LABELS = {
  company: /^\W*(?:company|employer|organi[sz]ation)(?: name)?\s*[:–-]\s*(\S.*)$/i,
  role: /^\W*(?:role|position|designation|job title|title)(?: offered)?\s*[:–-]\s*(\S.*)$/i,
};
const PROPER = "[A-Z][\\w&'’/-]*(?:[ ](?:[A-Z&][\\w&'’/-]*|of|and|for))*";
const SENTENCE = new RegExp(
  `[Oo]ffer(?:ing)? you (?:the |a |an )?(?:(?:role|position|post|job) (?:of|as) (?:an? |the )?)?(${PROPER})(?: (?:role|position))? (?:at|with) (${PROPER})`,
);

/** `today` as a day in India, for a date without a year. */
export function readLetter(text: string, today: string): LetterFacts {
  const found = new Map<LetterFact, Set<string | number>>();
  const add = (fact: LetterFact, value: string | number) =>
    found.set(fact, (found.get(fact) ?? new Set()).add(value));

  for (const line of text.split('\n')) {
    for (const clause of clausesOf(line)) for (const [pay, sum] of payIn(clause)) add(pay, sum);
    for (const fact of ['company', 'role'] as const) {
      const name = NAME_LABELS[fact]
        .exec(line)?.[1]
        ?.trim()
        .replace(/[.,;]+$/, '');
      if (name && name.length <= 120) add(fact, name);
    }
    for (const fact of ['answerBy', 'startDate'] as const) {
      for (const label of line.matchAll(DAY_LABELS[fact])) {
        // As far as the end of its sentence, and no further than a day and a time take.
        const from = label.index + label[0].length;
        const day = dayIn(line.slice(from, from + 48).split(/;|\.\s+(?=[A-Z])/)[0] ?? '', today);
        if (day) add(fact, day);
      }
    }
  }
  const sentence = SENTENCE.exec(text);
  if (sentence) {
    if (!found.has('role')) add('role', sentence[1] as string);
    if (!found.has('company')) add('company', sentence[2] as string);
  }

  const facts: Record<string, unknown> = {};
  const unclear: LetterFact[] = [];
  for (const [fact, values] of found) {
    if (values.size === 1) facts[fact] = [...values][0];
    else unclear.push(fact);
  }
  const currencies = currenciesIn(text);
  // Figures in two currencies: which is which is theirs to say.
  if (currencies.length > 1) for (const pay of PAYS) delete facts[pay];
  const [currency] = currencies;
  const isAbroad = currencies.length === 1 && currency !== HOME_CURRENCY;
  return {
    ...facts,
    ...(isAbroad ? { currency } : {}),
    ...(unclear.length > 0 ? { unclear } : {}),
  };
}

const NAMES: Record<LetterFact, string> = {
  company: 'company',
  role: 'role',
  fixedYearly: 'fixed pay',
  variableYearly: 'variable',
  joiningBonus: 'joining bonus',
  ctcYearly: 'the CTC',
  startDate: 'start date',
  answerBy: 'answer by',
};

/** What to say about it: what was filled in, what was not and why, and what is still to ask. */
export function sayLetter(facts: LetterFacts, filled: LetterFact[]): string[] {
  const { ctcYearly, fixedYearly, currency, unclear = [] } = facts;
  const names = (list: LetterFact[]) =>
    list
      .map((fact) => NAMES[fact])
      .join(', ')
      .replace(/, ([^,]*)$/, ' and $1');
  const parts = [
    filled.length > 0
      ? `Filled in ${names(filled)}. Check ${filled.length > 1 ? 'them' : 'it'} below.`
      : null,
    ctcYearly && !fixedYearly
      ? `The CTC is ${moneyInWords({ min: ctcYearly, max: ctcYearly, currency })}, and the text does not say how much of it is fixed. How does it split into fixed and variable?`
      : null,
    unclear.length > 0
      ? `The text gives more than one answer for ${names(unclear)}, so that is left to you.`
      : null,
  ].filter((part) => part !== null);
  return parts.length > 0
    ? parts
    : ['Nothing in it says for certain what it is. Fill it in below.'];
}
