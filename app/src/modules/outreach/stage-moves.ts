import { MANUAL_STAGES, OUTREACH_STAGES } from './constants';
import { isEnded, TRACKER_STAGES, type TrackerStage } from './types';

/** Which stages the candidate may move one application to. Safe to import from the browser. */

/** The ways it can end, each with what it means. */
export const ENDINGS: { stage: TrackerStage; label: string; about: string }[] = [
  { stage: 'not_a_fit', label: 'They said no', about: 'Moves it to Not a fit' },
  { stage: 'withdrawn', label: 'I stepped back', about: 'Moves it to Withdrawn' },
  { stage: 'closed', label: 'It closed', about: 'The job is gone, or nobody answered' },
];

export interface Standpoint {
  current: TrackerStage;
  /** They sent it themself, and no hiring team on Rolish has it: every stage is theirs. */
  isSelfSent: boolean;
  /** How far a hiring team on Rolish has taken it: no step before there can be set. */
  reached: TrackerStage | null;
  /** The stage it had before the candidate moved it, when it can go back there. */
  backTo?: TrackerStage | null;
}

export function settableStages({
  current,
  isSelfSent,
  reached,
  backTo = null,
}: Standpoint): TrackerStage[] {
  const isPast = (stage: TrackerStage) =>
    reached !== null &&
    !isEnded(stage) &&
    TRACKER_STAGES.indexOf(stage) < TRACKER_STAGES.indexOf(reached);
  return OUTREACH_STAGES.filter(
    (stage) =>
      stage === backTo ||
      ((isSelfSent ||
        // They called, or wrote on WhatsApp: Rolish cannot see that, so the candidate says it.
        (stage === 'replied' && current === 'sent') ||
        (MANUAL_STAGES as readonly TrackerStage[]).includes(stage)) &&
        !isPast(stage)),
  );
}

/** Whether a move away from where it stands can be taken back afterwards. */
export function canMoveBack(from: Standpoint): boolean {
  if (settableStages(from).includes(from.current)) return true;
  // What Rolish or the hiring team set can be gone back to, unless they are further on.
  return (
    (from.current === 'sent' || from.current === 'replied') &&
    (from.reached === null ||
      TRACKER_STAGES.indexOf(from.reached) <= TRACKER_STAGES.indexOf('replied'))
  );
}
