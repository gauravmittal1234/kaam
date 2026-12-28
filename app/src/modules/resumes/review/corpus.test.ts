import { describe, expect, it } from 'vitest';
import { hasFigure } from '../figures';
import { ASHA } from '../fixtures';
import { DEFAULT_SETTINGS, type ResumeSource } from '../types';
import { reviewResume } from './engine';
import { familyOf } from './family';
import { isBlank, type CheckId, type Finding } from './types';

/**
 * Lines as people in India write them, across kinds of work, with what the review must say of
 * each. The good lines matter most: a finding on one of those is a fault in the rules.
 */

type Row = [title: string, line: string, ...checks: CheckId[]];

const NEEDS_WORK: Row[] = [
  // Tech
  [
    'Software Engineer',
    'Responsible for developing REST APIs in Node.js',
    'weak-opening',
    'no-number',
  ],
  ['Software Engineer', 'Worked on React and Redux', 'weak-opening'],
  ['Software Engineer', 'Payment module was developed using Spring Boot.', 'passive', 'no-number'],
  ['Software Engineer', 'Wrote unit tests for the payment module', 'no-number'],
  ['Software Engineer', 'Migrated the billing service to AWS', 'no-number'],
  ['Backend Developer', 'Optimised SQL queries for the reports page', 'no-number'],
  ['Backend Developer', 'Reduced API response time by caching product pages in Redis', 'no-number'],
  ['QA Engineer', 'Involved in testing of the mobile app', 'weak-opening'],
  ['Software Engineer', 'Successfully completed various projects within deadlines', 'no-number'],
  ['QA Engineer', 'Automated regression test cases using Selenium', 'no-number'],
  ['Data Analyst', 'Built a dashboard to track daily sales', 'no-number'],
  // Product
  ['Product Manager', 'Led a cross-functional team to launch UPI payments', 'no-number'],
  ['Product Manager', 'Improved conversion by rebuilding the signup form', 'no-number'],
  ['Product Manager', 'Conducted user interviews to find why shoppers leave', 'no-number'],
  ['Product Manager', 'We launched the referral programme in three cities', 'first-person'],
  [
    'Associate Product Manager',
    'Was tasked with improving the onboarding flow',
    'weak-opening',
    'no-number',
  ],
  // Marketing
  ['Marketing Executive', 'Ran Google Ads campaigns for the festive season', 'no-number'],
  ['Marketing Executive', 'Managed social media accounts of the brand', 'no-number'],
  ['Content Writer', 'Wrote blog posts on personal finance', 'no-number'],
  ['Digital Marketing Manager', 'Managed marketing budget for the India launch', 'no-number'],
  ['Digital Marketing Manager', 'Increased organic traffic through SEO', 'no-number'],
  ['Brand Manager', 'Handling brand campaigns for the north region', 'tense', 'no-number'],
  // Sales
  ['Sales Executive', 'Achieved sales targets consistently', 'no-number'],
  ['Sales Executive', 'Generated leads through LinkedIn and cold calls', 'no-number'],
  ['Business Development Manager', 'Closed deals with enterprise clients', 'no-number'],
  ['Relationship Manager', 'Responsible for sales in the west region', 'weak-opening', 'no-number'],
  ['Relationship Manager', 'Onboarded new merchants in Pune and Nashik', 'no-number'],
  ['Area Sales Manager', 'Increased revenue in the North region', 'no-number'],
  // Operations
  ['Operations Executive', 'Managed inventory of raw materials', 'no-number'],
  ['Operations Executive', 'Reduced delivery time by planning routes better', 'no-number'],
  ['Warehouse Supervisor', 'Handled dispatch of orders to dealers', 'no-number'],
  ['Customer Support Associate', 'Handled customer queries on call and chat', 'no-number'],
  [
    'Customer Support Associate',
    'Duties include answering customer calls and maintaining records',
    'weak-opening',
    'no-number',
  ],
  ['Store Manager', 'Trained store staff on billing', 'no-number'],
  // Finance
  ['Accountant', 'Filed GST returns for clients', 'no-number'],
  ['Accountant', 'Prepared monthly MIS reports', 'no-number'],
  [
    'Accounts Executive',
    'Looked after accounts payable and vendor payments',
    'weak-opening',
    'no-number',
  ],
  ['Finance Manager', 'Reduced operational costs across branches', 'no-number'],
  // HR
  ['HR Executive', 'Handled end-to-end recruitment for the tech team', 'no-number'],
  ['HR Executive', 'Processed payroll for all employees', 'no-number'],
  ['HR Executive', 'Conducted training sessions for new joiners', 'no-number'],
  ['Recruiter', 'Hired engineers and designers', 'no-number'],
  // Design
  ['UX Designer', 'Designed the checkout flow for the mobile app', 'no-number'],
  ['Graphic Designer', 'Created social posts and banners for clients', 'no-number'],
  ['UI Designer', 'Helped redesign the seller app', 'weak-opening', 'no-number'],
  // First jobs
  ['Intern', 'Got the opportunity to build the placement portal', 'weak-opening', 'no-number'],
  ['Intern', 'Organised the annual college fest', 'no-number'],
  ['Intern', 'Won the inter-college coding contest', 'no-number'],
  [
    'Trainee Engineer',
    'I have developed a chat application using Firebase',
    'first-person',
    'no-number',
  ],
  // Words, whoever wrote them
  ['Sales Executive', 'Hard working and a good team player', 'empty-claim'],
  ['Accountant', 'HANDLED BANK RECONCILIATION AND VENDOR PAYMENTS', 'capitals'],
  ['Accountant', 'Maintained ledgers in Tally ,Excel and SAP', 'slip'],
  ['Operations Executive', 'Recieved award for best vendor managment', 'slip'],
  ['Operations Executive', 'managed vendors for the Pune plant', 'slip'],
  ['Software Engineer', 'Date of Birth: 14/08/1996', 'personal'],
  ['Software Engineer', 'Passport No: Z1234567', 'personal'],
  ['Clerk', 'Aadhaar number 1234 5678 9012', 'personal'],
  ['Clerk', 'I hereby declare that the above information is true', 'declaration'],
  ['Product Manager', 'Grew sign-ups 20%', 'no-base'],
  ['Operations Executive', 'Vendor coordination', 'line-short'],
  [
    'Program Manager',
    'Planned the move of three warehouses into one site in Bhiwandi while keeping dispatch running, agreed the new layout with the landlord and the fire department, moved every rack over two weekends, and trained the night shift to run the new scanners before the festive season began',
    'line-long',
  ],
];

const GOOD: [title: string, line: string][] = [
  ['Software Engineer', 'Cut API response time from 900 ms to 210 ms by caching product pages'],
  ['Software Engineer', 'Built the refunds service in Go; it now handles 40,000 requests a day'],
  [
    'Software Engineer',
    'Moved 14,000 merchants to a new settlement report without a day of downtime',
  ],
  ['Backend Developer', 'Added Aadhaar eKYC to onboarding, used by 2 lakh customers'],
  ['Backend Developer', 'Integrated the DigiLocker API so that customers no longer upload papers'],
  ['DevOps Engineer', 'Set up blue-green deploys on Kubernetes, with no failed release since'],
  ['Frontend Developer', 'Completed Phase I of the design system with the brand team'],
  ['Data Analyst', 'Found the billing error that was costing ₹12 lakh a month'],
  [
    'Product Manager',
    'Cut checkout drop-off from 31% to 22% in two quarters by rebuilding the UPI flow',
  ],
  [
    'Product Manager',
    'Launched refunds to the original payment method; support tickets about refunds halved',
  ],
  ['Product Manager', 'Wrote the pricing page that the sales team still uses'],
  [
    'Product Manager',
    'Set up weekly calls with shopkeepers, and wrote up each one for the whole company',
  ],
  [
    'Product Manager',
    'Worked with design and support to rewrite every error message in Hindi and English',
  ],
  [
    'Marketing Manager',
    'Grew Instagram followers from 8,000 to 61,000 in a year with no paid posts',
  ],
  ['Marketing Manager', 'Lead generation for the B2B team: 340 leads a month at ₹210 each'],
  ['Content Writer', 'Interviewed founders for a podcast that became the main source of sign-ups'],
  ['Sales Executive', 'Closed 45 new accounts worth ₹1.8 crore in the first year'],
  ['Sales Executive', 'Reached 118% of target three quarters in a row'],
  ['Relationship Manager', 'Opened the Nagpur territory and signed its first dealer'],
  ['Operations Manager', 'Ran a night shift of 35 people across two loading bays'],
  ['Operations Manager', 'Halved wrong deliveries by printing the landmark on every label'],
  ['Customer Support Associate', 'Answered 90 calls a day with 94% solved the first time'],
  ['Accountant', 'Closed the books in 4 days each month, down from 9'],
  ['Accountant', 'Recovered ₹23 lakh of input tax credit missed over two years'],
  ['Finance Manager', 'Moved vendor payments to a fixed weekly run, which ended late fees'],
  ['HR Manager', 'Filled 60 roles in a year, half of them through referrals'],
  ['HR Executive', 'Wrote the leave policy that all four offices follow'],
  ['UX Designer', 'Redrew the booking flow after watching 20 first-time users get stuck'],
  ['Graphic Designer', 'Drew the packaging for a tea brand sold in 300 shops'],
  ['Intern', 'Taught maths to 25 children every Sunday for a year'],
  ['Intern', 'Built a bus timing app in Flutter that 600 students use'],
  ['Trainee Engineer', 'Selected from 400 applicants for the summer programme'],
];

function read(title: string, line: string): Finding[] {
  const source: ResumeSource = {
    ...ASHA,
    experience: [
      {
        company: 'Example Works',
        title,
        location: null,
        startYear: 2020,
        startMonth: 1,
        endYear: 2022,
        endMonth: 6,
        isCurrent: false,
        highlights: [line],
      },
    ],
  };
  const review = reviewResume({
    source,
    settings: DEFAULT_SETTINGS,
    today: new Date('2026-12-29'),
  });
  return review.open.filter((finding) => finding.place.kind === 'line');
}

describe('lines that need work', () => {
  it.each(NEEDS_WORK)('%s: %s', (title, line, ...checks) => {
    const found = read(title, line);
    expect(found.map((finding) => finding.check).sort()).toEqual([...checks].sort());
    for (const finding of found) {
      expect(finding.quote).toBe(line);
      if (finding.mark) expect(line.slice(...finding.mark).trim()).not.toBe('');
      // There is always something to press, or the words to change by hand.
      expect(finding.options.length > 0 || finding.canEdit !== null).toBe(true);
    }
  });
});

describe('lines that are fine', () => {
  it.each(GOOD)('%s: %s', (title, line) => {
    expect(read(title, line).map((finding) => finding.check)).toEqual([]);
  });
});

describe('what is offered', () => {
  const all = NEEDS_WORK.flatMap(([title, line]) => read(title, line));

  it('never puts a number in a sentence that did not have one', () => {
    for (const finding of all) {
      const before: string[] = finding.quote?.match(/\d+/g) ?? [];
      for (const option of [...finding.options, ...(finding.withoutNumber ?? [])]) {
        for (const part of option.parts ?? []) {
          if (isBlank(part)) {
            // A hint is only ever words, and nothing is filled in.
            expect(part.hint ?? '').not.toMatch(/\d/);
            expect(Object.keys(part)).not.toContain('value');
          } else if (typeof part === 'string') {
            for (const figure of part.match(/\d+/g) ?? []) expect(before).toContain(figure);
          }
        }
      }
    }
  });

  it('offers two to four measures for a missing number, each with a blank for it', () => {
    const missing = all.filter((finding) => finding.check === 'no-number');
    expect(missing.length).toBeGreaterThan(30);
    for (const finding of missing) {
      expect(finding.options.length).toBeGreaterThanOrEqual(2);
      expect(finding.options.length).toBeLessThanOrEqual(4);
      for (const option of finding.options) {
        expect(option.parts?.some((part) => isBlank(part) && part.kind === 'number')).toBe(true);
      }
      // And ways to say it without one.
      expect(finding.withoutNumber?.length).toBeGreaterThanOrEqual(1);
      for (const option of finding.withoutNumber ?? []) {
        expect(option.parts?.some((part) => isBlank(part) && part.kind === 'number')).toBe(false);
      }
    }
  });

  it('is satisfied once a number is typed in', () => {
    for (const finding of all.filter((item) => item.check === 'no-number')) {
      for (const option of finding.options) {
        const text = (option.parts ?? [])
          .map((part) =>
            typeof part === 'string'
              ? part
              : isBlank(part)
                ? part.kind === 'number'
                  ? '12'
                  : 'orders'
                : part.many,
          )
          .join('');
        expect(hasFigure(text), text).toBe(true);
        expect(text, text).not.toMatch(/ {2}| [,.]|\bby by\b|\bfor [^,]* for \d/);
        const again = read('Accountant', text).map((item) => item.check);
        expect(
          again.filter((check) => !['no-base', 'line-long'].includes(check)),
          text,
        ).toEqual([]);
      }
    }
  });

  it('gives a weak line three or more stronger openings, each whole and with a capital', () => {
    const weak = all.filter((finding) => finding.check === 'weak-opening');
    for (const finding of weak) {
      expect(finding.options.length, finding.quote).toBeGreaterThanOrEqual(3);
      for (const option of finding.options) {
        const [first] = option.parts ?? [];
        expect(typeof first === 'string' ? first : 'A').toMatch(/^[A-Z]/);
      }
    }
  });
});

describe('the kind of work', () => {
  it.each([
    ['Senior Product Manager', 'product'],
    ['Product Designer', 'design'],
    ['Product Marketing Manager', 'marketing'],
    ['SDE II', 'tech'],
    ['Data Analyst', 'tech'],
    ['Inside Sales Executive', 'sales'],
    ['Talent Acquisition Specialist', 'people'],
    ['Accounts Executive', 'finance'],
    ['Store Manager', 'operations'],
    ['Marketing Intern', 'first'],
    ['Poet', null],
  ])('%s is %s', (title, family) => expect(familyOf(title)).toBe(family));
});

it('keeps a line that is over in the past, whatever the job is', () => {
  const [now] = ASHA.experience;
  if (!now) throw new Error('no job');
  const source: ResumeSource = {
    ...ASHA,
    experience: [{ ...now, highlights: ['Worked on migrating the monolith to microservices'] }],
  };
  const finding = reviewResume({
    source,
    settings: DEFAULT_SETTINGS,
    today: new Date('2026-12-01'),
  }).open.find((item) => item.check === 'weak-opening');
  expect(finding?.options[0]?.parts).toEqual([
    'Migrated the monolith to microservices with the team',
  ]);
});
