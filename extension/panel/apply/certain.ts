/**
 * What Rolish puts into a form it does not know. A field counts only when its own words and its
 * kind leave no doubt, and a number only when the form says what it counts in. All others are the
 * person's to fill in.
 */
import {
  fieldOf,
  fieldValue,
  isSensitive,
  normal,
  pick,
  savedFor,
  type Answer,
  type Asked,
  type FieldKey,
} from './match';

export interface Seen extends Pick<Asked, 'label' | 'kind' | 'options'> {
  /** The type of the input, or 'textarea' or 'select'. */
  type: string;
  /** The words in the empty field and beside it: often the only place that names the unit. */
  hint: string;
}

const TYPES: Partial<Record<FieldKey, readonly string[]>> = {
  full: ['text'],
  first: ['text'],
  last: ['text'],
  email: ['email', 'text'],
  phone: ['tel', 'text', 'number'],
  city: ['text', 'select'],
  cover: ['textarea'],
};

const LAKH = 100_000;
const NOTICE = /^(current |official )?notice period( in)?( days)?$/;
const PAY =
  /^(current|present|expected) (annual |yearly )?(ctc|salary|compensation|pay)(( in)?( inr| rs| rupees| lakhs?| lacs?| lpa| per annum| per year| a year| yearly| annually| pa)*)$/;
const YEARS =
  /^(total )?((years of )?(work |professional )?experience|work experience)( in)?( years)?$/;

/** Days, when an option says a number of days or months and nothing else. */
function daysIn(option: string): number | null {
  const words = normal(option);
  if (/^(immediate(ly)?( joiner| available)?|0 days?)$/.test(words)) return 0;
  const [, count, unit] = /^(\d+) (day|month)s?$/.exec(words) ?? [];
  return count ? Number(count) * (unit === 'month' ? 30 : 1) : null;
}
const only = <T>(found: T[]): T[] | null => (found.length === 1 ? found : null);
const numberOf = (text: string | undefined): number | null =>
  text !== undefined && /^\d+(\.\d+)?$/.test(text) ? Number(text) : null;

function notice(seen: Seen, fields: Record<string, string>): string[] | null {
  const days = numberOf(fields.noticePeriodDays);
  if (days === null) return null;
  if (seen.kind === 'one') return only(seen.options.filter((it) => daysIn(it) === days));
  if (seen.kind !== 'text') return null;
  if (/\bdays\b/.test(normal(`${seen.label} ${seen.hint}`))) return [String(days)];
  return seen.type === 'text' ? [`${days} days`] : null;
}

function pay(seen: Seen, fields: Record<string, string>): string[] | null {
  const label = normal(seen.label);
  const yearly = numberOf(/^expected/.test(label) ? fields.expectedPayInr : fields.currentPayInr);
  if (yearly === null || seen.kind !== 'text') return null;
  const words = normal(`${seen.label} ${seen.hint}`);
  if (/\b(month|monthly|thousands?|usd|dollars?)\b/.test(words)) return null;
  if (/\b(lakhs?|lacs?|lpa)\b/.test(words)) {
    const lakhs = yearly / LAKH;
    // A rounded number is not what they said.
    return Number(lakhs.toFixed(2)) === lakhs ? [String(lakhs)] : null;
  }
  const isInRupees = /₹/.test(`${seen.label} ${seen.hint}`) || /\b(inr|rs|rupees)\b/.test(words);
  // CTC is always for a year. Salary may be for a month.
  const isYearly = /\b(ctc|annual|annually|yearly|annum|year|pa)\b/.test(words);
  return isInRupees && isYearly ? [String(yearly)] : null;
}

function years(seen: Seen, fields: Record<string, string>): string[] | null {
  const count = /^(\d+) years?$/.exec(fields.totalExperience ?? '')?.[1];
  if (!count) return null;
  if (seen.kind === 'one') {
    return only(
      seen.options.filter((it) => [count, `${count} years`, `${count} year`].includes(normal(it))),
    );
  }
  if (seen.kind !== 'text') return null;
  // A number of years, and nothing that could be months.
  const words = normal(`${seen.label} ${seen.hint}`);
  return /\byears\b/.test(words) && !/\bmonths?\b/.test(words) ? [count] : null;
}

/** What goes in, best first. Null: it is not certain, and stays as it is. */
export function certain(
  seen: Seen,
  fields: Record<string, string>,
  answers: readonly Answer[],
): string[] | null {
  const saved = savedFor(seen.label, answers);
  if (saved !== null) return seen.kind === 'text' ? [saved] : pick(saved, seen);

  const label = normal(seen.label).replace(/^(what is|whats|(please )?enter) (your|the) /, '');
  if (NOTICE.test(label)) return notice(seen, fields);
  if (PAY.test(label)) return pay(seen, fields);
  if (YEARS.test(label)) return years(seen, fields);
  if (isSensitive(seen.label)) return null;

  const key = fieldOf(seen.label);
  const value = key && TYPES[key]?.includes(seen.type) ? fieldValue(key, fields) : null;
  if (!key || value === null) return null;
  if (key === 'phone') {
    // Beside a dialling code of its own the field takes only what comes after it.
    const [, national] = /^\+91\s?(\d{10})$/.exec(value) ?? [];
    return [national && /\+91|\b10 digits?\b/.test(seen.hint) ? national : value];
  }
  return seen.kind === 'text' ? [value] : pick(value, seen);
}
