/**
 * What goes into which field. Plain rules on words, no guessing: a field either is one of the few
 * everybody asks for, or its question is, word for word, one the person has answered before.
 */

/** Longer questions are cut in the contract, so they are compared cut. */
export const QUESTION_MAX = 500;
export const OPTION_MAX = 200;
export const OPTIONS_MAX = 60;
export const QUESTIONS_MAX = 30;

export const plain = (text: string): string => text.replace(/\s+/g, ' ').trim();
/** A question as it is shown and sent: without the star that marks it as required. */
export const asWritten = (text: string): string =>
  plain(text.replace(/[*✱＊]/g, ' ').replace(/\((optional|required)\)/gi, ' ')).slice(
    0,
    QUESTION_MAX,
  );

/** Small letters, without accents and signs. "C++" and "C#" stay apart from "C". */
export const normal = (text: string): string =>
  asWritten(text)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^\p{L}\p{N}+#%]+/gu, ' ')
    .trim();

export type FieldKey =
  | 'full'
  | 'first'
  | 'last'
  | 'email'
  | 'phone'
  | 'country'
  | 'city'
  | 'company'
  | 'title'
  | 'linkedin'
  | 'github'
  | 'portfolio'
  | 'website'
  /** Written for this one job, and approved with it. */
  | 'why'
  | 'cover';

const NAMES: Record<FieldKey, readonly string[]> = {
  full: ['fullname', 'name'],
  first: ['firstname', 'givenname'],
  last: ['lastname', 'surname', 'familyname'],
  email: ['email', 'emailaddress'],
  phone: ['phone', 'phonenumber', 'mobile'],
  country: ['country'],
  city: ['city', 'location', 'currentcity', 'currentlocation'],
  company: ['currentcompany', 'company', 'currentemployer'],
  title: ['currenttitle', 'title', 'currentrole'],
  linkedin: ['linkedin', 'linkedinurl', 'linkedinprofile'],
  github: ['github', 'githuburl'],
  portfolio: ['portfolio', 'portfoliourl'],
  website: ['website', 'websiteurl'],
  why: ['why'],
  cover: ['covernote', 'coverletter'],
};

/** The value of a field, whatever way its name is written: "Full name", "full_name", "fullName". */
export function fieldValue(key: FieldKey, fields: Record<string, string>): string | null {
  const find = (wanted: FieldKey) => {
    for (const name of NAMES[wanted]) {
      const at = Object.keys(fields).find((it) => it.toLowerCase().replace(/[^a-z]/g, '') === name);
      const value = at ? plain(fields[at] ?? '') : '';
      if (value) return value;
    }
    return null;
  };
  const own = find(key);
  if (own || !['first', 'last', 'full'].includes(key)) return own;
  if (key === 'full') {
    const [first, last] = [find('first'), find('last')];
    return first && last ? `${first} ${last}` : null;
  }
  // Two words are a first and a last name. With one, or three, only the person knows.
  const words = (find('full') ?? '').split(' ');
  return words.length === 2 ? (words[key === 'first' ? 0 : 1] ?? null) : null;
}

const LABELS: readonly (readonly [FieldKey, RegExp])[] = [
  ['full', /^(your )?(full |legal )?name$/],
  ['first', /^(legal )?(first|given) name$/],
  ['last', /^(legal )?((last|family) name|surname)$/],
  ['email', /^(your )?e ?mail( address| id)?$/],
  ['phone', /^(your )?(phone|mobile|contact)( phone)?( number| no)?$/],
  ['city', /^(current )?(city|location)( city)?$/],
  ['company', /^(current|present) (company|employer|organi[sz]ation)( name)?$/],
  ['title', /^(current|present) (title|job title|designation)$/],
  ['linkedin', /^linked ?in( profile)?( url| link)?$/],
  ['github', /^git ?hub( profile)?( url| link)?$/],
  ['portfolio', /^portfolio( url| link| website)?$/],
  ['website', /^(personal )?website( url| link)?$/],
  ['cover', /^cover (letter|note)$/],
  ['why', /^why (do|would) you (want|like) to (work|join)( \S+){0,8}$/],
  [
    'why',
    /^why are you interested in (joining|working|this (job|role|position|company))( \S+){0,6}$/,
  ],
];

/**
 * Pay, notice, the right to work, health, gender, caste and the like. Only a saved answer to
 * that very question may fill these, however plain the field looks.
 */
const SENSITIVE =
  /\b(pay|salary|ctc|compensation|remuneration|package|notice|join(ing)?|visa|sponsor\w*|work (permit|permission|authori[sz]ation)|authori[sz]ed|right to work|citizen\w*|nationality|disab\w*|gender|sex|pronouns?|caste|category|religion|race|ethnic\w*|veteran|marital|pregnan\w*|age|date of birth|dob|aadhaar|pan)\b/;
export const isSensitive = (label: string): boolean => SENSITIVE.test(normal(label));

export function fieldOf(label: string): FieldKey | null {
  if (isSensitive(label)) return null;
  const words = normal(label).replace(/^(what is|whats|(please )?enter) (your|the) /, '');
  return LABELS.find(([, pattern]) => pattern.test(words))?.[0] ?? null;
}

export interface Answer {
  question: string;
  answer: string;
}
export interface Asked {
  label: string;
  isRequired: boolean;
  /** 'text' is written, the others are chosen from the options. */
  kind: 'text' | 'one' | 'many';
  options: readonly string[];
  /** The site's own name for the field says which it is. */
  field?: FieldKey | null;
}
export type Plan = { do: 'fill'; values: string[] } | { do: 'ask' } | { do: 'skip' };

/** The options an answer names. Null: it does not name one, and nearly is not enough. */
export function pick(answer: string, asked: Pick<Asked, 'kind' | 'options'>): string[] | null {
  const find = (words: string) => {
    const wanted = normal(words);
    const found = asked.options.filter((option) => wanted !== '' && normal(option) === wanted);
    return found.length === 1 ? (found[0] as string) : null;
  };
  const whole = find(answer);
  if (whole !== null) return [whole];
  if (asked.kind !== 'many') return null;
  const parts = answer.split(/[\n;,]/).filter((part) => part.trim());
  const found = parts.map(find);
  return parts.length > 1 && found.every((it) => it !== null) ? [...new Set(found)] : null;
}

/** An answer the person gave to this very question, newest first. */
export const savedFor = (label: string, answers: readonly Answer[]): string | null => {
  const wanted = normal(label);
  const found = wanted ? answers.find(({ question }) => normal(question) === wanted) : undefined;
  return found && found.answer.trim() ? found.answer.trim() : null;
};

export function planFor(
  asked: Asked,
  fields: Record<string, string>,
  answers: readonly Answer[],
): Plan {
  const saved = savedFor(asked.label, answers);
  const key = isSensitive(asked.label) ? null : (asked.field ?? fieldOf(asked.label));
  const known = key ? fieldValue(key, fields) : null;
  for (const value of [saved, known]) {
    if (value === null) continue;
    if (asked.kind === 'text') return { do: 'fill', values: [value] };
    const values = pick(value, asked);
    if (values) return { do: 'fill', values };
  }
  return asked.isRequired ? { do: 'ask' } : { do: 'skip' };
}

export interface Question {
  question: string;
  options?: string[];
}
/** A question for the person, within what the contract takes. */
export function toAsk({ label, options }: Pick<Asked, 'label' | 'options'>): Question {
  const listed = [...new Set(options.map(plain).filter(Boolean))];
  // Half a list would hide the right answer. Without one, they write it.
  const fits = listed.length > 0 && listed.length <= OPTIONS_MAX;
  return {
    question: asWritten(label) || 'A question without words on the page',
    ...(fits ? { options: listed.map((option) => option.slice(0, OPTION_MAX)) } : {}),
  };
}

const first = (place: string) => normal(place.split(',')[0] ?? '');
/** The one place in a list that is meant. "Bengaluru" is "Bengaluru, Karnataka, India". */
export function pickPlace(value: string, options: readonly string[]): string | null {
  const exact = pick(value, { kind: 'one', options });
  if (exact) return exact[0] ?? null;
  const more = value.split(',').slice(1).map(normal).filter(Boolean);
  const found = options.filter(
    (option) =>
      first(option) === first(value) &&
      more.every((part) => option.split(',').map(normal).includes(part)),
  );
  return found.length === 1 ? (found[0] as string) : null;
}

/** A number without the code that stands beside it: "India (+91)" and "+91 98765 43210". */
export function nationalNumber(phone: string, country: string): string {
  const code = /\+\s?(\d{1,4})\D*$/.exec(country)?.[1];
  const digits = phone.replace(/\D/g, '');
  return code && phone.trim().startsWith('+') && digits.startsWith(code)
    ? digits.slice(code.length)
    : phone;
}

/** The country in a list with dialling codes, from the number itself. "+1" is many countries. */
export function pickDialCode(phone: string, options: readonly string[]): string | null {
  const digits = phone.trim().startsWith('+') ? phone.replace(/\D/g, '') : '';
  const codes = options.map((option) => /\+\s?(\d{1,4})\D*$/.exec(option)?.[1] ?? '');
  const best = codes
    .filter((code) => code && digits.startsWith(code))
    .sort((a, b) => b.length - a.length)[0];
  const found = options.filter((_, index) => best !== undefined && codes[index] === best);
  return found.length === 1 ? (found[0] as string) : null;
}
