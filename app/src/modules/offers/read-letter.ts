/**
 * What can be read, for certain, out of an offer somebody pastes. A figure counts only when its
 * own word stands before it ("Fixed pay: ₹42 lakh"); a total or a "CTC" is left alone, because
 * it does not say what is fixed. Runs in the browser and guesses nothing.
 */
export interface LetterFacts {
  fixedYearly?: number;
  variableYearly?: number;
  joiningBonus?: number;
}

const AMOUNT =
  '(?:₹|rs\\.?|inr)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(crores?|cr|lakhs?|lacs?|lpa|l)?\\b(?!\\s*%)';
const LABELS: Record<keyof LetterFacts, string> = {
  fixedYearly: 'fixed(?:\\s+(?:pay|salary|component|compensation|ctc))?|base(?:\\s+(?:pay|salary))',
  variableYearly: 'variable(?:\\s+(?:pay|component))?|performance\\s+bonus|annual\\s+bonus',
  joiningBonus: '(?:joining|sign(?:ing)?[\\s-]?on|signing)\\s+bonus',
};
/** Under this, a bare figure is a clause number or a percentage, not a year's pay. */
const LEAST = 10_000;

function rupees(figure: string, unit: string | undefined): number | undefined {
  const value = Number(figure.replace(/,/g, ''));
  const times = !unit ? 1 : /^cr/i.test(unit) ? 10_000_000 : 100_000;
  const amount = Math.round(value * times);
  return Number.isFinite(amount) && amount >= LEAST && amount <= 1_000_000_000 ? amount : undefined;
}

export function readLetter(text: string): LetterFacts {
  const facts: LetterFacts = {};
  for (const key of Object.keys(LABELS) as (keyof LetterFacts)[]) {
    // Only a few plain words between the name and the figure, and never another line.
    const match = new RegExp(`\\b(?:${LABELS[key]})\\b[^\\d\\n₹]{0,40}${AMOUNT}`, 'i').exec(text);
    if (!match || /\bmonth/i.test(text.slice(match.index, match.index + match[0].length + 14))) {
      continue;
    }
    const amount = rupees(match[1] as string, match[2]);
    if (amount) facts[key] = amount;
  }
  return facts;
}
