import { describe, expect, it } from 'vitest';
import {
  INDEED_ALERT,
  LINKEDIN_ALERT,
  LINKEDIN_RECEIPT,
  NAUKRI_ALERT_HTML,
  NAUKRI_RECEIPT,
  NO_LINKS,
  OTHER_ALERT,
} from './fixtures';
import { linkOnSite, siteAt, unwrap } from './links';
import { MOST_JOBS, readSiteMail } from './read';
import { siteOf } from '../sites';
import { htmlToMailText } from './text';

const naukri = siteOf('naukri')!;
const linkedin = siteOf('linkedin')!;
const JOB = 'https://www.naukri.com/job-listings-growth-manager-paperboat-pune-301226500124';

describe('links in these emails', () => {
  it('are unwrapped from the address alone, however often they are wrapped', () => {
    const twice = `https://a.example/?u=${encodeURIComponent(`https://b.example/r?url=${encodeURIComponent(JOB)}`)}`;
    expect(unwrap(twice)?.href).toBe(JOB);
    expect(siteAt(twice)?.key).toBe('naukri');
    expect(unwrap('not a link')).toBeNull();
  });

  it('lose everything that follows the person', () => {
    expect(linkOnSite(`${JOB}?sid=PERSON&utm_source=mail#x`, naukri)).toEqual({
      url: JOB,
      isJob: true,
    });
    expect(
      linkOnSite(
        'https://in.linkedin.com/comm/jobs/view/pm-at-tidewater-3712345678?mid=P',
        linkedin,
      ),
    ).toEqual({ url: 'https://www.linkedin.com/jobs/view/3712345678/', isJob: true });
    expect(
      linkOnSite('https://in.indeed.com/rc/clk/dl?jk=0a1b2c3d4e5f6071&tk=P', siteOf('indeed')!)
        ?.url,
    ).toBe('https://in.indeed.com/rc/clk/dl?jk=0a1b2c3d4e5f6071');
  });

  it.each([
    'https://naukri.com.evil.example/job-listings-x-301226500124',
    'https://notnaukri.com/job-listings-x-301226500124',
    'https://www.naukri.com@evil.example/job-listings-x-301226500124',
    'https://www.naukri.com:8443/job-listings-x-301226500124',
    'javascript:alert(1)',
    'https://www.naukri.com/mnjuser/unsubscribe?u=P',
    `https://click.example/?url=${encodeURIComponent('https://evil.example/job-listings-x-301226500124')}`,
  ])('are refused when they are not one job on that site: %s', (link) => {
    expect(linkOnSite(link, naukri)).toBeNull();
  });
});

describe('an alert email', () => {
  it('from LinkedIn, as text with the link under each job', () => {
    expect(readSiteMail(LINKEDIN_ALERT)).toEqual({
      kind: 'jobs',
      site: 'linkedin',
      skipped: 0,
      jobs: [
        {
          title: 'Senior Product Manager',
          company: 'Tidewater Example',
          place: 'Bengaluru, Karnataka, India',
          url: 'https://www.linkedin.com/jobs/view/3712345678/',
        },
        {
          title: 'Product Manager, Payments',
          company: 'Lantern Example Labs',
          place: 'Pune, Maharashtra, India',
          url: 'https://www.linkedin.com/jobs/view/3712345679/',
        },
      ],
    });
  });

  it('from Naukri, as HTML with a wrapped link and one to a look-alike site', () => {
    const text = htmlToMailText(NAUKRI_ALERT_HTML);
    expect(text).not.toMatch(/steal|color:red|open\.gif/);
    const read = readSiteMail(text);
    expect(read).toMatchObject({ kind: 'jobs', site: 'naukri' });
    const jobs = read.kind === 'jobs' ? read.jobs : [];
    expect(jobs.map(({ title, company, place }) => [title, company, place])).toEqual([
      ['Senior Product Manager', 'Tidewater Example', 'Bengaluru'],
      ['Growth Manager', 'Paperboat Example', 'Mumbai, Pune'],
    ]);
    expect(JSON.stringify(read)).not.toMatch(/evil|PERSON|mailer/);
  });

  it('from Indeed, with the company and the place on one line', () => {
    const read = readSiteMail(INDEED_ALERT);
    expect(read.kind === 'jobs' && read.jobs).toEqual([
      {
        title: 'Product Manager',
        company: 'Tidewater Example',
        place: 'Bengaluru, Karnataka',
        url: 'https://in.indeed.com/rc/clk/dl?jk=0a1b2c3d4e5f6071',
      },
      {
        title: 'Associate Product Manager',
        company: 'Paperboat Example',
        place: 'Remote',
        url: 'https://in.indeed.com/rc/clk/dl?jk=0a1b2c3d4e5f6072',
      },
    ]);
  });

  it('from a site whose shape is not known', () => {
    const read = readSiteMail(OTHER_ALERT);
    expect(read).toMatchObject({ kind: 'jobs', site: 'hirist', skipped: 0 });
    expect(read.kind === 'jobs' && read.jobs.map(({ title }) => title)).toEqual([
      'Backend Engineer',
      'Platform Engineer',
    ]);
  });

  it('copied without its links keeps only blocks with a company and a place', () => {
    const read = readSiteMail(NO_LINKS);
    expect(read.kind === 'jobs' && read.jobs).toEqual([
      { title: 'Product Designer', company: 'Paperboat Example', place: 'Bengaluru', url: null },
      { title: 'Design Lead', company: 'Tidewater Example', place: 'Work from home', url: null },
    ]);
  });

  it('is not believed where the address names another job than the words', () => {
    const read = readSiteMail(`Chief Accountant <${JOB}>\nPaperboat Example\nPune`);
    expect(read).toEqual({ kind: 'nothing', site: 'naukri' });
  });

  it('brings a job once, and no more than the limit', () => {
    const many = Array.from(
      { length: MOST_JOBS + 5 },
      (_, n) =>
        `Product Manager <https://www.linkedin.com/jobs/view/37123${1000 + n}/>\nTidewater\nPune`,
    );
    const read = readSiteMail([...many, many[0]].join('\n\n'));
    expect(read).toMatchObject({ kind: 'jobs', skipped: 5 });
    expect(read.kind === 'jobs' && read.jobs).toHaveLength(MOST_JOBS);
  });

  it.each(['', 'Hello, how are you?', 'Pay ₹500 at https://evil.example/jobs/1 now'])(
    'that is none says so: %s',
    (text) => expect(readSiteMail(text)).toEqual({ kind: 'nothing', site: null }),
  );

  it('that is very long or full of signs does not hold the server up', () => {
    const started = Date.now();
    readSiteMail('< '.repeat(90_000) + LINKEDIN_ALERT);
    readSiteMail(`application for ${'a at '.repeat(30_000)}`, 'naukri');
    htmlToMailText('<a '.repeat(200_000));
    htmlToMailText('<!--'.repeat(100_000));
    expect(Date.now() - started).toBeLessThan(4000);
  });
});

describe('an "application received" email', () => {
  it('from LinkedIn names the job under the sentence, not the ones it suggests', () => {
    expect(readSiteMail(LINKEDIN_RECEIPT)).toEqual({
      kind: 'received',
      site: 'linkedin',
      job: {
        title: 'Senior Product Manager',
        company: 'Tidewater Example',
        url: 'https://www.linkedin.com/jobs/view/3712345678/',
      },
    });
  });

  it('from Naukri names both in one sentence', () => {
    expect(readSiteMail(NAUKRI_RECEIPT)).toMatchObject({
      kind: 'received',
      site: 'naukri',
      job: { title: 'Growth Manager', company: 'Paperboat Example', url: null },
    });
  });

  it.each([
    'Your application for Growth Manager at Paperboat Example is incomplete',
    'Finish your application for Growth Manager at Paperboat Example was sent',
  ])('is not one that says it is unfinished: %s', (text) => {
    expect(readSiteMail(text, 'naukri').kind).toBe('nothing');
  });
});
