import { isNews, type NextStep } from '@/modules/next-steps';

export interface Waiting {
  /** What to do for it: its own step before a message, which is answered on Messages. */
  step: NextStep | null;
  /** The step is one of the application itself, which is what the badge on Applications counts. */
  needsYou: boolean;
  /** What a hiring team did that has not been seen yet. */
  news: NextStep | null;
}

/** What waits on one application. "Needs you" and "New for you" together are the badge. */
export function waitingOn(steps: NextStep[], pitchId: number): Waiting {
  const mine = steps.filter((step) => step.pitchId === pitchId);
  const toDo = mine.filter((step) => !isNews(step));
  const step = toDo.find((each) => each.section === 'applications') ?? toDo[0] ?? null;
  return { step, needsYou: step?.section === 'applications', news: mine.find(isNews) ?? null };
}
