import { describe, expect, it } from 'vitest';
import {
  containsQuote,
  documentUnits,
  joinParagraphs,
  paragraphsOf,
  removeSentences,
  sentencesOf,
} from './text';

describe('sentencesOf', () => {
  it('splits a paragraph into sentences and keeps their text exactly', () => {
    expect(
      sentencesOf('I ran checkout at Lantern. We cut drop-off from 31% to 22%! Why? It worked.'),
    ).toEqual([
      'I ran checkout at Lantern.',
      'We cut drop-off from 31% to 22%!',
      'Why?',
      'It worked.',
    ]);
  });

  it('does not split inside a number or a lower-case continuation', () => {
    expect(sentencesOf('Revenue grew 2.5 times in v2.0 of the app, e.g. this stays.')).toEqual([
      'Revenue grew 2.5 times in v2.0 of the app, e.g. this stays.',
    ]);
  });
});

describe('paragraphs', () => {
  it('reads blank-line and single-line breaks as paragraphs and writes them back the same way', () => {
    const body = 'Hello,\n\nFirst one. Second one.\nThird.\n\n\nAsha';
    expect(paragraphsOf(body)).toEqual(['Hello,', 'First one. Second one.', 'Third.', 'Asha']);
    expect(joinParagraphs(paragraphsOf(body))).toBe(
      'Hello,\n\nFirst one. Second one.\n\nThird.\n\nAsha',
    );
  });
});

describe('documentUnits', () => {
  it('lists the title first, then every sentence, for an email or a case study', () => {
    expect(documentUnits('email', { title: 'An idea', body: 'Hello,\n\nOne. Two.' })).toEqual([
      'An idea',
      'Hello,',
      'One.',
      'Two.',
    ]);
  });

  it('treats each line of a resume as one unit', () => {
    expect(
      documentUnits('resume', { title: null, body: 'Asha\n\n• Did a thing. And more.' }),
    ).toEqual(['Asha', '• Did a thing. And more.']);
  });
});

describe('removeSentences', () => {
  it('takes out exactly the named sentences and drops a paragraph left empty', () => {
    const body = 'Hello,\n\nKeep this. Drop this.\n\nDrop this too.\n\nAsha';
    expect(removeSentences('email', body, ['Drop this.', 'Drop this too.'])).toBe(
      'Hello,\n\nKeep this.\n\nAsha',
    );
  });

  it('drops a case study heading when everything under it went, and no other heading', () => {
    const body = 'Noticed\n\nA fact.\n\nRisks\n\nA guess. Another.\n\nNext\n\nA plan.';
    expect(removeSentences('case_study', body, ['A guess.', 'Another.'])).toBe(
      'Noticed\n\nA fact.\n\nNext\n\nA plan.',
    );
    expect(removeSentences('case_study', body, ['A plan.'])).toBe(
      'Noticed\n\nA fact.\n\nRisks\n\nA guess. Another.',
    );
    expect(removeSentences('case_study', body, ['Another.'])).toBe(
      'Noticed\n\nA fact.\n\nRisks\n\nA guess.\n\nNext\n\nA plan.',
    );
  });

  it('removes whole lines from a resume', () => {
    expect(removeSentences('resume', 'A\n• one\n• two', ['• one'])).toBe('A\n• two');
  });
});

describe('containsQuote', () => {
  const source = 'Cut checkout drop-off from 31% to 22%\n  in two quarters. Led a “team” of 6.';

  it('finds a quote that is literally there, whatever the spacing, case or quote marks', () => {
    expect(containsQuote(source, 'cut checkout drop-off from 31% to 22% in two quarters')).toBe(
      true,
    );
    expect(containsQuote(source, 'Led a "team" of 6')).toBe(true);
  });

  it('does not find a paraphrase, a changed number or an empty quote', () => {
    expect(containsQuote(source, 'reduced checkout drop-off')).toBe(false);
    expect(containsQuote(source, 'from 31% to 12%')).toBe(false);
    expect(containsQuote(source, '  ')).toBe(false);
    expect(containsQuote(source, 'of')).toBe(false);
  });

  it('does not take a scrap as a quote, unless it is a whole item of a list', () => {
    expect(containsQuote(source, '22%')).toBe(false);
    expect(containsQuote(source, 'of 6')).toBe(false);
    expect(containsQuote(source, 'drop-off')).toBe(false);
    expect(containsQuote(source, '31% to 22%')).toBe(true);
    const profile = 'Headline: Product lead\nSkills: SQL, Pricing, Payments';
    expect(containsQuote(profile, 'SQL')).toBe(true);
    expect(containsQuote(profile, 'Pricing')).toBe(true);
    expect(containsQuote(profile, 'Product lead')).toBe(true);
    expect(containsQuote(profile, 'Pric')).toBe(false);
    expect(containsQuote(profile, 'S')).toBe(false);
  });
});
