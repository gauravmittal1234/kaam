import { describe, expect, it } from 'vitest';
import { readYears, type YearsAsked } from './years';

const read = (text: string, title = 'Software Engineer') =>
  readYears({ title, descriptionText: text }, 2026);
const from = (min: number, max: number | null = null): YearsAsked => ({ min, max });
const FRESH = from(0, 0);

describe('the years a posting asks for', () => {
  it.each<[string, YearsAsked]>([
    ['3-5 years of experience in backend development', from(3, 5)],
    ['3 – 5 years of relevant experience', from(3, 5)],
    ['5+ yrs experience with distributed systems', from(5)],
    ['5+ years building backend systems', from(5)],
    ['Minimum of 4 years in product management', from(4)],
    ['Min. 6 yrs exp in enterprise sales', from(6)],
    ['At least two years of experience in customer support', from(2)],
    ['0 to 1 year of experience', from(0, 1)],
    ['0-2 years experience. Freshers can apply.', from(0, 2)],
    ['7 years of experience in Java', from(7)],
    ['Experience: 3 to 6 yrs', from(3, 6)],
    ['Experience: 5-8', from(5, 8)],
    ['Years of experience: 4+', from(4)],
    ['Experience (in years): 4-6', from(4, 6)],
    ['Experience required\n2 - 4 years', from(2, 4)],
    ['Minimum 3 year(s) of experience is required', from(3)],
    [
      'Minimum 5 years experience. Educational qualification: 15 years full time education',
      from(5),
    ],
    ['Between 3 and 5 years of experience', from(3, 5)],
    ['More than 8 years of experience leading teams', from(8)],
    ['Over 10 years of experience required', from(10)],
    ['5 or more years of experience in QA', from(5)],
    ['Five or more years of hands-on experience', from(5)],
    ['3 (three) years of experience in audit', from(3)],
    ['5 years to 8 years of experience', from(5, 8)],
    ['1.5 to 2.5 years of experience', from(1, 3)],
    ['Up to 3 years of experience', from(0, 3)],
    ['6 months to 2 years of experience', from(0, 2)],
    ['12-18 months of experience in sales', from(1, 2)],
    ['We are looking for someone with 4+ years of experience', from(4)],
    ['Your background: 6+ YOE in data', from(6)],
    ['3+ years of non-internship professional software development experience', from(3)],
    ['Bachelor’s degree and 5+ years’ experience', from(5)],
    ['A 4-year degree and 3+ years of experience', from(3)],
    ['5+ years of operations experience at a startup', from(5)],
    ['Our ideal candidate has 6 years of experience', from(6)],
    ['Freshers are welcome to apply', FRESH],
    ['Open to freshers', FRESH],
    ['We are hiring freshers for our Indore office', FRESH],
    ['2026 batch only', FRESH],
    ['Open to 2025 and 2026 graduates', FRESH],
    ['Batch of 2026', FRESH],
    ['Experience: Fresher', FRESH],
    ['No prior experience required.', FRESH],
    ['Fresher to 2 years', from(0, 2)],
    ['Class of 2026', FRESH],
    ['We need someone with 3+ years.', from(3)],
    ['Total Experience: 8+ Years; Relevant Experience: 5+ Years', from(8)],
    ['8-12 years of overall experience with at least 3 years in a leadership role', from(8, 12)],
    ['With 5+ years of experience, you will lead the team', from(5)],
  ])('%s', (text, asked) => expect(read(text)).toEqual(asked));

  it.each([
    '',
    'You will own the roadmap.',
    'Learn from 10 years of our company',
    'In business for 12 years',
    'We have been building for 15 years',
    'We are 10 years old',
    'Founded 12 years ago by people with experience',
    'With over 25 years of experience, Acme is a leader in logistics',
    'Our founders have 20 years of experience in banking',
    'Work with engineers who have 10+ years of experience',
    '100 years of experience between us',
    'A 4-year degree in engineering',
    '15 years of full time education',
    'Must be at least 18 years of age',
    'Age: 18-35 years',
    'You must be 18 years or older',
    'Contract for 1 year',
    'A 2 year contract, with working hours of your choice',
    'Service bond of 2 years',
    'Minimum commitment of 2 years',
    'A paid sabbatical after 5 years',
    'Gratuity after 5 years of service',
    'Options vest over 4 years with a 1 year cliff',
    'You have used Python at work in the last 3 years',
    'At least 2 years in each previous company',
    'You will work on a 3-year roadmap',
    'We grew 10x in 3 years, with a team that has experience',
    'Not for freshers',
    'Acme has over 20 years of experience in consulting.',
    'Our platform has 5+ years of data working for you',
    'Vehicle experience with a warranty of 8 years',
    'Team of 5 with 3 years of work',
    'Freshers need not apply',
    'You will mentor freshers and interns',
    'Founded by IIT 2010 batch alumni',
    'No prior experience with Rust is required',
    '9 to 3 years of experience',
    'Several years of experience',
    'Experience: 5 star hotels',
  ])('reads nothing in: %s', (text) => expect(read(text)).toBeNull());

  it.each<[string, string, YearsAsked | null]>([
    [
      'the total before one skill',
      '- 2+ years of SQL\n- 6+ years of total experience\n- 3+ years of Python',
      from(6),
    ],
    [
      'the first, when it is the whole of the work',
      '5+ years of experience in software engineering\n2+ years of Kubernetes',
      from(5),
    ],
    ['the highest, when each is about one skill', '4+ years of SQL\n2+ years of Python', from(4)],
    ['the highest, in one line', '5+ yrs Java, 3+ yrs Spring, 2+ yrs AWS', from(5)],
    [
      'the lowest, when degrees change it',
      '5+ years of experience with a Bachelor’s degree, or 3+ years with a Master’s degree',
      from(3),
    ],
    [
      'the must, not the nice to have',
      'Requirements\n3+ years of experience\nNice to have\n8 years of experience in fintech',
      from(3),
    ],
    [
      'the person, not the company',
      'We have served India for 12 years.\nYou have 4+ years of experience.',
      from(4),
    ],
    [
      'nothing, when freshers and many years clash',
      'Freshers welcome. 6+ years of experience',
      null,
    ],
    ['nothing from one skill that is only a plus', '3+ years of Kafka is a plus', null],
  ])('takes %s', (_name, text, asked) => expect(read(text)).toEqual(asked));

  it('reads a title', () => {
    expect(read('', 'Java Developer (3-5 years)')).toEqual(from(3, 5));
    expect(read('', 'Software Engineer - Fresher')).toEqual(FRESH);
    expect(read('', 'Analyst, 2 year contract')).toBeNull();
  });

  it('is quick on long and on hostile text', () => {
    const started = performance.now();
    const long = 'Own the roadmap for 5+ years building with Python and 3 to 4 more. '.repeat(150);
    for (let index = 0; index < 200; index += 1) read(`${long}${index}`);
    read('1 '.repeat(20_000));
    read('experience '.repeat(10_000));
    read(`5 years ${' '.repeat(50_000)}x`);
    read('5 years of a '.repeat(5000));
    expect(performance.now() - started).toBeLessThan(4000);
  });
});
