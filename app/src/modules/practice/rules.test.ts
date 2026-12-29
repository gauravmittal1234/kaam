import { describe, expect, it } from 'vitest';
import { ROLE_TYPES } from '@/modules/funnel/rates';
import { bankFor, PLAN } from './bank';
import { choose, fromBank } from './choose';
import { fillersIn, followUpFor, measure } from './measure';
import { nextPractice, shapeOf } from './shape';
import { KINDS, type PracticeAnswer } from './types';

const answer = (extra: Partial<PracticeAnswer>): PracticeAnswer => ({
  id: 1,
  position: 1,
  isFollowUp: false,
  question: 'q',
  kind: 'cv',
  key: 'k',
  notes: [],
  status: 'answered',
  body: '',
  isSpoken: false,
  seconds: null,
  isCorrected: false,
  review: null,
  ...extra,
});
const words = (count: number) => Array.from({ length: count }, () => 'word').join(' ');

describe('what is counted', () => {
  it('finds filler words, and leaves real uses of the same words alone', () => {
    expect(fillersIn('Um, so basically I was, like, um, sort of lost.')).toMatchObject({
      total: 5,
      words: [{ word: 'um', count: 2 }, {}, {}, {}],
    });
    expect(fillersIn('I like maps. You know how it works. The result I meant.').total).toBe(0);
  });

  it('measures length and pace of a spoken answer, and only length of a typed one', () => {
    expect(measure(answer({ body: words(140), isSpoken: true, seconds: 60 }))).toMatchObject({
      pace: 140,
      paceIs: 'easy',
      length: 'good',
    });
    expect(measure(answer({ body: words(400), isSpoken: true, seconds: 125 }))).toMatchObject({
      paceIs: 'fast',
      length: 'long',
    });
    expect(measure(answer({ body: words(20) }))).toMatchObject({
      pace: null,
      fillers: null,
      length: 'short',
    });
  });

  it('asks for what is missing, and nothing when it is all there', () => {
    const ask = (text: string, kind: 'cv' | 'role' | 'logistics' = 'cv') =>
      followUpFor({ kind, text });
    expect(ask('I fixed the store and it was fine')).toMatch(/little more/);
    expect(ask('Sixty days', 'logistics')).toBeNull();
    const team = `We planned it, we built it and we shipped it to our users. ${words(30)}`;
    expect(ask(team)).toMatch(/your own part/);
    expect(ask(`I called every one of them. ${words(30)}`)).toMatch(/What changed/);
    expect(ask(`I called every one and sales grew 20%. ${words(30)}`)).toBeNull();
  });
});

describe('the questions', () => {
  it('has enough of the planned kinds for every type of role', () => {
    for (const type of [...ROLE_TYPES, null]) {
      const bank = bankFor(type);
      expect(new Set(bank.map(({ key }) => key)).size).toBe(bank.length);
      for (const kind of KINDS) {
        const asked = bank.map((question) => fromBank(question, null));
        const chosen = choose(asked, { kind, count: 8, seen: new Map() });
        expect(new Set(chosen.map(({ key }) => key)).size).toBe(8);
        for (const each of chosen) expect(PLAN[kind]).toContain(each.kind);
      }
    }
  });

  it('puts questions not asked before first', () => {
    const asked = bankFor('product').map((question) => fromBank(question, null));
    const once = choose(asked, { kind: 'skills', count: 3, seen: new Map() });
    const again = choose(asked, {
      kind: 'skills',
      count: 3,
      seen: new Map(once.map(({ key }) => [key, 1])),
    });
    expect(again.filter(({ key }) => once.some((each) => each.key === key))).toHaveLength(0);
  });
});

describe('the shape', () => {
  const review = {
    answered: 'yes' as const,
    example: 'I did',
    result: '',
    worked: 'w',
    change: 'c',
    stronger: [],
    isOld: false,
  };
  it('is a count of answers, and names the weakest next', () => {
    const rows = shapeOf({
      answers: [answer({ review, body: words(200) }), answer({ review, body: words(200) })],
    });
    expect(rows.find((row) => row.quality === 'result')).toMatchObject({
      good: 0,
      of: 2,
      words: 'Not yet',
    });
    expect(rows.find((row) => row.quality === 'flow')?.words).toBe('Not measured');
    expect(nextPractice(rows, 'mixed').quality).toBe('result');
  });
});
