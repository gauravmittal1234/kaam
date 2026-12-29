import { describe, expect, it } from 'vitest';
import { backedClaims, blocksOf, figureOf, headlineOf, ideaOf, openingOf } from './sent-text';

const RESUME = [
  'Asha Sample',
  'Senior Product Manager, payments · Bengaluru',
  '',
  'Summary',
  'Product manager with 6 years in payments and checkout for small businesses.',
  '',
  'Experience',
  'Senior Product Manager — Lantern Labs (fictional) · Jan 2022 to now',
  '• Cut checkout drop-off from 31% to 22% in two quarters.',
  '• Led a team of 6 across design and engineering.',
  '',
  'Skills',
  'Payments, SQL',
].join('\n');

describe('the figure beside the idea', () => {
  const claims = (...list: string[]) => list.map((claim) => ({ claim, line: claim }) as never);
  it('is one the candidate wrote, with its whole sentence', () => {
    const claim = 'At Lantern Labs I cut checkout drop-off from 31% to 22% in two quarters.';
    expect(figureOf(claims(claim))).toEqual({ figure: '31% to 22%', claim });
  });
  it('is not there when no claim has one', () => {
    expect(figureOf(claims('I coached product managers who now lead teams.'))).toBeNull();
    expect(figureOf([])).toBeNull();
  });
});

describe('the idea a candidate leads with', () => {
  it('is the title of the case study, or the subject of the email without one', () => {
    const emailSubject = 'One idea for your checkout';
    expect(ideaOf({ caseStudyTitle: 'Fix the third step first', emailSubject })).toBe(
      'Fix the third step first',
    );
    expect(ideaOf({ caseStudyTitle: null, emailSubject })).toBe(emailSubject);
    expect(ideaOf({ caseStudyTitle: '  ', emailSubject })).toBe(emailSubject);
  });

  it('is followed by the sentence the case study opens with, word for word', () => {
    expect(
      openingOf('What I noticed\n\nMerchants drop off. Many do.\n\nWhat I would do\n\nTest it.'),
    ).toBe('Merchants drop off.');
    expect(openingOf('What I noticed\n\n• One\n• Two\n\nLast words.')).toBe('One');
    expect(openingOf('Only one line.')).toBe('Only one line.');
    expect(openingOf('')).toBeNull();
  });
});

describe('what a candidate sent, as it is shown', () => {
  it('finds the headings of a report and never one in a letter', () => {
    const report = 'What I noticed\n\nMerchants drop off.\n\nWhat I would do\n\nMeasure it.';
    expect(blocksOf(report, 'report').map((block) => block.kind)).toEqual([
      'heading',
      'paragraph',
      'heading',
      'paragraph',
    ]);
    expect(blocksOf('Hi Ravi,\n\nHello there.\n\nAsha Sample', 'letter')).toEqual([
      { kind: 'paragraph', text: 'Hi Ravi,' },
      { kind: 'paragraph', text: 'Hello there.' },
      { kind: 'paragraph', text: 'Asha Sample' },
    ]);
  });

  it('keeps every word of a resume', () => {
    const shown = blocksOf(RESUME, 'resume')
      .map((block) => (block.kind === 'list' ? block.items.join(' ') : block.text))
      .join(' ');
    const bare = (text: string) => text.replace(/[•\s]+/g, ' ').trim();
    expect(bare(shown)).toBe(bare(RESUME));
  });

  it('reads the line under the name, and nothing when the resume begins another way', () => {
    expect(headlineOf(RESUME, 'Asha Sample')).toBe('Senior Product Manager, payments · Bengaluru');
    expect(headlineOf(RESUME, 'Someone Else')).toBeNull();
    expect(headlineOf('Asha Sample\n\nSummary', 'Asha Sample')).toBeNull();
    expect(headlineOf('', 'Asha Sample')).toBeNull();
  });
});

describe('claims with evidence', () => {
  const sent = {
    emailBody:
      'Hi Ravi,\n\nI am a product manager with 6 years in payments and checkout for small businesses. At Lantern Labs I cut checkout drop-off from 31% to 22% in two quarters.\n\nCould we speak next week?',
    caseStudyBody: 'What I noticed\n\nThis role runs pricing. I once climbed a mountain.',
    resumeBody: RESUME,
  };

  it('quotes the sentence and the line of the resume that backs it', () => {
    expect(backedClaims(sent)).toEqual(
      expect.arrayContaining([
        {
          claim: 'At Lantern Labs I cut checkout drop-off from 31% to 22% in two quarters.',
          evidence: 'Cut checkout drop-off from 31% to 22% in two quarters.',
          where: 'Senior Product Manager, Lantern Labs (fictional) · Jan 2022 to now',
        },
        expect.objectContaining({ where: null }),
      ]),
    );
  });

  it('leaves out what the resume does not say, and only ever quotes', () => {
    const claims = backedClaims(sent);
    expect(claims).toHaveLength(2);
    for (const { claim, evidence } of claims) {
      expect(sent.emailBody).toContain(claim);
      expect(RESUME).toContain(evidence);
    }
    expect(backedClaims({ ...sent, resumeBody: 'Something else entirely.' })).toEqual([]);
  });

  it('does not call a changed figure the same thing', () => {
    const inflated = {
      ...sent,
      emailBody: 'I cut checkout drop-off from 90% to 1% in two quarters.',
    };
    expect(backedClaims(inflated)).toEqual([]);
  });
});

describe('a case study with parts', () => {
  const body = [
    '## In short\nProblem: Shops may wait for money.\nProposal: I would show the day it arrives.',
    '## Why me\nDone before: At Lantern Labs, I cut checkout drop-off from 31% to 22% in two quarters.',
  ].join('\n\n');
  it('opens with the problem, and its claims are read without the names of the lines', () => {
    expect(openingOf(body)).toBe('Shops may wait for money.');
    const [first] = backedClaims({
      emailBody: 'Hello,',
      caseStudyBody: body,
      resumeBody:
        'Asha\n\nExperience\nPM — Lantern Labs · 2021 to now\n• Cut checkout drop-off from 31% to 22% in two quarters.',
    });
    expect(first?.claim).toBe(
      'At Lantern Labs, I cut checkout drop-off from 31% to 22% in two quarters.',
    );
  });
});
