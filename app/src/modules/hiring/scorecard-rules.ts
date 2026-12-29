/** Words, limits and sums for scorecards. Safe in client components. */

export const FEWEST_CRITERIA = 3;
export const MOST_CRITERIA = 6;
export const CRITERION_LIMIT = 60;
export const HINT_LIMIT = 200;
export const EVIDENCE_LIMIT = 1000;
export const EVIDENCE_SHORTEST = 10;

export const SCORES = [1, 2, 3, 4] as const;
export type Score = (typeof SCORES)[number];
export const SCORE_LABEL: Record<Score, string> = {
  1: 'Not seen',
  2: 'Some',
  3: 'Good',
  4: 'Strong',
};
export const SCORE_MEANS: Record<Score, string> = {
  1: 'It came up, and nothing showed it',
  2: 'A little, or only with help',
  3: 'Clearly, with a real example',
  4: 'More than the role asks for',
};

export interface CriterionInput {
  name: string;
  hint: string;
}
/** Places to begin, each about the work and something a person can show. */
export const CRITERIA_LIBRARY: CriterionInput[] = [
  { name: 'Knows the craft', hint: 'Explains a hard piece of work so that you could repeat it' },
  { name: 'Finds the real problem', hint: 'Asks what is behind a request before solving it' },
  { name: 'Gets things finished', hint: 'Names something they shipped and what changed' },
  { name: 'Works well with others', hint: 'Tells of a disagreement and how it ended' },
  { name: 'Writes and speaks clearly', hint: 'You understood it the first time' },
  {
    name: 'Learns from what went wrong',
    hint: 'Says what they would do differently, without blame',
  },
];

export interface SpreadLine {
  criterionId: number;
  name: string;
  /** How many gave each score, from 1 to 4. */
  counts: [number, number, number, number];
  given: number;
  /** alone: one score. close: all within one step. apart: further. none: nobody scored it. */
  view: 'none' | 'alone' | 'close' | 'apart';
}

/** Where interviewers agree and where they do not. There is no total and no average on purpose. */
export function spreadOf(
  criteria: { id: number; name: string }[],
  cards: { scores: { criterionId: number; score: number | null }[] }[],
): SpreadLine[] {
  return criteria.map(({ id, name }) => {
    const scores = cards.flatMap((card) =>
      card.scores
        .filter((each) => each.criterionId === id && each.score !== null)
        .map((each) => each.score as number),
    );
    const counts: SpreadLine['counts'] = [0, 0, 0, 0];
    for (const score of scores) counts[score - 1] = (counts[score - 1] ?? 0) + 1;
    return {
      criterionId: id,
      name,
      counts,
      given: scores.length,
      view:
        scores.length === 0
          ? 'none'
          : scores.length === 1
            ? 'alone'
            : Math.max(...scores) - Math.min(...scores) <= 1
              ? 'close'
              : 'apart',
    };
  });
}

/** The same in one sentence. */
export function spreadText(lines: SpreadLine[]): string {
  const apart = lines.filter((line) => line.view === 'apart').map((line) => line.name);
  const close = lines.filter((line) => line.view === 'close').length;
  const list = (names: string[]) =>
    names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  if (apart.length > 0) return `You see it differently on ${list(apart)}. Talk about that first.`;
  if (close > 0)
    return `You are close on ${close === lines.length ? 'everything' : `${close} of ${lines.length}`}.`;
  return 'One person has scored so far. Agreement shows once a second one has.';
}
