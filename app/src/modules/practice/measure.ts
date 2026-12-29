import type { AskedKind, PracticeAnswer } from './types';

/**
 * What can be counted in an answer without asking anybody: how long, how fast, which words
 * fill the gaps. Rules only, so the same answer always measures the same.
 */

/** Words that hold a place while somebody thinks. "Like" counts only when it stands alone. */
const FILLERS: { word: string; pattern: RegExp }[] = [
  { word: 'um', pattern: /\b(?:u+m+|u+h+|e+r+m*|h+m+)\b/gi },
  { word: 'basically', pattern: /\bbasically\b/gi },
  { word: 'actually', pattern: /\bactually\b/gi },
  { word: 'like', pattern: /(?:,\s*like\s*,|\blike,\s)/gi },
  { word: 'you know', pattern: /\byou know\b(?!\s+(?:how|what|why|when|where|who|that|the)\b)/gi },
  { word: 'I mean', pattern: /\bI mean\b/gi },
  { word: 'sort of', pattern: /\b(?:sort|kind) of\b/gi },
  { word: 'matlab', pattern: /\bmatlab\b/gi },
];

export interface Fillers {
  total: number;
  /** The most used first. */
  words: { word: string; count: number }[];
}

export function fillersIn(text: string): Fillers {
  const words = FILLERS.map(({ word, pattern }) => ({
    word,
    count: [...text.matchAll(pattern)].length,
  }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
  return { total: words.reduce((sum, { count }) => sum + count, 0), words };
}

/** Where they stand in the text, for marking them. */
export const fillerSpans = (text: string): [number, number][] =>
  FILLERS.flatMap(({ pattern }) =>
    [...text.matchAll(pattern)].map((match): [number, number] => {
      // The commas around "like" are not part of the word.
      const word = match[0].replace(/^[,\s]+|[,\s]+$/g, '');
      const from = match.index + match[0].indexOf(word);
      return [from, from + word.length];
    }),
  );

export const countWords = (text: string): number => (text.match(/[\p{L}\p{N}₹%']+/gu) ?? []).length;

/** What a listener follows with ease, in words a minute. */
export const EASY_PACE = { from: 110, to: 170 } as const;
/** To say how long typed words would take aloud. */
const USUAL_PACE = 140;

/** A sensible length in seconds. An introduction and a story need more room than a fact. */
export const RANGE: Record<AskedKind, { from: number; to: number }> = {
  intro: { from: 60, to: 120 },
  behaviour: { from: 60, to: 150 },
  cv: { from: 45, to: 120 },
  role: { from: 45, to: 150 },
  company: { from: 30, to: 90 },
  tough: { from: 30, to: 90 },
  logistics: { from: 10, to: 45 },
};
const FOLLOW_UP_RANGE = { from: 15, to: 60 };
export const rangeOf = (answer: Pick<PracticeAnswer, 'kind' | 'isFollowUp'>) =>
  answer.isFollowUp ? FOLLOW_UP_RANGE : RANGE[answer.kind];

export interface Measured {
  words: number;
  /** Said, or how long typed words would take aloud. */
  seconds: number;
  length: 'short' | 'good' | 'long';
  /** Words a minute. Null for a typed answer, and for one too short to tell. */
  pace: number | null;
  paceIs: 'slow' | 'easy' | 'fast' | null;
  /** Null for a typed answer: nobody types "um". */
  fillers: Fillers | null;
}

const LEAST_FOR_PACE = 15;

export function measure(
  answer: Pick<PracticeAnswer, 'kind' | 'isFollowUp' | 'body' | 'seconds' | 'isSpoken'>,
): Measured {
  const text = answer.body ?? '';
  const words = countWords(text);
  const isSpoken = answer.isSpoken && answer.seconds !== null;
  const seconds = isSpoken ? (answer.seconds as number) : Math.round((words / USUAL_PACE) * 60);
  const { from, to } = rangeOf(answer);
  const pace = isSpoken && seconds >= LEAST_FOR_PACE ? Math.round((words / seconds) * 60) : null;
  return {
    words,
    seconds,
    length: seconds < from ? 'short' : seconds > to ? 'long' : 'good',
    pace,
    paceIs:
      pace === null ? null : pace < EASY_PACE.from ? 'slow' : pace > EASY_PACE.to ? 'fast' : 'easy',
    fillers: isSpoken ? fillersIn(text) : null,
  };
}

/** "1:05" */
export const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const HAS_FIGURE = /\d|\b(?:half|double[ds]?|twice|percent|lakhs?|crores?)\b/i;
const HAS_OUTCOME =
  /\b(?:result(?:ed|s)?|so that|because of (?:it|that|this)|which meant|led to|ended up|came down|went (?:up|down)|grew|fell|rose|saved|reduced|increased|improved|faster|fewer|more than)\b/i;
const OWN = /\b(?:I|I'm|I've|I'd|my|me|main|maine)\b/g;
const SHARED = /\b(?:we|we're|we've|our|us|the team|hum|humne)\b/gi;

/**
 * The one short question a good interviewer would ask next, or null when the answer does not
 * beg for one. By rule, from what is missing: it is asked at once, and costs nothing.
 */
export function followUpFor(answer: { kind: AskedKind; text: string }): string | null {
  const text = answer.text.replace(/[\u2018\u2019]/g, "'");
  const words = countWords(text);
  if (answer.kind === 'logistics' || words < 4) return null;
  const isStory = answer.kind === 'cv' || answer.kind === 'behaviour';
  if (words < 30) {
    return isStory
      ? 'Tell me a little more. What did you do yourself, step by step?'
      : 'Can you say a little more about that, with one example?';
  }
  if (!isStory) return null;
  const own = [...text.matchAll(OWN)].length;
  const shared = [...text.matchAll(SHARED)].length;
  if (shared >= 3 && shared > own * 2) return 'And what was your own part in that?';
  if (!HAS_FIGURE.test(text) && !HAS_OUTCOME.test(text)) {
    return 'What changed because of it? A number helps, if you have one.';
  }
  return null;
}
