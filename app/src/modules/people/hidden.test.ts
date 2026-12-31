import { describe, expect, it } from 'vitest';
import type { ConfirmedProfile, Preferences } from '@/modules/profile';
import { cardOf, plainSkills, plainTitle } from './card';
import { fitOf } from './fit';
import { isHiddenFrom, mayBeSameCompany, type LookingCompany } from './hidden';

const TIDEWATER: LookingCompany = {
  id: 1,
  name: 'Tidewater Pay (fictional)',
  domains: ['tidewater.example', 'tidewater-pay.co.in'],
};
const nobody = { email: 'a@gmail.com', employers: [], blocked: [] };
const at = (employer: string) => isHiddenFrom({ ...nobody, employers: [employer] }, TIDEWATER);

describe('one company under many names', () => {
  it.each([
    'Tidewater Pay',
    'TIDEWATER PAY PVT. LTD.',
    'Tidewater',
    'Tide Water Pay',
    'Tidewater Technologies India Private Limited',
    'TidewaterPay',
    'Lantern Labs (acquired by Tidewater Pay)',
    'tidewater.example',
    'https://www.tidewater.example/careers',
    'Tidewater, payments',
  ])('hides somebody who works at “%s”', (name) => expect(at(name)).toBe(true));

  it.each(['Lantern Labs', 'Watertide', 'Pay', 'Tide', 'Harbourline Technologies', '', '!!'])(
    'does not take “%s” for it',
    (name) => expect(at(name)).toBe(false),
  );

  it('does not call two firms one for the words every firm uses', () => {
    expect(mayBeSameCompany('Bright Technologies', 'Harbour Technologies')).toBe(false);
    expect(mayBeSameCompany('Go', 'Go Digit')).toBe(false);
  });

  it('reads the address they sign in with, sub-domains and other domains too', () => {
    const by = (email: string) => isHiddenFrom({ ...nobody, email }, TIDEWATER);
    expect(by('asha@tidewater.example')).toBe(true);
    expect(by('asha@MAIL.eu.tidewater.example')).toBe(true);
    expect(by('asha@tidewater-pay.co.in')).toBe(true);
    expect(by('asha@nottidewater.example')).toBe(false);
    // A shared mailbox says nothing about an employer.
    expect(
      isHiddenFrom({ ...nobody, email: 'a@gmail.com' }, { ...TIDEWATER, domains: ['gmail.com'] }),
    ).toBe(false);
  });

  it('hides from a blocked company by name, by site and by the company itself', () => {
    const block = (name: string, more = {}) =>
      isHiddenFrom(
        { ...nobody, blocked: [{ companyId: null, name, domain: null, ...more }] },
        TIDEWATER,
      );
    expect(block('Tidewater')).toBe(true);
    expect(block('Other', { domain: 'jobs.tidewater.example' })).toBe(true);
    expect(block('Renamed since', { companyId: 1 })).toBe(true);
    expect(block('Harbourline', { companyId: 2 })).toBe(false);
  });
});

const NOW = new Date('2026-12-29T10:00:00Z');
const PROFILE = {
  fullName: 'Asha Verma',
  headline: 'PM at Lantern who built Glowworm',
  location: 'HSR Layout, Bangalore',
  summary: 'Write to me: asha@verma.example, +91 98765 43210',
  experience: [
    {
      company: 'Lantern Labs',
      title: 'Senior Product Manager, Glowworm at Lantern Labs',
      startYear: 2022,
      startMonth: 1,
      endYear: null,
      endMonth: null,
      isCurrent: true,
      highlights: [{ text: 'Cut Glowworm drop-off' }],
    },
    {
      company: 'Paperboat Systems',
      title: 'Product Analyst',
      startYear: 2018,
      startMonth: 7,
      endYear: 2021,
      endMonth: 12,
      isCurrent: false,
      highlights: [],
    },
  ],
  education: [{ institution: 'Narmada Institute' }],
  skills: [
    'SQL',
    'Pricing',
    'Lantern dashboards',
    'Paperboat Systems CRM',
    'Narmada Institute alumni work',
    'asha.verma.example',
    'Verma method',
    'call 9876543210',
    'Machine learning',
  ].map((name) => ({ name })),
} as unknown as ConfirmedProfile;
const PREFERENCES = {
  locations: ['Pune', 'Bengaluru', 'Atlantis'],
  isOpenToRemote: true,
  engagements: ['full_time'],
  noticePeriodDays: 30,
} as unknown as Preferences;

describe('the card a hiring team sees', () => {
  const card = cardOf(PROFILE, PREFERENCES, { isNoticeShown: false, now: NOW });

  it('says what they do and not who they are', () => {
    expect(card).toEqual({
      title: 'Senior Product Manager',
      family: 'product',
      families: ['product', 'data'],
      level: 3,
      years: 8,
      city: 'Bengaluru',
      places: ['Pune'],
      isOpenToRemote: true,
      engagements: ['full_time'],
      noticeDays: null,
      skills: ['SQL', 'Pricing', 'Machine learning'],
      jobs: [
        { title: 'Senior Product Manager', isNow: true, years: 5 },
        { title: 'Product Analyst', isNow: false, years: 3 },
      ],
    });
  });

  it('has no word of the name, the employers, the school or a contact in it', () => {
    expect(JSON.stringify(card)).not.toMatch(
      /asha|verma|lantern|glowworm|paperboat|narmada|hsr|@|\d{5}/i,
    );
  });

  it('gives the notice period only when they share it', () => {
    expect(cardOf(PROFILE, PREFERENCES, { isNoticeShown: true, now: NOW }).noticeDays).toBe(30);
  });

  it('rebuilds a title from words any firm uses', () => {
    expect(plainTitle('Head of Zebracorn Capital', ['Zebracorn'])).not.toMatch(/zebracorn/i);
    expect(plainTitle('Zebracorn Growth Lead', [])).toBe('Growth Lead');
    expect(plainTitle('SDE-2 | Kestrel team', ['Kestrel Ltd'])).toBe('SDE');
    expect(plainTitle('Chief Happiness Wizard', [])).not.toMatch(/wizard|happiness/i);
  });

  it('keeps an ordinary skill that only sounds like a firm', () => {
    const who = { fullName: 'R', employers: ['Data Labs', 'Product Co'], schools: [] };
    expect(plainSkills(['Data analysis', 'Product sense'], who)).toEqual([
      'Data analysis',
      'Product sense',
    ]);
  });
});

it('says that somebody lives abroad, by the city or the country only', () => {
  const at = (location: string) =>
    cardOf({ ...PROFILE, location }, PREFERENCES, { isNoticeShown: false, now: NOW }).city;
  expect(at('Dubai')).toBe('Dubai, United Arab Emirates');
  expect(at('12 Elm Street, Smallham, United Kingdom')).toBe('United Kingdom');
  expect(at('Hosur')).toBe('Tamil Nadu');
});

it('says what fits and what does not, in facts', () => {
  const card = cardOf(PROFILE, PREFERENCES, { isNoticeShown: false, now: NOW });
  const fit = fitOf(card, {
    title: 'Senior Product Manager, Checkout',
    workMode: 'hybrid',
    places: ['Mumbai'],
    skills: ['SQL', 'Payments', 'Pricing'],
    experienceMinYears: 4,
    experienceMaxYears: 7,
    engagement: 'full_time',
  });
  expect(fit.lines.map(({ topic, answer }) => [topic, answer])).toEqual([
    ['work', 'yes'],
    ['skills', 'yes'],
    ['years', 'no'],
    ['level', 'yes'],
    ['place', 'no'],
    ['kind', 'yes'],
  ]);
  expect(fit.lines[1]?.text).toBe('Has 2 of the 3 skills you ask for: SQL and Pricing');
  expect(fit.lines[2]?.text).toBe('8 years of work. You ask for 4 to 7');
});
