import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Fit, JobCard } from './JobCard';

const html = renderToStaticMarkup;

describe('JobCard', () => {
  it('keeps the reading order: job, company, place, pay, verdict, reason, actions', () => {
    const shown = html(
      <JobCard
        company="Lantern"
        companyNote="(lantern.example)"
        title={<a href="https://jobs.example/1">Product Lead</a>}
        detail="2d ago"
        place="Pune"
        kind="Contract for 3 months"
        pay={{ min: 4500000, max: 6000000, interval: 'year' }}
        fit={<Fit score={85} />}
        reasons={[<p key="a">Mentions 2 of your skills</p>]}
        actions={<button>Save</button>}
      />,
    );
    const at = [
      'Product Lead',
      '>Lantern<',
      '(lantern.example)',
      'Pune',
      'Contract for 3 months',
      '2d ago',
      '45 to 60 lakh',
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

  it('keeps the line of the pay on a card when there is none', () => {
    const shown = html(
      <JobCard
        company="A"
        title="B"
        pay={null}
        fit={<Fit score={64} />}
        reasons={[<p key="a">First</p>]}
      />,
    );
    const at = ['Pay not stated', 'Good fit', 'First'].map((text) => shown.indexOf(text));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(shown.match(/Pay not stated/g)).toHaveLength(1);
  });

  it('says it in the quiet line of a row, and puts the first reason where it would be', () => {
    const shown = html(
      <JobCard
        look="row"
        company="A"
        title="B"
        pay={null}
        fit={<Fit score={64} />}
        reasons={[<p key="a">First</p>, <p key="b">Second</p>]}
      />,
    );
    const at = ['Pay not stated', 'First', 'Good fit', 'Second'].map((text) => shown.indexOf(text));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it('gives the amount alone when the posting names no period', () => {
    const html = renderToStaticMarkup(
      <JobCard
        title="Product Manager"
        company="Olyv"
        place="Bengaluru"
        pay={{ min: 2_500_000, max: 3_000_000, currency: 'INR', interval: 'unstated' }}
      />,
    );
    expect(html).toContain('<b>₹25 to 30 lakh</b>');
    expect(html).not.toContain('period');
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

  it.each([85, 65, 40])('has the same word for %i when the post says little', (score) => {
    const fit = html(<Fit score={score} />);
    const shown = html(
      <JobCard company="A" title="B" pay={null} fit={<Fit score={score} />} note="Few details" />,
    );
    // The band of the number alone picks the word. What the post leaves out is said beside it.
    expect(shown).toContain(fit);
    expect(shown.replace(fit, '')).toContain('Few details');
  });
});
