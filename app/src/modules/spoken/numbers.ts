/**
 * Whether every figure in a written line was really said. A rule, not a judgement: the AI may
 * tidy the words of a line, and may never add, change or work out a number.
 */

const UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
/** Hindi in Latin letters, in the spellings people and transcribers use most. */
const HINDI: Record<string, number> = {
  ek: 1,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  chhah: 6,
  chah: 6,
  aath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  barah: 12,
  baarah: 12,
  pandrah: 15,
  bees: 20,
  pachees: 25,
  pachis: 25,
  tees: 30,
  paintees: 35,
  chalis: 40,
  chaalis: 40,
  paintalis: 45,
  pachas: 50,
  pachaas: 50,
  sattar: 70,
  pachhattar: 75,
  assi: 80,
  nabbe: 90,
  dedh: 1.5,
  dhai: 2.5,
  dhaai: 2.5,
};
/** These are also everyday words ("do", "with"), so they count only before something counted. */
const HINDI_AMBIGUOUS: Record<string, number> = { do: 2, saat: 7, saath: 60, sath: 60 };
const SCALE: Record<string, number> = {
  hundred: 100,
  sau: 100,
  k: 1e3,
  thousand: 1e3,
  hazar: 1e3,
  hazaar: 1e3,
  lakh: 1e5,
  lakhs: 1e5,
  lac: 1e5,
  lacs: 1e5,
  million: 1e6,
  mn: 1e6,
  crore: 1e7,
  crores: 1e7,
  cr: 1e7,
  billion: 1e9,
  bn: 1e9,
};
const PERCENT = new Set(['%', 'percent', 'pct', 'pratishat', 'fisadi', 'taka']);
const COUNTED_IN_HINDI = new Set([
  ...['saal', 'mahine', 'mahina', 'din', 'ghante', 'hafte', 'log', 'logon', 'logo', 'baar'],
  ...['guna', 'store', 'stores', 'team', 'teams', 'branch', 'gaadi', 'aadmi', 'minute'],
]);
const TO = new Set(['to', 'se', 'and', 'or', 'ya', '-']);

/** "doubled" is a figure too. */
const FOLD: [RegExp, RegExp][] = [
  [/\bdoubl(?:ed?|ing)\b|\btwo-?fold\b/i, /\bdoubl\w*|\btwice\b|\bdugn\w*|\bdo ?guna\b|\b2 ?x\b/i],
  [
    /\btripl(?:ed?|ing)\b|\bthree-?fold\b/i,
    /\btripl\w*|\bthree times\b|\btigun\w*|\bteen ?guna\b|\b3 ?x\b/i,
  ],
  [/\bhalv(?:ed?|ing)\b|\b(?:in|by) half\b/i, /\bhal[fv]\w*|\badh[aei]\b|\baadh[aei]\b/i],
];

function tokensOf(text: string): string[] {
  return (
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/per cent/g, 'percent')
      .replace(/(\d),(?=\d)/g, '$1')
      .match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+|%|-/gu) ?? []
  );
}

/** Every number in a text, once as a plain value; a share is kept apart: "20%" is not 20. */
export function numbersIn(text: string): Set<string> {
  const tokens = tokensOf(text);
  const found = new Set<string>();
  /** The numbers before a "to" share what comes after the last: "10 to 14 lakh". */
  let waiting: number[] = [];
  let at = 0;
  const isCounted = (token: string | undefined) =>
    token !== undefined && (token in SCALE || PERCENT.has(token) || COUNTED_IN_HINDI.has(token));
  while (at < tokens.length) {
    const token = tokens[at] as string;
    let value: number | null = null;
    if (/^\d/.test(token)) value = Number(token);
    else if (token in TENS) {
      value = TENS[token] as number;
      const unit = UNITS[tokens[at + 1] === '-' ? (tokens[at + 2] ?? '') : (tokens[at + 1] ?? '')];
      if (unit !== undefined && unit > 0 && unit < 10) {
        value += unit;
        at += tokens[at + 1] === '-' ? 2 : 1;
      }
    } else if (token in UNITS) value = UNITS[token] as number;
    else if (token in HINDI) value = HINDI[token] as number;
    else if (token in HINDI_AMBIGUOUS && isCounted(tokens[at + 1])) {
      value = HINDI_AMBIGUOUS[token] as number;
    }
    if (value === null) {
      if (!TO.has(token)) waiting = [];
      at += 1;
      continue;
    }
    let scale = 1;
    while ((tokens[at + 1] ?? '') in SCALE) {
      scale *= SCALE[tokens[at + 1] as string] as number;
      at += 1;
    }
    const isShare = PERCENT.has(tokens[at + 1] ?? '');
    const add = (number: number) => found.add(`${Number(number.toFixed(4))}${isShare ? '%' : ''}`);
    add(value * scale);
    if (isShare || scale > 1) for (const earlier of waiting) add(earlier * scale);
    waiting = scale === 1 && !isShare ? [...waiting, value] : [];
    at += 1;
  }
  return found;
}

/** Common words that are numbers by spelling only: "one of the", "no one". */
const IDLE = new Set(['1', '0']);

/** The numbers and "doubled"s of `line` that are nowhere in `answer`. */
export function hasUnsaidNumber(line: string, answer: string): boolean {
  const said = numbersIn(answer);
  for (const number of numbersIn(line)) {
    if (!said.has(number) && !(IDLE.has(number) && !/\d/.test(line))) return true;
  }
  return FOLD.some(([written, spoken]) => written.test(line) && !spoken.test(answer));
}
