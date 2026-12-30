import { describe, expect, it } from 'vitest';
import { factCounts, factsText } from './format';
import type { ClaimView } from './types';

let number = 0;
const claim = (over: Partial<ClaimView>): ClaimView => ({
  number: ++number,
  doc: 'email',
  sentence: 's',
  claim: 'c',
  status: 'supported',
  sourceKind: 'profile',
  sourceLabel: 'Your confirmed profile',
  sourceUrl: null,
  sourceFetchedAt: null,
  quote: 'Led a team of 6',
  checkedBy: 'ai',
  ...over,
});
const page = (quote: string, sourceUrl = 'https://zeta.example/') =>
  claim({ sourceKind: 'web_page', sourceUrl, quote });

describe('facts behind the claims', () => {
  it('counts a fact once, however many sentences and documents repeat it', () => {
    const claims = [
      claim({}),
      claim({ doc: 'resume', quote: 'led a team of 6.' }),
      claim({ doc: 'case_study', quote: 'Led a team of 6 across design and engineering.' }),
      claim({ quote: 'Led a team of 60' }),
      page('More than 12,000 merchants'),
      page('12,000 merchants'),
      page('More than 12,000 merchants', 'https://zeta.example/about'),
      claim({ sourceKind: 'job_post', quote: 'You will own checkout' }),
    ];
    expect(factCounts(claims)).toEqual({ aboutYou: 2, aboutCompany: 3 });
    expect(factsText(claims, 'Zeta')).toBe(
      '2 facts about you, each from your profile. 3 about Zeta, each with a source.',
    );
  });

  it('leaves out what is not backed', () => {
    const claims = [
      claim({ status: 'not_supported' }),
      claim({ status: 'no_evidence', quote: null }),
    ];
    expect(factCounts(claims)).toEqual({ aboutYou: 0, aboutCompany: 0 });
    expect(factsText(claims, 'Zeta')).toBe('No fact was found to back yet.');
  });

  it('says one fact as one', () => {
    expect(factsText([claim({})], 'Zeta')).toBe('1 fact about you, from your profile.');
    expect(factsText([page('12,000 merchants')], 'Zeta')).toBe('1 fact about Zeta, with a source.');
  });
});
