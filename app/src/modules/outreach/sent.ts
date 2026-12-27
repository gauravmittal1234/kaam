import { indiaDate } from '@/lib/india-time';
import { mapAppliedPitches } from '@/modules/hiring';
import { listSentPitches } from '@/modules/pitch';
import { listOwnOutreach, listOwnRepliedPitchIds, listOwnStageEvents } from './queries';
import { STAGE_LABEL, TRACKER_STAGES, type TrackerStage } from './types';

/** An application that went out, however it went, and every stage it has been at. */
export interface SentApplication {
  pitchId: number;
  roleTitle: string;
  companyName: string;
  /** The day it went, in India, YYYY-MM-DD. */
  day: string;
  /** In order, the present one last. What a hiring team did on Rolish is not here. */
  stages: TrackerStage[];
  /** A person wrote back, and Rolish has the reply. */
  hasReply: boolean;
}

const stageNamed = (label: string | null) =>
  TRACKER_STAGES.find((stage) => STAGE_LABEL[stage] === label);

/** Every application of the caller that went out, newest first. Drafts are not on it. */
export async function listSentApplications(userId: number): Promise<SentApplication[]> {
  const applied = await mapAppliedPitches(userId);
  const [pitches, outreach, events, replied] = await Promise.all([
    listSentPitches(userId, [...applied.keys()]),
    listOwnOutreach(userId),
    listOwnStageEvents(userId),
    listOwnRepliedPitchIds(userId),
  ]);
  const stageNow = new Map(outreach.map((row) => [row.pitchId, row.stage]));
  const withReply = new Set(replied);
  const history = new Map<number, TrackerStage[]>();
  for (const event of events) {
    // Taken back: what was said of it before no longer counts.
    if (event.kind === 'self_sent_undone') history.delete(event.pitchId);
    const stage = stageNamed(event.detail);
    if (stage) history.set(event.pitchId, [...(history.get(event.pitchId) ?? []), stage]);
  }
  return pitches
    .flatMap((pitch) => {
      const at = pitch.sentAt ?? applied.get(pitch.id)?.at;
      const day = at ? indiaDate(at) : pitch.selfSent?.on;
      if (!day) return [];
      const now = pitch.sentAt ? stageNow.get(pitch.id) : pitch.selfSent?.stage;
      return [
        {
          pitchId: pitch.id,
          roleTitle: pitch.roleTitle,
          companyName: pitch.companyName,
          day,
          stages: [...(history.get(pitch.id) ?? []), ...(now ? [now] : [])],
          hasReply: withReply.has(pitch.id),
        },
      ];
    })
    .sort((a, b) => b.day.localeCompare(a.day) || b.pitchId - a.pitchId);
}
