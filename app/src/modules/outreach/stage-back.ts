import type { DbOrTx } from '@/lib/db';
import type { OutreachStage } from './constants';
import { hasInterviewOrOffer, isHeardElsewhere, lastStageEvent, listReplies } from './queries';
import { isRealReply, type TrackerStage } from './types';

/**
 * Where a stage that the candidate set by hand goes back to: what has truly happened. Null
 * when there is nothing to take back, or when something real put it there: an interview, an
 * offer, or a stage that followed one.
 */
export async function stageToGoBackTo(
  pitchId: number,
  stage: OutreachStage,
  theirs: TrackerStage | null,
  tx?: DbOrTx,
): Promise<'sent' | 'replied' | null> {
  if (stage === 'sent') return null;
  if (theirs && theirs !== 'replied') return null;
  if ((await lastStageEvent(pitchId, tx)) !== 'stage_changed') return null;
  if (await hasInterviewOrOffer(pitchId, tx)) return null;
  const isAnswered = (await listReplies(pitchId, tx)).some((row) => isRealReply(row.category));
  // "Heard back" is what they said themself, until a reply that Rolish saw stands behind it.
  const isTold = await isHeardElsewhere(pitchId, tx);
  if (stage === 'replied') return isTold && !isAnswered && !theirs ? 'sent' : null;
  return isAnswered || isTold || theirs === 'replied' ? 'replied' : 'sent';
}
