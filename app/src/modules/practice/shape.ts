import { measure } from './measure';
import type { PracticeAnswer, PracticeKind, PracticeSession } from './types';

/**
 * The shape of a session across five things an interviewer looks for. Each is a count of the
 * person's own answers, never a mark: "3 of 5 had a result" can be looked up answer by answer.
 */

export const QUALITIES = ['answered', 'example', 'result', 'length', 'flow'] as const;
export type Quality = (typeof QUALITIES)[number];
export const QUALITY_LABEL: Record<Quality, string> = {
  answered: 'Answers the question',
  example: 'Own example',
  result: 'Says what came of it',
  length: 'Right length',
  flow: 'Easy to follow',
};
export const QUALITY_ABOUT: Record<Quality, string> = {
  answered: 'The answer is about what was asked',
  example: 'A real thing you did yourself',
  result: 'What changed because of it',
  length: 'Neither too short nor too long for the question',
  flow: 'An easy pace and few filler words',
};

/** null: it does not apply, or it is not known yet. */
export type Mark = 'yes' | 'partly' | 'no' | null;
export interface Row {
  quality: Quality;
  /** One for each main question, in order. */
  marks: Mark[];
  good: number;
  of: number;
  words: 'Not yet' | 'Sometimes' | 'Mostly' | 'Every time' | 'Not measured';
}

/** More filler words than this in every hundred are heard as hesitation. */
export const MANY_FILLERS = 4;

function markOf(answer: PracticeAnswer, quality: Quality): Mark {
  if (answer.status !== 'answered') return null;
  const { review } = answer;
  switch (quality) {
    case 'answered':
      return review?.answered ?? null;
    case 'example':
      if (answer.kind === 'logistics' || !review) return null;
      return review.example ? 'yes' : 'no';
    case 'result':
      if (!['cv', 'behaviour', 'intro', 'tough'].includes(answer.kind) || !review) return null;
      return review.result ? 'yes' : 'no';
    case 'length':
      return measure(answer).length === 'good' ? 'yes' : 'no';
    case 'flow': {
      const { fillers, words, paceIs } = measure(answer);
      if (!fillers || paceIs === null) return null;
      const isSmooth = (fillers.total / Math.max(1, words)) * 100 <= MANY_FILLERS;
      const isEasy = paceIs === 'easy';
      return isSmooth && isEasy ? 'yes' : isSmooth || isEasy ? 'partly' : 'no';
    }
  }
}

const wordsFor = (good: number, of: number): Row['words'] =>
  of === 0
    ? 'Not measured'
    : good === of
      ? 'Every time'
      : good === 0
        ? 'Not yet'
        : good / of > 0.5
          ? 'Mostly'
          : 'Sometimes';

export function shapeOf(session: Pick<PracticeSession, 'answers'>): Row[] {
  const main = session.answers.filter((answer) => !answer.isFollowUp);
  return QUALITIES.map((quality) => {
    const marks = main.map((answer) => markOf(answer, quality));
    const known = marks.filter((mark) => mark !== null);
    const good = known.filter((mark) => mark === 'yes').length;
    return { quality, marks, good, of: known.length, words: wordsFor(good, known.length) };
  });
}

export interface NextPractice {
  quality: Quality | null;
  kind: PracticeKind;
  title: string;
  how: string;
}

const NEXT: Record<Quality, { kind: PracticeKind; title: string; how: string }> = {
  answered: {
    kind: 'mixed',
    title: 'Answer first, then explain',
    how: 'Say the answer in your first sentence. Only then tell the story behind it.',
  },
  example: {
    kind: 'hiring_manager',
    title: 'One real example each time',
    how: 'Before you speak, pick one thing you did yourself. Name when it was, and start there.',
  },
  result: {
    kind: 'hiring_manager',
    title: 'End on what changed',
    how: 'Let your last sentence say what came of it. A number helps, and "it held for a year" is fine too.',
  },
  length: {
    kind: 'mixed',
    title: 'Land in the marked part of the dial',
    how: 'Three parts: what it was, what you did, what changed. Stop after the third.',
  },
  flow: {
    kind: 'recruiter',
    title: 'Pause instead of filling',
    how: 'When you need a second, stop and breathe. Silence sounds surer than a filler word.',
  },
};

/** The weakest of the five, and what to do about it. Ties go to what matters most, in order. */
export function nextPractice(rows: Row[], kind: PracticeKind): NextPractice {
  const weakest = rows
    .filter((row) => row.of > 0 && row.good < row.of)
    .sort((a, b) => a.good / a.of - b.good / b.of)[0];
  if (!weakest) {
    return {
      quality: null,
      kind: kind === 'hiring_manager' ? 'skills' : 'hiring_manager',
      title: 'Try a harder interviewer',
      how: 'These answers hold. Take questions you have not seen, and put your notes away.',
    };
  }
  return { quality: weakest.quality, ...NEXT[weakest.quality] };
}
