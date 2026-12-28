import { expect, it } from 'vitest';
import {
  countChoices,
  keepRest,
  knownAlready,
  sameThere,
  startChoices,
  toConfirmed,
  type Known,
} from './choices';
import { confirmedSchema, type SpokenDraft } from './types';

const said = { question: 'now' as const, quote: 'my words' };
const line = (text: string) => ({ text, said, isOwnWords: false });
const JOB: SpokenDraft['jobs'][number] = {
  company: 'Lotus Foods',
  title: 'Store Manager',
  location: null,
  startYear: 2021,
  startMonth: 6,
  endYear: null,
  endMonth: null,
  isCurrent: true,
  said,
  lines: [line('Trained the staff'), line('Cut waste')],
};
const DRAFT: SpokenDraft = {
  headline: { text: 'Store Manager', said },
  location: { text: 'Pune', said },
  next: { text: 'Looking for an area job.', said },
  jobs: [JOB],
  loose: [line('Won a customer back')],
  studies: [],
  skills: [
    { name: 'Excel', said },
    { name: 'Tally', said },
  ],
};
const KNOWN: Known = {
  seenAt: '2026-12-29T00:00:00.000Z',
  headline: 'Head of store',
  location: null,
  jobs: [
    {
      id: 100,
      company: 'Lotus Foods Pvt Ltd',
      title: 'Store manager',
      lines: ['Trained the staff.'],
      isCurrent: true,
    },
  ],
  schools: [],
  skills: ['excel'],
};
const confirmed = (outcome: ReturnType<typeof toConfirmed>) => {
  if (!outcome.ok) throw new Error(outcome.error);
  return confirmedSchema.parse(outcome.confirmed);
};

it('adds nothing that was not kept', () => {
  const choices = startChoices(DRAFT, null, 'Asha');
  expect(countChoices(choices)).toEqual({ kept: 0, open: 9, homeless: 1 });
  expect(confirmed(toConfirmed(choices, null))).toMatchObject({
    headline: null,
    next: null,
    jobs: [],
    skills: [],
  });
});

it('keeps the rest at one press, but not a line that has no job yet', () => {
  const choices = keepRest(startChoices(DRAFT, null, 'Asha'));
  expect(choices.loose[0]?.verdict).toBeNull();
  expect(countChoices(choices)).toEqual({ kept: 8, open: 1, homeless: 1 });
  expect(confirmed(toConfirmed(choices, null)).jobs).toMatchObject([
    { into: null, company: 'Lotus Foods', lines: ['Trained the staff', 'Cut waste'] },
  ]);
});

it('asks for the job of a line, and for what a new job lacks', () => {
  const choices = startChoices({ ...DRAFT, jobs: [{ ...JOB, company: null }] }, null, 'Asha');
  choices.loose[0]!.verdict = true;
  expect(toConfirmed(choices, null)).toMatchObject({ ok: false, target: 'loose-0-goes' });
  choices.loose[0]!.goes = 'job-0';
  expect(toConfirmed(choices, null)).toMatchObject({ ok: false, target: 'job-0-company' });
  choices.jobs[0]!.company = 'Lotus';
  expect(confirmed(toConfirmed(choices, null)).jobs[0]?.lines).toEqual(['Won a customer back']);
});

it('makes a place for lines when no job was named at all', () => {
  const choices = startChoices({ ...DRAFT, jobs: [] }, null, 'Asha');
  expect(choices.loose).toEqual([]);
  expect(choices.jobs).toMatchObject([{ id: 'job-new', said: null, lines: [{ id: 'loose-0' }] }]);
});

it('offers only what is new against the profile, and puts lines under the job that is there', () => {
  const choices = startChoices(DRAFT, KNOWN, 'Asha');
  expect(choices.about.map((it) => it.id)).toEqual(['location', 'next']);
  expect(choices.jobs[0]?.into).toBe(100);
  expect(choices.skills.map((it) => it.name)).toEqual(['Tally']);
  expect(knownAlready(DRAFT, KNOWN)).toEqual(['Excel']);
  expect(sameThere('Trained the staff', 100, KNOWN)).toBe('Trained the staff.');
  expect(sameThere('Cut waste', 100, KNOWN)).toBeNull();
  choices.jobs[0]!.lines[1]!.verdict = true;
  choices.loose[0]!.verdict = true;
  choices.loose[0]!.goes = 'exp-100';
  expect(confirmed(toConfirmed(choices, KNOWN))).toMatchObject({
    seenAt: KNOWN.seenAt,
    jobs: [{ into: 100, lines: ['Cut waste', 'Won a customer back'] }],
  });
});

it('needs a name for a first profile, and real years', () => {
  expect(toConfirmed(startChoices(DRAFT, null, ' '), null)).toMatchObject({ target: 'tell-name' });
  const choices = startChoices(DRAFT, null, 'Asha');
  choices.jobs[0]!.verdict = true;
  choices.jobs[0]!.startYear = '20';
  expect(toConfirmed(choices, null)).toMatchObject({ target: 'job-0-start' });
});
