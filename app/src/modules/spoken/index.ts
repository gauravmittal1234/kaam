/**
 * "Tell it, do not type it": five spoken questions in place of a form. Other modules import
 * from here only. The answers are kept until the lines made of them are confirmed, a day at most.
 */
export {
  SPOKEN_WRITE_JOB,
  assertMaySend,
  confirmSpoken,
  dropSpoken,
  getSpokenState,
  isSpokenOn,
  retrySpoken,
  sendAnswers,
  type GivenAnswer,
} from './sets';
export { QUESTION_IDS, SET_BYTES, UPKEEP_EVERY_MS } from './questions';
export { isThin, knownFrom } from './known';
export type { SpokenState } from './types';

/** Job kind. The handler is registered in ./jobs.ts. */
export const SPOKEN_UPKEEP_JOB = 'spoken.upkeep';
