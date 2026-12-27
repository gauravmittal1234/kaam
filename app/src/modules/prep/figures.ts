/**
 * Figures as claims: an amount with its size, a percentage, or a plain number. Comparing the
 * digits alone would let "₹1,383.37 million" back up "₹1,383.37 crore", ten times as much.
 */

const SIZES: Record<string, number> = {
  thousand: 1e3,
  k: 1e3,
  lakh: 1e5,
  lakhs: 1e5,
  lac: 1e5,
  million: 1e6,
  mn: 1e6,
  crore: 1e7,
  crores: 1e7,
  cr: 1e7,
  billion: 1e9,
  bn: 1e9,
  trillion: 1e12,
};
const SIZE = '(thousand|lakhs?|lac|million|mn|crores?|cr|billion|bn|trillion)\\b';
const FIGURE = new RegExp(
  `(\\d[\\d,]*(?:\\.\\d+)?)(?:\\s*(%|percent\\b|per cent\\b)|\\s*-?${SIZE}(?:\\s+(crores?|cr)\\b)?|(k)\\b|\\s?(x)\\b)?`,
  'gi',
);
/** Sizes written in words cannot be compared, so they are not accepted. */
const IN_WORDS =
  /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|half a)\s+(?:thousand|lakh|million|crore|billion|trillion|percent|per cent)/i;

/** Figures that only count or order things, as in "3 things" or "the first 2 minutes". */
const SMALL = /^(?:\d|1[0-2]|15|20|30|60|90)$/;

/** How much one of a unit is: "₹ crore" is ten million. */
export function sizeOf(unit: string): number {
  const match = new RegExp(`\\b${SIZE}`, 'i').exec(unit);
  return match ? (SIZES[(match[1] as string).toLowerCase()] as number) : 1;
}

export const isPercent = (unit: string) => /^(?:%|percent|per cent)/i.test(unit.trim());

interface Figure {
  /** The digits as written: "1,383.37" is 1383.37. */
  written: number;
  kind: 'percent' | 'times' | 'amount' | 'plain';
  /** With its size: "₹138.3 crore" is 1383000000. */
  value: number;
  isMoney: boolean;
}

function read(text: string): Figure[] {
  return [...text.matchAll(FIGURE)].map((match) => {
    const written = Number((match[1] as string).replace(/,/g, ''));
    const size = (match[3] ?? match[5])?.toLowerCase();
    // "₹2 lakh crore" is two sizes at once.
    const scale = (size ? (SIZES[size] as number) : 1) * (match[4] ? 1e7 : 1);
    return {
      written,
      value: written * scale,
      kind: match[2] ? 'percent' : match[6] ? 'times' : size ? 'amount' : 'plain',
      isMoney: /(?:[₹$€£]|\b(?:Rs\.?|INR|USD))\s*$/i.test(text.slice(0, match.index)),
    };
  });
}

/** The figures that may be repeated. */
export class KnownFigures {
  private readonly figures: Figure[];

  constructor(...texts: string[]) {
    // [12] is the number of a source, not a figure.
    this.figures = texts.flatMap((text) => read(text.replace(/\[\d+\]/g, ' ')));
  }

  /** A share must match a share, and an amount the same amount in whatever unit. */
  private has(figure: Figure): boolean {
    return this.figures.some((known) => {
      if (figure.kind === 'percent' || figure.kind === 'times') {
        return known.kind === figure.kind && isSame(figure.written, known.written);
      }
      if (figure.kind === 'amount' || figure.isMoney) {
        return known.kind !== 'percent' && known.kind !== 'times'
          ? isSame(figure.value, known.value)
          : false;
      }
      return figure.written === known.written;
    });
  }

  hasAll(...texts: string[]): boolean {
    return texts.every(
      (text) =>
        !IN_WORDS.test(text) &&
        read(text).every(
          (figure) =>
            (figure.kind === 'plain' && !figure.isMoney && SMALL.test(String(figure.written))) ||
            this.has(figure),
        ),
    );
  }

  hasValue(value: number, unit: string): boolean {
    return isPercent(unit)
      ? this.hasAll(`${value}%`)
      : this.figures.some(
          (known) =>
            (known.kind === 'amount' || known.kind === 'plain') &&
            isSame(value * sizeOf(unit), known.value),
        );
  }
}

/** The same but for rounding: 138.3 for 138.337. */
function isSame(a: number, b: number): boolean {
  return a === b || Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 0.006;
}
