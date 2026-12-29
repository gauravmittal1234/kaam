/**
 * Questions a team may ask with a role, and the ones it may not. Safe in client components: the
 * form says what is wrong while it is typed, and the server asks the same again.
 */

export const QUESTION_KINDS = ['yes_no', 'choice', 'number', 'text'] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];
export const KIND_LABEL: Record<QuestionKind, string> = {
  yes_no: 'Yes or no',
  choice: 'Pick one',
  number: 'A number',
  text: 'A short answer',
};
export const MAX_QUESTIONS = 5;
export const PROMPT_LIMIT = 200;
export const PROMPT_SHORTEST = 8;
export const OPTION_LIMIT = 80;
export const MAX_OPTIONS = 6;
export const ANSWER_LIMIT = 600;
export const LARGEST_NUMBER = 1_000_000;

export interface QuestionInput {
  kind: QuestionKind;
  prompt: string;
  options: string[];
  isRequired: boolean;
}

/** What each refused question is about, and why it is refused, in plain words. */
const REFUSED: { why: string; words: RegExp }[] = [
  {
    why: 'their age',
    words:
      /\b(your|candidate'?s?|applicant'?s?|current|what|exact) age\b|^\W*age\b|\bage (group|limit|range|bracket) (are|do) you\b|\bhow old\b|\bdate of birth\b|\bbirth ?(day|date|year)\b|\bd\.?o\.?b\b|\bborn\b|\b(under|over|below|above) \d{2} years (old|of age)\b|\byears old\b|\bumar\b|\b(year|when) (of|did you) (graduat|pass(ing|ed)? (out|school|10th|12th))/i,
  },
  {
    why: 'caste or community',
    words:
      /\bcastes?\b|\bsub-?caste\b|\bgotra\b|\bjaa?ti\b|\bsurname\b|\b(sc\/st|scheduled (caste|tribe)|obc|savarna|dalit|brahmin)\b|\b(your|which) community\b|\breserved category\b/i,
  },
  {
    why: 'religion',
    words:
      /\breligio(n|us)\b|\byour faith\b|\bdhar(a)?m\b|\b(are you|you are) (a |an )?(hindu|muslim|christian|sikh|jain|buddhist|parsi)\b|\b(temple|mosque|church|gurdwara)\b|\b(do you|you) (pray|fast)\b|\b(vegetarian|non-?veg)\b/i,
  },
  {
    why: 'marriage or family',
    words:
      /\bmarital\b|\b(married|unmarried|divorced|widow(ed|er)?|engaged to)\b|\b(husband|wife|spouse|fianc[eé]e?|boyfriend|girlfriend)\b|\b(get|getting) married\b|\bmarriage\b|\bshaa?di\b|\b(your|any|have|many) (children|kids|dependents|dependants)\b|\bplan(ning)? (a|to start a|on a) family\b|\b(father|mother|parents)('?s)?\b.*\b(do|does|name|job|occupation|work)\b|\bfamily (background|status|plans?|members)\b/i,
  },
  {
    why: 'pregnancy',
    words:
      /\bpregnan(t|cy)\b|\bmaternity\b|\bpaternity\b|\bexpecting a (baby|child)\b|\bplan(ning)? (to have )?(a )?(baby|babies|children|kids)\b/i,
  },
  {
    why: 'health or disability',
    words:
      /\byour (physical |mental )?health\b|\b(medical|health) (condition|history|issue|problem|record|status|test)s?\b|\bdisab(led|ility|ilities)\b|\bdivyang\b|\b(illness|disease|disorder|hiv|depression|anxiety)\b|\b(blood group|vaccinat\w*|covid)\b|\b(your|what) (weight|height)\b|\b(smoke|drink alcohol)\b/i,
  },
  {
    why: 'gender or who they love',
    words:
      /\b(your|what) (gender|sex)\b|^\W*(gender|sex)\b|\b(are you|only) (a )?(male|female|man|woman|men|women|girls?|boys?)\b|\b(male|female) candidates?\b|\bsexual\b|\b(gay|lesbian|transgender|lgbt\w*)\b/i,
  },
  {
    why: 'where they come from',
    words:
      /\b(native (place|town|village|state)|hometown|home town|mother ?tongue|nationality|ethnic\w*|race|skin colou?r|complexion)\b|\bwhich state are you from\b/i,
  },
  {
    why: 'politics or unions',
    words:
      /\b(political (party|views?|opinion|leaning)|who (do|did) you vote|vote for|trade union|union member)\b/i,
  },
  {
    why: 'what they earn now',
    words:
      /\b(current|present|last|previous|existing|drawn) (ctc|salary|pay|package|compensation|earnings?)\b|\b(salary|pay) ?slips?\b|\bhow much (do|did) you (earn|make)\b/i,
  },
  {
    why: 'private papers or money',
    words:
      /\b(aadha+r|pan (card|number)|passport number|voter id|bank (account|details)|upi|otp|password|(security |refundable )?deposit|registration fee)\b|\bpay (a |any |the )?(fee|deposit)\b/i,
  },
  {
    why: 'a photo of them',
    words: /\b(photo(graph)?|picture|selfie) of (you|yourself)\b|\byour (photo|picture|selfie)\b/i,
  },
];

const plain = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[_*~|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Why this cannot be asked, or null. The choices of a question are part of it. */
export function refusedBecause(prompt: string, options: string[] = []): string | null {
  const text = plain(prompt);
  for (const { why, words } of REFUSED) {
    if (words.test(text) || options.some((option) => words.test(plain(option)))) {
      return `You cannot ask about ${why}. It says nothing about how they would do the work, and it can be unfair or against the law.`;
    }
  }
  return null;
}

/** What is wrong with one question, in words for the person writing it. Null: nothing. */
export function questionProblem(question: QuestionInput): string | null {
  const prompt = plain(question.prompt);
  if (prompt.length < PROMPT_SHORTEST) return 'Write the question in full.';
  if (prompt.length > PROMPT_LIMIT) return `Keep the question under ${PROMPT_LIMIT} characters.`;
  const options = question.kind === 'choice' ? question.options.map(plain).filter(Boolean) : [];
  if (question.kind === 'choice') {
    if (options.length < 2) return 'Give at least two choices.';
    if (options.length > MAX_OPTIONS) return `Give at most ${MAX_OPTIONS} choices.`;
    if (options.some((option) => option.length > OPTION_LIMIT)) {
      return `Keep each choice under ${OPTION_LIMIT} characters.`;
    }
    if (new Set(options.map((option) => option.toLowerCase())).size < options.length) {
      return 'Two of the choices are the same.';
    }
  }
  return refusedBecause(prompt, options);
}

/** The question as it is stored: one line, its choices only where it has any. */
export const tidyQuestion = (question: QuestionInput): QuestionInput => ({
  kind: question.kind,
  prompt: plain(question.prompt),
  options: question.kind === 'choice' ? question.options.map(plain).filter(Boolean) : [],
  isRequired: question.isRequired,
});

export interface LibraryQuestion extends QuestionInput {
  /** What a team learns from it. */
  why: string;
}
/** Questions worth asking: each is about the work, and quick to answer honestly. */
export const QUESTION_LIBRARY: LibraryQuestion[] = [
  {
    kind: 'number',
    prompt: 'How many years have you done this kind of work?',
    options: [],
    isRequired: true,
    why: 'Taken from their own profile, so it costs them a second.',
  },
  {
    kind: 'number',
    prompt: 'In how many days could you start?',
    options: [],
    isRequired: true,
    why: 'So nobody finds out about a long notice at the offer.',
  },
  {
    kind: 'yes_no',
    prompt: 'Can you work from our office on the days this role asks for?',
    options: [],
    isRequired: true,
    why: 'Say the days in the role, and settle it here.',
  },
  {
    kind: 'text',
    prompt: 'What is the closest thing to this work you have done, and what came of it?',
    options: [],
    isRequired: true,
    why: 'The best single question there is: one real example.',
  },
  {
    kind: 'text',
    prompt: 'What would you want to know about this team before you join?',
    options: [],
    isRequired: false,
    why: 'Shows what matters to them, and gives you the first talk.',
  },
  {
    kind: 'choice',
    prompt: 'How do you like to work?',
    options: ['Mostly on my own', 'Mostly with others', 'A mix of both'],
    isRequired: false,
    why: 'No answer is wrong. It helps you say how the team works.',
  },
];
