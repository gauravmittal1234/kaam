import type { ReactNode } from 'react';
import { fromIndiaClock } from '@/lib/india-time';
import type { OwnInterview } from '@/modules/interviews';
import { ProposedTime } from '@/modules/interviews/components';
import { proposedTime } from '@/modules/interviews/proposal';
import { isEnded } from '@/modules/outreach';
import type { Conversation } from '@/modules/outreach/types';

/** What nobody proposes a time to meet in. */
const NO_TIME_IN: string[] = ['rejected', 'not_now', 'auto_reply', 'bounce'];

/** For each reply that proposes a time: the line that keeps it, or says that it is kept. */
export function proposedTimes(
  { pitchId, stage, entries }: Conversation,
  interviews: OwnInterview[],
  now: Date,
): { replyId: number; isKept: boolean; line: ReactNode }[] {
  if (isEnded(stage)) return [];
  return entries.flatMap((entry) => {
    if (entry.type !== 'reply') return [];
    const { reply } = entry;
    if (reply.isDeleted || NO_TIME_IN.includes(reply.category)) return [];
    const read = proposedTime(reply.body, { receivedAt: reply.receivedAt, now });
    if (!read) return [];
    const facts = { ...read, ...(reply.fromName ? { attendees: reply.fromName } : {}) };
    const at = fromIndiaClock(facts.startsAt)?.getTime();
    const isKept = interviews.some((item) => item.startsAt?.getTime() === at);
    const line = <ProposedTime key={reply.id} pitchId={pitchId} facts={facts} isKept={isKept} />;
    return [{ replyId: reply.id, isKept, line }];
  });
}
