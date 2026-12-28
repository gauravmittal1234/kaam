import { describe, expect, it } from 'vitest';
import { cleanDraft, findSaid } from './clean';
import type { AiSpoken } from './types';

const ANSWERS = {
  now: 'Main abhi Lotus Foods mein store manager hoon, Pune mein, since June 2021.',
  better: 'Billing ka time 12 minute se 5 minute kiya. Staff ko train kiya.',
  before: 'Pehle Bluebird Retail mein cashier tha, 2018 to 2021.',
  tools: 'Excel aur Tally, every week.',
  next: 'I want an area manager job in Pune.',
};
const NONE: AiSpoken = {
  headline: null,
  location: null,
  next: null,
  jobs: [],
  loose: [],
  studies: [],
  skills: [],
};
const JOB: AiSpoken['jobs'][number] = {
  company: 'Lotus Foods',
  title: 'Store Manager',
  location: 'Pune',
  startYear: 2021,
  startMonth: 6,
  endYear: null,
  endMonth: null,
  isCurrent: true,
  source: 'Lotus Foods mein store manager hoon',
  lines: [],
};

describe('findSaid', () => {
  it('gives back the words of the answer, not the copy the AI made', () => {
    expect(findSaid('billing ka time, 12 minute se 5 minute KIYA', ANSWERS)).toEqual({
      question: 'better',
      quote: 'Billing ka time 12 minute se 5 minute kiya',
    });
  });
  it('takes the place where the words stand in order', () => {
    const answers = { better: 'Time kam kiya. Naye staff ko train kiya. Phir gaya.' };
    expect(findSaid('Naye staff ko train kiya', answers)?.quote).toBe('Naye staff ko train kiya');
  });
  it('allows a slip and refuses something else', () => {
    expect(findSaid('Billing ka time 12 minutes se 5 minute kiya', ANSWERS)?.question).toBe(
      'better',
    );
    expect(findSaid('Reduced billing time from 12 to 5', ANSWERS)).toBeNull();
    expect(findSaid('  ', ANSWERS)).toBeNull();
  });
});

describe('cleanDraft', () => {
  it('keeps a job with its lines, each beside the words said', () => {
    const draft = cleanDraft(
      {
        ...NONE,
        jobs: [
          {
            ...JOB,
            lines: [
              {
                text: 'cut billing time from 12 to 5 minutes',
                source: 'Billing ka time 12 minute se 5 minute kiya',
              },
            ],
          },
        ],
        skills: [
          { name: 'Excel', source: 'Excel aur Tally' },
          { name: 'excel', source: 'Excel aur Tally' },
        ],
      },
      ANSWERS,
    );
    expect(draft?.jobs[0]).toMatchObject({
      company: 'Lotus Foods',
      startYear: 2021,
      startMonth: 6,
      isCurrent: true,
      lines: [{ text: 'Cut billing time from 12 to 5 minutes', isOwnWords: false }],
    });
    expect(draft?.skills).toHaveLength(1);
  });

  it('puts the words said in place of a line with a number nobody said', () => {
    const draft = cleanDraft(
      {
        ...NONE,
        loose: [
          {
            text: 'Cut billing time by 58%',
            source: 'Billing ka time 12 minute se 5 minute kiya',
          },
        ],
      },
      ANSWERS,
    );
    expect(draft?.loose).toMatchObject([
      { text: 'Billing ka time 12 minute se 5 minute kiya', isOwnWords: true },
    ]);
  });

  it('drops what was not said: lines, companies, years and months', () => {
    const draft = cleanDraft(
      {
        ...NONE,
        jobs: [
          {
            ...JOB,
            company: 'Reliance',
            startYear: 2019,
            startMonth: 3,
            lines: [{ text: 'Won an award', source: 'I won the best manager award' }],
          },
        ],
      },
      ANSWERS,
    );
    expect(draft?.jobs[0]).toMatchObject({
      company: null,
      title: 'Store Manager',
      startYear: null,
      startMonth: null,
      lines: [],
    });
  });

  it('keeps the lines of a job nobody named, without the job', () => {
    const draft = cleanDraft(
      {
        ...NONE,
        jobs: [
          {
            ...JOB,
            company: null,
            title: null,
            lines: [{ text: 'Trained the staff', source: 'Staff ko train kiya' }],
          },
        ],
      },
      ANSWERS,
    );
    expect(draft?.jobs).toEqual([]);
    expect(draft?.loose[0]?.text).toBe('Trained the staff');
  });

  it('gives nothing when nothing is left', () => {
    expect(cleanDraft(NONE, ANSWERS)).toBeNull();
  });
});
