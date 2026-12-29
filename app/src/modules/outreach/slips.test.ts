import { describe, expect, it } from 'vitest';
import { withoutSlips } from './slips';
import type { TimelineEvent } from './types';

const START = Date.parse('2026-12-29T06:00:00Z');
let id = 0;
const event = (kind: TimelineEvent['kind'], detail: string, minute: number): TimelineEvent => ({
  id: (id += 1),
  kind,
  detail,
  occurredAt: new Date(START + minute * 60_000),
});
/** Given oldest first, as it happened; the page holds them newest first. */
const left = (...events: TimelineEvent[]) =>
  withoutSlips(events.toReversed()).map((one) => `${one.kind} ${one.detail}`);
const sent = event('sent', 'To careers@tidewater.example', 0);

describe('a stage pressed by mistake and taken back', () => {
  it('leaves nothing on the timeline, however often', () => {
    expect(
      left(
        sent,
        event('stage_changed', 'Interview', 5),
        event('stage_changed', 'Sent', 5.1),
        event('stage_changed', 'Offer', 6),
        event('stage_changed', 'Sent', 7),
      ),
    ).toEqual(['sent To careers@tidewater.example']);
  });

  it('takes the follow-ups it stopped and planned again with it', () => {
    expect(
      left(
        sent,
        event('stage_changed', 'Interview', 5),
        event('follow_ups_cancelled', '2 cancelled', 5),
        event('stage_changed', 'Sent', 6),
        event('follow_ups_restored', '2 planned again', 6),
      ),
    ).toEqual(['sent To careers@tidewater.example']);
  });

  it('still says that follow-ups were stopped when they were not planned again', () => {
    expect(
      left(
        event('stage_changed', 'Interview', 5),
        event('follow_ups_cancelled', '2 cancelled', 5),
        event('stage_changed', 'Sent', 6),
      ),
    ).toEqual(['follow_ups_cancelled 2 cancelled']);
  });

  it('keeps a change of mind that came later, and anything real in between', () => {
    expect(
      left(event('stage_changed', 'Interview', 5), event('stage_changed', 'Sent', 60)),
    ).toHaveLength(2);
    expect(
      left(
        event('stage_changed', 'Interview', 5),
        event('reply_received', 'Interest', 6),
        event('stage_changed', 'Heard back', 7),
      ),
    ).toHaveLength(3);
    expect(
      left(event('stage_changed', 'Interview', 5), event('stage_changed', 'Offer', 6)),
    ).toHaveLength(2);
  });
});
