import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Fit, JobCard, JobFacts } from './JobCard';

const html = renderToStaticMarkup;

describe('JobCard', () => {
  it('keeps the reading order: job, company, facts, fit, reasons, actions', () => {
    const shown = html(
      <JobCard
        company="Lantern"
        companyNote="(lantern.example)"
        title={<a href="https://jobs.example/1">Product Lead</a>}
        detail="2d ago"
        facts={<JobFacts pay={null} place="Pune" kind="Contract for 3 months" />}
        fit={<Fit score={85} />}
        reasons="Mentions 2 of your skills"
        actions={<button>Save</button>}
      />,
    );
    const at = [
      'Product Lead',
      '>Lantern<',
      '(lantern.example)',
      '2d ago',
      'Pay not stated',
      'Pune',
      'Contract for 3 months',
      '>85<',
      'Mentions 2',
      'Save',
    ].map((text) => shown.indexOf(text));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(shown).toMatch(/<h2[^>]*><a href="https:\/\/jobs\.example\/1">/);
    // The security policy blocks inline styles.
    expect(shown).not.toContain('style=');
  });

  it('is not a heading when it is a mention inside something else', () => {
    const shown = html(<JobCard as="div" look="inset" level={null} company="A" title="B" />);
    expect(shown).not.toMatch(/<h\d/);
  });
});

describe('Fit', () => {
  it.each([
    [100, 'Strong fit'],
    [80, 'Strong fit'],
    [79, 'Good fit'],
    [60, 'Good fit'],
    [59, 'Partial fit'],
  ])('says what %i means in words', (score, word) => {
    const shown = html(<Fit score={score} />);
    expect(shown).toContain(word);
    expect(shown.replace(/<[^>]+>/g, '')).toContain(`Fit score ${score} of 100`);
  });
});
