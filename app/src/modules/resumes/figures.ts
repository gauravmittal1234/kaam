/**
 * Finding the lines that carry a result with a figure. A rule, not a judgement: the same line
 * always gets the same answer. Safe to import from client components.
 */

const MONEY_OR_SHARE =
  /(?:₹|\$|€|£|\brs\.?|\binr|\busd)\s?\d|\d\s?%|\bper ?cent\b|\d(?:[.,]\d+)*\s?(?:x\b|lakhs?\b|crores?\b|cr\b|lpa\b|k\b|mn?\b|million\b|billion\b|bn\b)/i;
const CHANGE_WORD =
  /\b(?:doubled|tripled|trebled|quadrupled|halved|two-?fold|three-?fold|ten-?fold)\b/i;
const COUNT_WORD =
  /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundreds?|thousands?|dozens?|lakhs?|crores?)\b/i;
/** A number standing on its own: not part of a name such as B2B, Java 8 or a year. */
const NUMBER = /(?<![\p{L}\d.,-])\d+(?:[.,]\d+)*(?![\p{L}\d])/gu;
const isYear = (text: string) => /^(?:19|20)\d\d$/.test(text);
const NAMED =
  /\b(?:java|python|php|angular|vue|web|html|css|ios|android|iso|sap|phase|level|tier|version|v|q)\s?$/i;

/** 0: no figure. 1: a count. 2: money, a share, a multiple or a "from X to Y". */
export function figureStrength(text: string): 0 | 1 | 2 {
  if (MONEY_OR_SHARE.test(text) || CHANGE_WORD.test(text)) return 2;
  const numbers = [...text.matchAll(NUMBER)].filter(
    (match) => !isYear(match[0]) && !NAMED.test(text.slice(0, match.index)),
  );
  if (numbers.length >= 2 && /\bfrom\b.*\bto\b/i.test(text)) return 2;
  return numbers.length > 0 || COUNT_WORD.test(text) ? 1 : 0;
}

export const hasFigure = (text: string): boolean => figureStrength(text) > 0;

export const MAX_RESULTS = 4;
const MAX_PER_JOB = 2;

/**
 * The strongest lines of all jobs, best first: money and shares before counts, then the newer
 * job. At most two from one job, so one good year does not fill the page.
 */
export function strongestLines(jobs: { points: string[] }[]): { job: number; point: number }[] {
  const lines = jobs.flatMap((job, jobIndex) =>
    job.points.map((text, point) => ({ job: jobIndex, point, strength: figureStrength(text) })),
  );
  const perJob = new Map<number, number>();
  return lines
    .filter((line) => line.strength > 0)
    .sort((a, b) => b.strength - a.strength || a.job - b.job || a.point - b.point)
    .filter((line) => {
      const taken = perJob.get(line.job) ?? 0;
      perJob.set(line.job, taken + 1);
      return taken < MAX_PER_JOB;
    })
    .slice(0, MAX_RESULTS)
    .map(({ job, point }) => ({ job, point }));
}

const AMOUNT = String.raw`(?:(?:₹|\$|€|£|\brs\.?|\binr)\s?)?\d+(?:[.,]\d+)*(?:\s?(?:%|\+|x\b|per ?cent\b|lakhs?\b|crores?\b|cr\b|lpa\b|k\b|mn?\b|million\b|billion\b|bn\b))?`;
const UNIT = String.raw`(?:\s(minutes?|mins?|hours?|days?|weeks?|months?|years?|people|stores?|cities)\b)?`;
const FROM_TO = new RegExp(String.raw`\bfrom\s+(${AMOUNT})${UNIT}\s+to\s+(${AMOUNT})${UNIT}`, 'iu');
const STRONG = new RegExp(
  String.raw`(?:₹|\$|€|£|\brs\.?|\binr)\s?\d+(?:[.,]\d+)*(?:\s?(?:lakhs?|crores?|cr|k|mn?|million|billion|bn)\b)?\+?|(?<![\p{L}\d.,-])\d+(?:[.,]\d+)*\s?(?:%|x\b|per ?cent\b|(?:lakhs?|crores?|cr|lpa|k|mn?|million|billion|bn)\b)\+?`,
  'iu',
);
/** A number and what it counts, in one word or two ("40 account managers"). */
const COUNTED =
  /(?<![\p{L}\d.,-])(\d+(?:[.,]\d+)*\+?)\s+((?:\p{L}[\p{L}-]+\s)?(?:\p{L}[\p{L}-]+s|people|staff))(?![\p{L}-])/giu;

/**
 * The part of a line that can stand alone in large type: "31% to 22%", "₹4.2 crore", "14,000
 * merchants". Copied from the line, never worked out. Null when nothing in it can stand alone.
 */
export function figureOf(text: string): string | null {
  const move = FROM_TO.exec(text);
  if (move) {
    const [, before, unitBefore, after, unitAfter] = move;
    // "12 to 5 minutes": the unit once, unless the line changes it ("3 days to 4 hours").
    const isSameUnit = !unitBefore || unitBefore.replace(/s$/, '') === unitAfter?.replace(/s$/, '');
    const parts = [before, isSameUnit ? null : unitBefore, 'to', after, unitAfter];
    return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ');
  }
  const strong = STRONG.exec(text);
  if (strong) return strong[0].replace(/\s+/g, ' ').trim();
  const team = /\bteam of (\d+)\b/i.exec(text);
  if (team) return `Team of ${team[1]}`;
  for (const [, amount = '', noun = ''] of text.matchAll(COUNTED)) {
    const before = text.slice(0, text.indexOf(amount));
    if (isYear(amount) || NAMED.test(before)) continue;
    if (amount.length + noun.length <= 20) return `${amount} ${noun}`;
  }
  return null;
}
