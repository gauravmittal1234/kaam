import { describe, expect, it } from 'vitest';
import { evidencePairs } from '@/modules/matching';
import { inFirstPerson, isDeed } from './deeds';
import { deedsOf, ideaFor, needsOf, openingOf, readingOf } from './idea';
import { linesOfText } from './resume/lines';
import { KNOWN_TERMS, termsFrom } from './terms';

const POSTING = `Own the checkout that small businesses use to take payments.
What you will do:
• Run pricing for new payment methods
• Work in SQL every week to see what merchants do
What we look for:
• Comfort with A/B testing
Nice to have:
• Figma and a love of design systems
About us:
• We process payroll for 4,000 companies`;
const RESUME = `Asha Sample
asha@example.test
Summary
Experienced product manager with SQL, looking for a role in pricing
Experience
Senior Product Manager, Lantern Labs
• Led pricing for 3 markets
• Ran 40 A/B tests a year with two analysts
• Managed payroll for 40 people
• Designed the design system in Figma
Education
Completed a project on fraud at Example College
Skills
SQL, Pricing, Teamwork, Metabase`;
const idea = (posting: string, resume: string) => ideaFor(posting, readingOf(linesOfText(resume)));

describe('what a job needs beside what a person did', () => {
  it('quotes both, strongest first, and starts the page from the first pair', () => {
    expect(idea(POSTING, RESUME)).toEqual({
      pairs: [
        {
          skill: 'pricing',
          shared: { need: 'pricing', yours: 'pricing' },
          need: 'Run pricing for new payment methods',
          yours: 'Led pricing for 3 markets',
        },
        {
          skill: 'A/B tests',
          shared: { need: 'A/B testing', yours: 'A/B tests' },
          need: 'Comfort with A/B testing',
          yours: 'Ran 40 A/B tests a year with two analysts',
        },
        {
          skill: 'SQL',
          shared: { need: 'SQL', yours: 'SQL' },
          need: 'Work in SQL every week to see what merchants do',
          yours: null,
        },
      ],
      opening: 'Your post says “Run pricing for new payment methods”. I led pricing for 3 markets.',
    });
  });

  it('counts a listed skill as one they have, never as something they did', () => {
    // SQL is in the summary and the skills, and nowhere in what they did.
    const lines = linesOfText(RESUME);
    expect(deedsOf(lines).join()).not.toMatch(/SQL|fraud|looking/);
    expect(idea('What you need:\n• Strong SQL', RESUME)).toEqual({
      pairs: [
        {
          skill: 'SQL',
          shared: { need: 'SQL', yours: 'SQL' },
          need: 'Strong SQL',
          yours: null,
        },
      ],
      opening: null,
    });
    // Wished for, studied, or a word that is on every resume: still nothing.
    expect(idea('What you need:\n• Know fraud well\n• Love for teamwork', RESUME).pairs).toEqual(
      [],
    );
  });

  it('agrees with the signed-in matcher on a short post with no headings', () => {
    const post = `Quillstack makes invoicing software for accountants. You will own billing and plans.
• Pricing and packaging for three plans
• Payments and refunds
• Roadmapping with a team of five engineers`;
    const skills = ['SQL', 'Pricing', 'Payments', 'Roadmapping'];
    const pasted = `Asha Sample\nExperience\nRan the pricing test that moved plans from 18% to 27%\nSkills\n${skills.join(', ')}`;
    const { pairs } = idea(post, pasted);
    expect(pairs.map(({ need, yours }) => [need, yours])).toEqual([
      [
        'Pricing and packaging for three plans',
        'Ran the pricing test that moved plans from 18% to 27%',
      ],
      ['Payments and refunds', null],
      ['Roadmapping with a team of five engineers', null],
    ]);
    const signedIn = evidencePairs(post, {
      skills: skills.map((name) => ({ name })),
      experience: [
        {
          title: '',
          company: '',
          highlights: [{ text: 'Ran the pricing test that moved plans from 18% to 27%' }],
        },
      ],
    });
    expect(signedIn.map(({ need }) => need)).toEqual(pairs.map(({ need }) => need));
    // The skills a hiring user typed count one by one.
    expect(
      idea(`${post}\n\nSkills: SQL, Rust\nExperience: 5 to 9 years`, 'Skills\nSQL, Rust').pairs,
    ).toMatchObject([{ need: 'SQL' }, { need: 'Rust' }]);
    // A list on the same line as its heading is a list too.
    expect(idea(post, `Skills: Payments, Roadmapping`).pairs).toHaveLength(2);
  });

  it('says nothing fits rather than stretch', () => {
    const nurse = `Experience\nLooked after 20 patients on a night ward\nTrained 4 new nurses`;
    expect(idea(POSTING, nurse)).toEqual({ pairs: [], opening: null });
    expect(idea('', RESUME).pairs).toEqual([]);
  });

  it('quotes a line of either side once, and gives three pairs at most', () => {
    const { pairs } = idea(
      `What you will do:\n• Use SQL and Python daily\n• Own payroll\n• Own GST filing\n• Own fraud rules\n• Build in Kafka`,
      `Experience\nWrote SQL and Python reports for 9 teams\nRan payroll for 90 people\nFiled GST for 12 shops\nCut fraud by 8%\nBuilt 3 Kafka pipelines for orders`,
    );
    expect(pairs).toHaveLength(3);
    expect(new Set(pairs.map((pair) => pair.need)).size).toBe(3);
    expect(new Set(pairs.map((pair) => pair.yours)).size).toBe(3);
  });

  it('takes needs from the work only, and none with an address or a refusal', () => {
    expect(needsOf(POSTING)).toEqual([
      'Own the checkout that small businesses use to take payments.',
      'Run pricing for new payment methods',
      'Work in SQL every week to see what merchants do',
      'Comfort with A/B testing',
    ]);
    expect(
      needsOf(
        `Requirements:\n• Write to ravi@x.test with SQL\n• No SQL experience needed\n• You will not touch payroll here\n• - Own the GST filing\n• Prepare MIS covering:`,
      ),
    ).toEqual(['Own the GST filing']);
  });

  it('does not take the page that shows prices for the work of setting them', () => {
    expect(idea(POSTING, 'Experience\nWrote the pricing page that the sales team uses')).toEqual({
      pairs: [],
      opening: null,
    });
  });

  it('knows a name from the everyday word', () => {
    const excel = KNOWN_TERMS.find((term) => term.name === 'Excel');
    expect(excel?.isIn('Excel in a fast-paced team')).toBe(false);
    expect(excel?.isIn('You excel at this')).toBe(false);
    expect(excel?.isIn('Excel, Word and SAP')).toBe(true);
    expect(excel?.wordsIn('Built reports in MS Excel')).toBe('Excel');
    const go = KNOWN_TERMS.find((term) => term.name === 'Golang');
    expect(go?.isIn('Take ideas from start to go live')).toBe(false);
    expect(go?.isIn('Services in Go')).toBe(true);
  });

  it('takes names from the person’s own list, not words everybody has', () => {
    expect(
      termsFrom(['Tools: Metabase, SQL, Communication, Team work, dbt cloud']).map((t) => t.name),
    ).toEqual(['Metabase']);
  });

  it.each([
    'a'.repeat(50_000),
    'SQL '.repeat(12_000),
    'Led a, '.repeat(7_000),
    '(1 '.repeat(16_000),
  ])('is quick on text made to be slow', (text) => {
    const start = performance.now();
    ideaFor(text.slice(0, 30_000), readingOf(linesOfText(`Experience\n${text}\nSkills\n${text}`)));
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('a line that says what they did', () => {
  it.each([
    ['Led pricing for 3 markets', 'I led pricing for 3 markets.'],
    ['Successfully closed 12 banks.', 'I successfully closed 12 banks.'],
    ['I built the refund service', 'I built the refund service.'],
    ['Manage payroll for 90 people', 'I manage payroll for 90 people.'],
    ['Managing payroll for 90 people', 'My work included managing payroll for 90 people.'],
    [
      'Responsible for GST returns of 14 branches',
      'I was responsible for GST returns of 14 branches.',
    ],
    ['LED pricing in 3 markets', 'I led pricing in 3 markets.'],
  ])('%s', (line, said) => {
    expect(isDeed(line)).toBe(true);
    expect(inFirstPerson(line)).toBe(said);
  });

  it.each([
    'Lead Product Manager, Lantern Labs',
    'Managing Director at Example Traders',
    'Experienced in SQL and Python reporting',
    'Distributed systems, Kafka and Go',
    'Speed and accuracy in payroll work',
    'Attended a workshop on fraud rules',
    'Completed a certification in SQL basics',
    'Used SQL daily',
    'SQL, Python, Kafka and Go',
  ])('not: %s', (line) => expect(isDeed(line)).toBe(false));

  it('adds nothing to either text in the opening line', () => {
    const need = 'Own “refunds” end to end.';
    const opening = openingOf({ need, yours: 'Cut refund time from 5 days to 1' }) as string;
    expect(opening).toBe(
      "Your post says “Own 'refunds' end to end”. I cut refund time from 5 days to 1.",
    );
  });
});
