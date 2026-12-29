import { describe, expect, it } from 'vitest';
import { isSharedInbox, notYet, notYetText, SHARED_INBOX_PITCHES_PER_DAY } from './limits';

const NOW = new Date('2026-12-29T06:00:00Z');
const HOUR = 60 * 60 * 1000;
const went = (hoursAgo: number, userId: number, pitchId = userId) => ({
  userId,
  pitchId,
  at: new Date(NOW.getTime() - hoursAgo * HOUR),
});

describe('how often a new pitch may reach one address', () => {
  it('knows an inbox many people read from the address alone', () => {
    for (const email of [
      'careers@tidewater.example',
      'Jobs@tidewater.example',
      'careers+pm@tidewater.example',
      'careers-india@tidewater.example',
      'talent.acquisition@tidewater.example',
    ])
      expect(isSharedInbox(email), email).toBe(true);
    for (const email of [
      'priya@tidewater.example',
      'priya.jobs@tidewater.example',
      'jobson@tidewater.example',
      'hr.kumar@tidewater.example',
      'founder@tidewater.example',
    ])
      expect(isSharedInbox(email), email).toBe(false);
  });

  it('holds a person to one a week from anybody', () => {
    const wait = notYet('priya@tidewater.example', [went(24, 2)], 1, NOW);
    expect(wait).toMatchObject({ why: 'person', from: new Date(NOW.getTime() + 6 * 24 * HOUR) });
    expect(notYetText(wait!)).toContain('This one can go from 4 Jan');
    expect(notYet('priya@tidewater.example', [went(24 * 7 + 1, 2)], 1, NOW)).toBeNull();
  });

  it('holds a careers inbox to one a week from each candidate', () => {
    const inbox = 'careers@tidewater.example';
    expect(notYet(inbox, [went(24, 2), went(30, 3)], 1, NOW)).toBeNull();
    expect(notYet(inbox, [went(2, 2), went(48, 1)], 1, NOW)).toMatchObject({
      why: 'you',
      from: new Date(NOW.getTime() + 5 * 24 * HOUR),
    });
  });

  it('holds a careers inbox to ten pitches a day in all, each counted once', () => {
    const inbox = 'careers@tidewater.example';
    const nine = Array.from({ length: SHARED_INBOX_PITCHES_PER_DAY - 1 }, (_, n) =>
      went(n + 1, n + 10),
    );
    // The same pitch wrote twice.
    expect(notYet(inbox, [...nine, went(3, 10)], 1, NOW)).toBeNull();
    const wait = notYet(inbox, [...nine, went(20, 40)], 1, NOW);
    expect(wait).toMatchObject({ why: 'full', from: new Date(NOW.getTime() + 4 * HOUR) });
    expect(notYetText(wait!)).toContain('10 new pitches');
  });
});
