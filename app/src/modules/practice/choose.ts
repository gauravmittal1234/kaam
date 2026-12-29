import type { ConfirmedProfile } from '@/modules/profile';
import type { PrepPack } from '@/modules/prep/types';
import { PLAN, type BankQuestion } from './bank';
import type { AskedKind, Note, PracticeKind } from './types';

/** Which questions a practice asks, and the notes that go with each. No AI: it costs nothing. */

export interface Asked {
  key: string;
  kind: AskedKind;
  question: string;
  notes: Note[];
}

const NOTES = 5;
const NOTE_CHARS = 400;
const trimmed = (text: string) =>
  text.length <= NOTE_CHARS ? text : `${text.slice(0, NOTE_CHARS - 1).trimEnd()}…`;

const words = (text: string) =>
  new Set((text.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).map((word) => word.slice(0, 6)));

/** Lines of their own resume that would serve as the example: nearest in words, figures first. */
export function linesFor(question: string, profile: ConfirmedProfile | null, count = 2): Note[] {
  if (!profile) return [];
  const wanted = words(question);
  return profile.experience
    .flatMap((job, at) =>
      job.highlights.map(({ text }) => ({
        text: `${text.replace(/\s+/g, ' ').trim()} (${job.company})`,
        score:
          [...words(text)].filter((word) => wanted.has(word)).length * 2 +
          (/\d/.test(text) ? 1 : 0) -
          at * 0.5,
      })),
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map(({ text }) => ({ text: trimmed(text), from: 'resume' }));
}

export function fromBank(question: BankQuestion, profile: ConfirmedProfile | null): Asked {
  const hasStory = ['cv', 'behaviour', 'role', 'tough'].includes(question.kind);
  return {
    key: question.key,
    kind: question.kind,
    question: question.question,
    notes: [
      ...question.shape.map((text): Note => ({ text, from: 'shape' })),
      ...(hasStory ? linesFor(question.question, profile) : []),
    ],
  };
}

const prepNotes = (points: { text: string }[]): Note[] =>
  points.slice(0, NOTES).map(({ text }) => ({ text: trimmed(text), from: 'prep' }));

/** The questions of one preparation, its introduction and "why us" included. */
export function fromPack(pack: PrepPack, companyName: string): Asked[] {
  const { start, questions } = pack;
  return [
    ...(start.intro.length > 0
      ? [
          {
            key: 'prep:intro',
            kind: 'intro' as const,
            question: 'Tell me about yourself.',
            notes: prepNotes(start.intro),
          },
        ]
      : []),
    ...(start.whyCompany.length > 0
      ? [
          {
            key: 'prep:why',
            kind: 'company' as const,
            question: `Why do you want to join ${companyName}?`,
            notes: prepNotes([...start.whyCompany, ...start.whyYou]),
          },
        ]
      : []),
    ...questions.map((question, index) => ({
      key: `prep:${index + 1}`,
      kind: question.kind,
      question: question.question,
      notes: prepNotes(question.answer),
    })),
  ];
}

/**
 * Follow the plan of the interviewer: for each place the first question of that kind that was
 * asked least often before, and nothing twice. Where a kind has run out, any other stands in.
 */
export function choose(
  all: Asked[],
  { kind, count, seen }: { kind: PracticeKind; count: number; seen: ReadonlyMap<string, number> },
): Asked[] {
  const left = all
    .map((asked, at) => ({ asked, at, times: seen.get(asked.key) ?? 0 }))
    .sort((a, b) => a.times - b.times || a.at - b.at)
    .map(({ asked }) => asked);
  const plan = PLAN[kind];
  const chosen: Asked[] = [];
  for (let place = 0; place < count && left.length > 0; place += 1) {
    const wanted = plan[place % plan.length];
    const found = left.findIndex((asked) => asked.kind === wanted);
    const spare = left.findIndex((asked) => plan.includes(asked.kind));
    const [next] = left.splice(Math.max(0, found >= 0 ? found : spare), 1);
    if (next) chosen.push(next);
  }
  // An introduction always comes first, wherever the plan found it.
  return chosen.sort((a, b) => Number(b.kind === 'intro') - Number(a.kind === 'intro'));
}
