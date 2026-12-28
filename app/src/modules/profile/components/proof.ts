import { figureOf } from '@/modules/resumes/figures';

/** The numbers in a person's own lines: what makes a profile believed. Nothing is worked out. */

export interface Proof {
  figure: string;
  /** The line it stands in, whole. */
  line: string;
  /** Where that was. */
  company: string;
}

const AMOUNT = String.raw`(?:₹|Rs\.? ?|\$|€|£)?\d[\d,]*(?:\.\d+)?(?: ?(?:%|percent|crore|lakh|million|billion|cr|bn|mn|k|m|x)(?![a-z]))?\+?`;
const FIGURE = new RegExp(`${AMOUNT}(?: to ${AMOUNT})?`, 'gi');
const HAS_UNIT = /[₹$€£%+]|percent|crore|lakh|million|billion|\d ?(?:cr|bn|mn|k|m|x)$/i;
const isYear = (text: string) => /^(?:19|20)\d\d(?: to (?:19|20)\d\d)?$/.test(text);

/** The strongest figure of a line: one with a unit, else one that is not a year. */
export function figureIn(line: string): string | null {
  const found = (line.match(FIGURE) ?? []).map((text) => text.trim()).filter((it) => !isYear(it));
  return found.find((text) => HAS_UNIT.test(text)) ?? found[0] ?? null;
}

/** Up to three, those with a unit first, in the order of the profile. */
export function findProof(
  jobs: { company: string; highlights: { text: string }[] }[],
  most = 3,
): Proof[] {
  const all = jobs.flatMap((job) =>
    job.highlights.flatMap((line) => {
      // Whole if it can be: "12 to 5 minutes", not a bare "12".
      const figure = figureOf(line.text) ?? figureIn(line.text);
      return figure && figure.length <= 18
        ? [{ figure, line: line.text, company: job.company }]
        : [];
    }),
  );
  const strong = all.filter((it) => HAS_UNIT.test(it.figure));
  return [...strong, ...all.filter((it) => !strong.includes(it))].slice(0, most);
}
