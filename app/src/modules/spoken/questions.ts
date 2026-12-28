/** The five questions and their limits. Plain values: safe to import from client components. */

export const QUESTION_IDS = ['now', 'better', 'before', 'tools', 'next'] as const;
export type QuestionId = (typeof QUESTION_IDS)[number];

export interface Question {
  id: QuestionId;
  ask: string;
  /** What helps to say. Never an example with a figure or a name in it. */
  hint: string;
  /** Two or three words, for the list of answers. */
  short: string;
}

export const QUESTIONS: readonly Question[] = [
  {
    id: 'now',
    ask: 'What do you do now, and where?',
    hint: 'Your job, the company, the city, and when you started. If you are studying or between jobs, say that.',
    short: 'What you do now',
  },
  {
    id: 'better',
    ask: 'What did you make better, and by how much?',
    hint: 'Something that went faster, cost less, sold more or broke less because of you. Say the number if you know it.',
    short: 'What you made better',
  },
  {
    id: 'before',
    ask: 'What did you do before that?',
    hint: 'Earlier jobs, with the company and the years. Then what you studied, and where.',
    short: 'What came before',
  },
  {
    id: 'tools',
    ask: 'What tools and skills do you use every week?',
    hint: 'Software, machines, languages, or things people come to you for.',
    short: 'Tools and skills',
  },
  {
    id: 'next',
    ask: 'What do you want next?',
    hint: 'The kind of work, the kind of company, and the place.',
    short: 'What you want next',
  },
];

export const questionOf = (id: QuestionId): Question =>
  QUESTIONS.find((question) => question.id === id) as Question;
export const numberOf = (id: QuestionId): number => QUESTION_IDS.indexOf(id) + 1;

const MINUTE_MS = 60 * 1000;
export const MAX_SECONDS = 90;
/** A browser stops a moment after it is told to. */
export const SECONDS_SLACK = 3;
export const TYPED_MAX_CHARS = 1500;
/** 90 seconds at the highest rate a browser records speech at. */
export const ANSWER_BYTES = 2 * 1024 * 1024;
/** All five in one request. Next.js reads at most 10 MB of one. */
export const SET_BYTES = 8 * 1024 * 1024;
export const SETS_PER_DAY = 5;
/** Tries at one set, the first included. */
export const TRIES = 3;

/** Sound goes within an hour of arriving, whatever happened. The upkeep run needs its share of it. */
export const SOUND_LIMIT_MS = 45 * MINUTE_MS;
export const UPKEEP_EVERY_MS = 5 * MINUTE_MS;
/** What was said goes within a day. */
export const WORDS_LIMIT_MS = (24 * 60 - 30) * MINUTE_MS;
/** Kept without any content, to count the day's sets. */
export const ROW_LIMIT_MS = 48 * 60 * MINUTE_MS;
