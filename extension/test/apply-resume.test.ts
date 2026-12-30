import { describe, expect, it } from 'vitest';
import type { Shown, ToProfile } from '../panel/apply/messages';
import { isProfile } from '../panel/apply/resume-page';
import { dateIn, isFileName, isProved, isToday } from '../panel/apply/resume-part';

// Half past one at night in India, and still the day before in London.
const NOW = new Date('2026-12-30T20:00:00Z');
const NAME = 'Meera-Sample-Resume.pdf';

describe('the date that the profile shows', () => {
  it.each([
    ['Uploaded on Dec 31, 2026', 'Dec 31, 2026', true],
    ['Uploaded on 31 Dec 2026', '31 Dec 2026', true],
    ['Uploaded on 31/12/2026', '31/12/2026', true],
    ['Updated: December 31st, 2026', 'December 31st, 2026', true],
    ['Uploaded today', 'today', true],
    ['Uploaded just now', 'just now', true],
    ['2 minutes ago', '2 minutes ago', true],
    ['Uploaded on Sep 14, 2025', 'Sep 14, 2025', false],
    ['Uploaded on Dec 31, 2025', 'Dec 31, 2025', false],
    ['Uploaded on 12/31/2026', '12/31/2026', false],
    ['3 days ago', '3 days ago', false],
    ['yesterday', 'yesterday', false],
  ])('%s', (text, date, isNew) => {
    expect(dateIn(text)).toBe(date);
    expect(isToday(date, NOW)).toBe(isNew);
  });
  it('is none where there is none', () => expect(dateIn('Resume headline')).toBeNull());
});

describe('the name', () => {
  it.each([
    ['Meera-Sample-Resume.pdf', true],
    ['meera_sample resume.pdf', true],
    ['Meera-Samp...', true],
    ['Meera-Sample-Resume (1).pdf', false],
    ['Me...', false],
    ['Resume.pdf', false],
  ])('%s', (shown, isOurs) => expect(isFileName(shown, NAME)).toBe(isOurs));
});

describe('proof that the profile has the new one', () => {
  const told = (before: Shown | null, isTaken = false): ToProfile => ({
    ...{ do: 'profile', step: 'check', name: NAME, before, isTaken, why: 'job' },
  });
  const now: Shown = { fileName: NAME, date: 'Dec 31, 2026' };
  const old: Shown = { fileName: 'Old.pdf', date: 'Sep 14, 2025' };
  it.each([
    ['another file was there', now, told(old), true],
    ['the same name, from another day', now, told({ ...now, date: 'Dec 2, 2026' }), true],
    ['the same name and day, and the page said it took it', now, told(now, true), true],
    ['the same name and day, and the page said nothing', now, told(now), false],
    ['the same upload in other words', now, told({ ...now, date: 'just now' }), false],
    ['nobody saw what was there before', now, told({ fileName: null, date: null }), false],
    ['it took it, and still shows the old one', old, told(old, true), false],
    ['an old date', { ...now, date: 'Dec 2, 2026' }, told(old, true), false],
    ['no date', { ...now, date: null }, told(old, true), false],
  ])('%s', (_, shown, asked, isProof) => expect(isProved(shown, asked, NOW)).toBe(isProof));
});

it('knows the profile from its address alone', () => {
  expect(isProfile('/mnjuser/profile')).toBe(true);
  expect(isProfile('/mnjuser/profile/')).toBe(true);
  expect(isProfile('/mnjuser/profiles')).toBe(false);
  expect(isProfile('/nlogin/login')).toBe(false);
});
