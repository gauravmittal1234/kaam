import { describe, expect, it } from 'vitest';
import { countCase, isEnough, rateOf, type CaseRecord } from './rates';
import { datesText, rateText } from './words';

const NOW = new Date('2026-12-29T06:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

let nextUser = 1;
/** An emailed pitch, 30 days old, watched ever since, with no answer. */
const record = (change: Partial<CaseRecord> = {}): CaseRecord => ({
  companyId: 1,
  userId: (nextUser += 1),
  emailedAt: daysAgo(30),
  appliedAt: null,
  repliedAt: null,
  teamActedAt: null,
  isAnsweredByWord: false,
  endedAt: null,
  watchedUntil: NOW,
  ...change,
});

describe('which cases count', () => {
  it('an unanswered pitch counts from the 14th day and not before', () => {
    expect(countCase(record({ emailedAt: daysAgo(13.99) }), NOW)).toBeNull();
    expect(countCase(record({ emailedAt: daysAgo(14) }), NOW)).toMatchObject({ isAnswered: false });
  });

  it('a new pitch does not count even when it was answered the same day', () => {
    expect(countCase(record({ emailedAt: daysAgo(5), repliedAt: daysAgo(5) }), NOW)).toBeNull();
  });

  it('leaves out what is more than a year old', () => {
    expect(countCase(record({ emailedAt: daysAgo(365) }), NOW)).not.toBeNull();
    expect(countCase(record({ emailedAt: daysAgo(366) }), NOW)).toBeNull();
  });

  it('a bounced email with nothing on Rolish never reached them', () => {
    expect(countCase(record({ emailedAt: null }), NOW)).toBeNull();
  });

  it('a bounced email that the team still had on Rolish counts from then', () => {
    const counted = countCase(
      record({ emailedAt: null, appliedAt: daysAgo(20), teamActedAt: daysAgo(17) }),
      NOW,
    );
    expect(counted).toMatchObject({
      startedAt: daysAgo(20),
      isAnswered: true,
      waitMs: 3 * 86_400_000,
    });
  });

  it('withdrawn early is left out; withdrawn after two weeks of silence is not', () => {
    expect(countCase(record({ endedAt: daysAgo(20) }), NOW)).toBeNull();
    expect(countCase(record({ endedAt: daysAgo(16) }), NOW)).toMatchObject({ isAnswered: false });
  });

  it('withdrawn after an answer still counts as answered', () => {
    expect(countCase(record({ repliedAt: daysAgo(28), endedAt: daysAgo(27) }), NOW)).toMatchObject({
      isAnswered: true,
    });
  });

  it('is not held against a company when Rolish could not see the mailbox', () => {
    expect(countCase(record({ watchedUntil: null }), NOW)).toBeNull();
    expect(countCase(record({ watchedUntil: daysAgo(20) }), NOW)).toBeNull();
    expect(countCase(record({ watchedUntil: daysAgo(16) }), NOW)).toMatchObject({
      isAnswered: false,
    });
    // An answer that was seen stays an answer.
    expect(countCase(record({ watchedUntil: null, repliedAt: daysAgo(29) }), NOW)).toMatchObject({
      isAnswered: true,
    });
    // Made on Rolish: there is no mailbox to look in.
    expect(
      countCase(record({ emailedAt: null, appliedAt: daysAgo(30), watchedUntil: null }), NOW),
    ).toMatchObject({ isAnswered: false });
  });

  it('takes the first of a reply and an act on Rolish, and never a wait below zero', () => {
    expect(
      countCase(record({ repliedAt: daysAgo(20), teamActedAt: daysAgo(26) }), NOW)?.waitMs,
    ).toBe(4 * 86_400_000);
    expect(countCase(record({ repliedAt: daysAgo(31) }), NOW)?.waitMs).toBe(0);
  });

  it('believes a candidate who marked an interview, without inventing a time', () => {
    expect(countCase(record({ isAnsweredByWord: true }), NOW)).toMatchObject({
      isAnswered: true,
      waitMs: null,
    });
  });
});

describe('the rate', () => {
  const answeredIn = (days: number, change: Partial<CaseRecord> = {}) =>
    record({ repliedAt: new Date(daysAgo(30).getTime() + days * 86_400_000), ...change });

  it('is nothing without a case that counts', () => {
    expect(rateOf([], NOW)).toBeNull();
    expect(rateOf([record({ emailedAt: daysAgo(2) })], NOW)).toBeNull();
  });

  it('counts a person once: answered if any was, timed by the first that was', () => {
    const rate = rateOf(
      [
        record({ userId: 900, emailedAt: daysAgo(60) }),
        answeredIn(6, { userId: 900 }),
        record({ userId: 900, emailedAt: daysAgo(20), repliedAt: daysAgo(19) }),
        record({ userId: 901 }),
        record({ userId: 901, emailedAt: daysAgo(40) }),
      ],
      NOW,
    );
    expect(rate).toEqual({
      people: 2,
      answered: 1,
      usualDays: 6,
      from: daysAgo(60),
      to: daysAgo(20),
    });
  });

  it('says a number of days that more than half of the answers fit in', () => {
    const usual = (...days: number[]) =>
      rateOf(
        days.map((d) => answeredIn(d)),
        NOW,
      )?.usualDays;
    expect(usual(1, 30)).toBe(30);
    expect(usual(1, 2, 30)).toBe(2);
    expect(usual(1, 2, 3, 30)).toBe(3);
    expect(usual(0.1)).toBe(1);
    expect(usual(3.2)).toBe(4);
  });

  it('is enough from ten people, not from ten pitches', () => {
    const nine = Array.from({ length: 9 }, () => record());
    expect(isEnough(rateOf(nine, NOW))).toBe(false);
    expect(isEnough(rateOf([...nine, { ...nine[0]! }], NOW))).toBe(false);
    expect(isEnough(rateOf([...nine, record({ emailedAt: daysAgo(3) })], NOW))).toBe(false);
    expect(isEnough(rateOf([...nine, record()], NOW))).toBe(true);
    expect(isEnough(null)).toBe(false);
  });
});

describe('the words', () => {
  const rate = { people: 20, answered: 14, usualDays: 4, from: daysAgo(90), to: daysAgo(15) };
  it('state the count, the time and the dates', () => {
    expect(rateText(rate)).toBe('Answered 14 of 20 people, usually within 4 days');
    expect(rateText({ ...rate, usualDays: 1 })).toContain('within 1 day');
    expect(rateText({ ...rate, answered: 20, usualDays: null })).toBe('Answered all 20 people');
    expect(rateText({ ...rate, answered: 0, usualDays: null })).toBe('Answered none of 20 people');
    expect(rateText({ ...rate, people: 1, answered: 0, usualDays: null })).toBe(
      'Did not answer 1 person',
    );
    expect(datesText(rate)).toMatch(/^Sent between 30 Sept? 2026 and 14 Dec 2026$/);
  });
});
