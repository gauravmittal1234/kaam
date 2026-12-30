import { describe, expect, it } from 'vitest';
import { askedByRule, asksOf, yearsIn } from './asks';
import { answerOf, countLine, largest, moreWork, workSoFar } from './build';
import type { OwnPlace } from './lines';
import type { Answer, FitPage } from './types';
import { bestOf, keepVerified, numberedLines, occursIn, type AiAnswer } from './verify';

const none = { org: null, dates: null, link: null, months: null };
const PLACES: OwnPlace[] = [
  {
    ...none,
    id: 'j:a',
    kind: 'job',
    title: 'Backend Engineer',
    org: 'Fernway',
    dates: 'Jan 2021 to Dec 2023',
    months: { from: 2021 * 12, to: 2023 * 12 + 11 },
    lines: [
      { id: 'j:a.1', text: 'Built the retry layer for card payments in Go.' },
      { id: 'j:a.2', text: 'Moved 26 services to Kubernetes.' },
    ],
  },
  {
    ...none,
    id: 's:all',
    kind: 'skills',
    title: 'Skills',
    lines: [{ id: 's:redis', text: 'Redis' }],
  },
];
const POSTING = [
  'What we look for:',
  '• 8+ years building backend systems',
  '• Go in production',
  '• Kafka in production',
  '• Running services on Kubernetes',
  'Nice to have:',
  '• Redis',
  'Benefits:',
  '• Health insurance and ₹40 lakhs',
].join('\n');
const { ids } = numberedLines(PLACES);
const say = (
  ask: string,
  lines: number[],
  fit: 'full' | 'part' | 'none' = 'full',
  must = true,
) => ({
  ask,
  must,
  lines,
  fit,
});
const keep = (...asks: AiAnswer['asks']) => keepVerified({ asks }, POSTING, PLACES, ids);

describe('checking what the AI answers', () => {
  it('numbers every line once', () => {
    expect(ids).toEqual(['j:a', 'j:a.1', 'j:a.2', 's:redis']);
  });

  it('drops a phrase the posting does not have, whole words only', () => {
    expect(occursIn('go in  PRODUCTION', POSTING)).toBe(true);
    expect(occursIn('Go in product', POSTING)).toBe(false);
    expect(occursIn('', POSTING)).toBe(false);
    expect(keep(say('Rust in production', [2]), say('Go in production', [2]))).toMatchObject([
      { text: 'Go in production', answer: 'proven', proofs: ['j:a.1'] },
    ]);
  });

  it('drops a number that is no line of theirs, and is left with a gap', () => {
    expect(keep(say('Go in production', [0, 99, -1]))).toMatchObject([
      { answer: 'gap', proofs: [] },
    ]);
  });

  it('does not take "full" for a tool nobody named, or for years not worked', () => {
    expect(
      keep(say('Kafka in production', [2]), say('8+ years building backend systems', [1])).map(
        ({ answer }) => answer,
      ),
    ).toEqual(['partly', 'partly']);
  });

  it('says a thing once, must-haves first', () => {
    expect(
      keep(say('Redis', [4], 'part', false), say('Go in production', [2]), say('Go', [2])).map(
        ({ text }) => text,
      ),
    ).toEqual(['Go in production', 'Redis']);
  });

  it('falls back on the rules when too little holds up', () => {
    const verified = keep(say('Go in production', [2]));
    expect(bestOf(verified, POSTING, PLACES).length).toBeGreaterThan(3);
  });
});

describe('without AI', () => {
  it('reads what is asked for, and never benefits or pay', () => {
    const asks = asksOf(POSTING);
    expect(asks.map(({ text }) => text).join(' ')).not.toMatch(/insurance|lakhs/);
    expect(asks.at(-1)).toEqual({ text: 'Redis', isMust: false });
    expect(yearsIn('3 to 5 years')).toBe(3);
    expect(yearsIn('a fast team')).toBeNull();
  });

  it('pairs a named tool with the line that names it, and leaves the rest as gaps', () => {
    const answers = Object.fromEntries(
      askedByRule(POSTING, PLACES).map(({ text, answer, proofs }) => [text, [answer, ...proofs]]),
    );
    expect(answers['Running services on Kubernetes']).toEqual(['proven', 'j:a.2']);
    expect(answers['Kafka in production']).toEqual(['gap']);
    expect(answers['Redis']).toEqual(['partly', 's:redis']);
    expect(answers['8+ years building backend systems']?.[0]).toBe('partly');
  });
});

describe('what the page says', () => {
  const page = (...answers: Answer[]): FitPage => ({
    name: 'A',
    headline: null,
    roleTitle: 'R',
    companyName: 'C',
    contact: [],
    isShort: false,
    asks: answers.map((answer, line) => ({
      text: `ask ${line}`,
      isMust: true,
      answer,
      note: '',
      proofs: answer === 'gap' ? [] : [{ text: `did ${line}`, where: null, place: 0, line }],
    })),
    places: [
      { kind: 'job', title: 'T', org: null, dates: null, link: null, lines: ['did 0', 'made 7'] },
    ],
  });

  it('counts in words, never as a percentage', () => {
    expect(countLine(page('proven', 'partly', 'gap'))).toBe(
      '1 of the 3 things you ask for, with proof. 1 in part, 1 not yet.',
    );
    expect(countLine(page('gap', 'gap'))).toBe('None of the 2 things you ask for yet.');
    expect(countLine(page('proven', 'proven'))).toBe('All 2 things you ask for, with proof.');
  });

  it('calls a listed skill part of the way, and nothing at all a gap', () => {
    expect(answerOf('proven', [{ place: { kind: 'skills' } }], '')).toBe('partly');
    expect(answerOf('proven', [], 'Trust me')).toBe('gap');
  });

  it('shows at most three asks large, each answered in full by a line of the work', () => {
    const asks = (...answers: Answer[]) => largest(page(...answers)).map(({ ask }) => ask);
    expect(asks('partly', 'proven', 'proven')).toEqual([1, 2]);
    expect(asks('proven', 'proven', 'gap', 'proven', 'proven')).toEqual([0, 1, 3]);
    expect(asks('gap')).toEqual([]);
  });

  it('never says a line twice: what is left of the work is what answered nothing', () => {
    expect(moreWork(page('proven')).map(({ lines }) => lines)).toEqual([['made 7']]);
    expect(moreWork(page('proven', 'proven'))).toEqual([]);
    expect(moreWork(page('gap'), ['did 0', 'made 7'])).toEqual([]);
  });

  it('opens with plain work when nothing is answered', () => {
    expect(workSoFar(page('gap'))).toEqual([
      { text: 'did 0', where: 'T' },
      { text: 'made 7', where: 'T' },
    ]);
  });
});
