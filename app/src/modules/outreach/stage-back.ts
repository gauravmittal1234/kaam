import type { DbOrTx } from '@/lib/db';
import type { OutreachStage } from './constants';
import { hasInterviewOrOffer, lastStageEvent, listReplies } from './queries';
import { isRealReply, type TrackerStage } from './types';

/** The two stages Rolish sets by itself. A candidate only ever goes back to them. */
const OWN_STAGES: readonly OutreachStage[] = ['sent', 'replied'];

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
  if (OWN_STAGES.includes(stage)) return null;
  if (theirs && theirs !== 'replied') return null;
  if ((await lastStageEvent(pitchId, tx)) !== 'stage_changed') return null;
  if (await hasInterviewOrOffer(pitchId, tx)) return null;
  const isAnswered = (await listReplies(pitchId, tx)).some((row) => isRealReply(row.category));
  return isAnswered || theirs === 'replied' ? 'replied' : 'sent';
}
