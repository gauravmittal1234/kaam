import { STAGE_LABEL } from './types';
import type { TimelineEvent } from './types';

/** Taken back within this long, it was a slip of the finger and not something that happened. */
const SLIP_MS = 10 * 60_000;

const isBack = (event: TimelineEvent) =>
  event.detail === STAGE_LABEL.sent || event.detail === STAGE_LABEL.replied;

/**
 * The timeline (newest first) without a stage that was set by hand and taken back at once, and
 * without the follow-ups that stopped and were planned again with it. The rows themselves stay.
 */
export function withoutSlips(newestFirst: TimelineEvent[]): TimelineEvent[] {
  const kept: TimelineEvent[] = [];
  const isRecent = (before: TimelineEvent, after: TimelineEvent) =>
    after.occurredAt.getTime() - before.occurredAt.getTime() <= SLIP_MS;
  for (const event of newestFirst.toReversed()) {
    if (event.kind === 'stage_changed' && isBack(event)) {
      const at = kept.findLastIndex((one) => one.kind !== 'follow_ups_cancelled');
      const slip = kept[at];
      if (slip?.kind === 'stage_changed' && !isBack(slip) && isRecent(slip, event)) {
        kept.splice(at, 1);
        continue;
      }
    }
    const last = kept.at(-1);
    if (
      event.kind === 'follow_ups_restored' &&
      last?.kind === 'follow_ups_cancelled' &&
      isRecent(last, event)
    ) {
      kept.pop();
      continue;
    }
    kept.push(event);
  }
  return kept.toReversed();
}
