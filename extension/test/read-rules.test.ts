import { describe, expect, it } from 'vitest';
import {
  companyInHeadline,
  currentJobIn,
  jobFromPost,
  kindByAddress,
  plainAddress,
  postingsIn,
  readPosting,
  siteName,
  splitBoardTitle,
  titleInHeadline,
} from '../panel/read/rules';

const at = (address: string) => new URL(address);
const post = (text: string, headline = 'Head of Product at Brindlecart | Speaker') =>
  jobFromPost({ text, headline, link: '', url: 'https://www.linkedin.com/x', site: 'LinkedIn' });

describe('addresses', () => {
  it.each([
    [
      'https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4012345678&trk=x',
      'https://www.linkedin.com/jobs/view/4012345678/',
    ],
    [
      'https://in.linkedin.com/jobs/view/product-manager-at-zepto-4012345678?refId=secret',
      'https://www.linkedin.com/jobs/view/4012345678/',
    ],
    [
      'https://www.linkedin.com/posts/somebody_hiring-activity-7100000000000000001-abcd?utm_source=share',
      'https://www.linkedin.com/feed/update/urn:li:activity:7100000000000000001/',
    ],
    [
      'https://www.naukri.com/job-listings-pm-pune-5-to-8-years-1?src=jobsearch&sid=1&xp=2#a',
      'https://www.naukri.com/job-listings-pm-pune-5-to-8-years-1',
    ],
    [
      'https://in.indeed.com/viewjob?jk=abc123&from=serp',
      'https://in.indeed.com/viewjob?jk=abc123',
    ],
    ['http://plain.example/job', ''],
  ])('%s', (address, plain) => expect(plainAddress(at(address))).toBe(plain));

  it.each([
    ['https://www.linkedin.com/in/asha-sample/details/experience/', 'profile'],
    ['https://www.linkedin.com/jobs/view/4012345678/', 'job'],
    ['https://www.linkedin.com/jobs/', 'list'],
    ['https://www.linkedin.com/feed/', 'unknown'],
    ['https://www.linkedin.com/messaging/thread/1/', 'unknown'],
    ['https://www.linkedin.com/feed/update/urn:li:activity:7100000000000000001/', 'post'],
    ['https://linkedin.com.example.org/in/asha', null],
  ])('%s is %s', (address, kind) => expect(kindByAddress(at(address))).toBe(kind));

  it('names the site as people do', () => {
    expect(siteName(at('https://www.iimjobs.com/j/x'))).toBe('IIMJobs');
    expect(siteName(at('https://in.indeed.com/viewjob'))).toBe('Indeed');
    expect(siteName(at('https://careers.swiggy.com/x'))).toBe('swiggy.com');
  });
});

describe('a hiring post', () => {
  it('reads a laid-out one', () => {
    const job = post(`🚀 We're hiring!

Role: Senior Product Manager
Location: Bengaluru / Pune
Experience: 5-8 years
CTC: 30-45 LPA

You will own payments checkout for merchants.
Send your resume to talent@razorpay.example with "SPM" in the subject.

#hiring #productmanager`);
    expect(job).toMatchObject({
      title: 'Senior Product Manager',
      company: 'Brindlecart',
      places: 'Bengaluru; Pune',
      experience: '5-8 years',
      pay: '30-45 LPA',
      source: { isPost: true, site: 'LinkedIn' },
    });
    expect(job.source.howToApply).toContain('talent@razorpay.example');
    expect(job.description).toContain('own payments checkout');
  });

  it.each([
    [
      'We are looking for a Growth Manager to join us in Mumbai. DM me.',
      'Growth Manager',
      'Mumbai',
    ],
    [
      'I am hiring for my team! Looking for two Backend Engineers at Zepto, Gurugram.',
      'Backend Engineers',
      'Gurugram',
    ],
    ['My team is hiring an experienced Data Analyst (remote). Comment below', 'Data Analyst', ''],
    ['#Hiring Product Designer | Bangalore | 3+ yrs', 'Product Designer', 'Bangalore'],
  ])('%s', (text, title, places) => expect(post(text)).toMatchObject({ title, places }));

  it('takes the company the post names over the one in the headline', () => {
    expect(
      post('Join Brindlecart as a Product Manager. Apply here.', 'Recruiter at TalentCo').company,
    ).toBe('Brindlecart');
  });
  it('leaves empty what is not said', () => {
    expect(
      post('What a week for the team. Grateful to everyone who came along.', 'Speaker'),
    ).toMatchObject({
      ...{ title: '', company: '', places: '', pay: '', experience: '' },
    });
  });
});

it('reads a headline', () => {
  expect(companyInHeadline('Talent Partner @ CRED • Bengaluru')).toBe('CRED');
  expect(companyInHeadline('Building things')).toBe('');
  expect(titleInHeadline('Head of Product at Brindlecart | Speaker')).toBe('Head of Product');
});

it('takes a board title apart only where it can', () => {
  expect(splitBoardTitle('Brindlecart - Senior Product Manager - Supply (5-8 yrs)')).toEqual({
    title: 'Senior Product Manager - Supply',
    company: 'Brindlecart',
    experience: '5 to 8 years',
  });
  expect(splitBoardTitle('Manager - Strategy (4-7 yrs)')).toMatchObject({
    title: 'Manager - Strategy',
    company: '',
  });
});

describe('structured data', () => {
  const posting = {
    '@type': 'JobPosting',
    title: 'Data Analyst',
    hiringOrganization: { '@type': 'Organization', name: 'Swiggy' },
    jobLocation: [
      { address: { addressLocality: 'Bengaluru', addressRegion: 'KA', addressCountry: 'IN' } },
      { address: { addressLocality: 'Pune' } },
    ],
    baseSalary: {
      currency: 'INR',
      value: { minValue: 1800000, maxValue: '25,00,000', unitText: 'YEAR' },
    },
    employmentType: ['FULL_TIME'],
    experienceRequirements: { monthsOfExperience: '36' },
    description: '<p>x</p>',
  };
  it('is found wherever it was put', () => {
    expect(postingsIn({ '@graph': [{ '@type': 'WebPage' }, posting] })).toHaveLength(1);
    expect(
      postingsIn([{ '@type': 'ItemList', itemListElement: [{ item: posting }] }]),
    ).toHaveLength(1);
    expect(postingsIn({ '@type': 'Organization' })).toEqual([]);
  });
  it('becomes a job in the words people use', () => {
    expect(readPosting(posting)).toMatchObject({
      title: 'Data Analyst',
      company: 'Swiggy',
      places: 'Bengaluru; Pune',
      pay: '₹18,00,000 to ₹25,00,000 a year',
      jobType: 'full_time',
      experience: '3+ years',
    });
    expect(readPosting({ title: 7, baseSalary: { value: { minValue: 5 } } })).toMatchObject({
      title: '7',
      pay: '',
    });
  });
});

describe('the job somebody has now', () => {
  it.each([
    [['Trainee', 'MediBuddy · Full-time', 'Jul 2026 - Present · 6 mos'], 'Trainee', 'MediBuddy'],
    [['Founder', 'Kite Labs', '2020 – Present'], 'Founder', 'Kite Labs'],
    [
      ['Zepto', '2 yrs 1 mo', 'Mumbai, India', 'Lead', 'Full-time', 'May 2025 - Present · 1 yr'],
      'Lead',
      'Zepto',
    ],
    [['Trainee', 'MediBuddy', 'Jul 2020 - Jul 2021 · 1 yr'], '', ''],
  ])('reads %j', (lines, title, company) => {
    expect(currentJobIn(lines)).toEqual({ title, company });
  });
});
