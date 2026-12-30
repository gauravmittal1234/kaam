import { isNews, type NextStep } from '@/modules/next-steps';

export interface Waiting {
  /** What to do for it: its own step before a message, which is answered on Messages. */
  step: NextStep | null;
  /** Something to do, to answer or to see for it: what the badge on Applications counts. */
  needsYou: boolean;
  /** What a hiring team did that has not been seen yet. */
  news: NextStep | null;
}

/** What waits on one application. "Needs you", the badge and the count on Home are one number. */
export function waitingOn(steps: NextStep[], pitchId: number): Waiting {
  const mine = steps.filter((step) => step.pitchId === pitchId);
  const toDo = mine.filter((step) => !isNews(step));
  const step =
    toDo.find((each) => each.section === 'applications') ??
    toDo.find((each) => each.section === 'messages') ??
    toDo[0] ??
    null;
  return {
    step,
    needsYou: mine.some((each) => each.section !== 'account'),
    news: mine.find(isNews) ?? null,
  };
}
