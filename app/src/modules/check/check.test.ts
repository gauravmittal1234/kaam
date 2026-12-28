import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { FakeJobFeed, fakeFeedRole } from '@/adapters/fakes/fake-job-feed';
import { closeDb, getPool } from '@/lib/db';
import { JobFeedError } from '@/ports/job-feed';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addCompany, addOpenRole } from '@/test/roles';
import { createTestUser } from '@/test/users';
import { forgetBoards } from './board';
import { checkJob } from './index';

const LINK = 'https://boards.greenhouse.io/tidewater/jobs/4012345';
const BOARD = { provider: 'greenhouse', boardToken: 'tidewater' } as const;
let feed: FakeJobFeed;

async function known(name: string, domain: string, board?: string): Promise<number> {
  const id = await addCompany(name);
  await getPool().query(
    `UPDATE companies SET website_domain = $2, board_provider = $3, board_token = $4 WHERE id = $1`,
    [id, domain, board ? 'greenhouse' : null, board ?? null],
  );
  return id;
}
const titles = async (text: string) => (await checkJob(text)).findings.map(({ title }) => title);

beforeEach(async () => {
  await resetDatabase();
  forgetBoards();
  resetPorts();
  feed = new FakeJobFeed();
  overridePorts({ jobFeed: feed });
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

describe('a link to a job board', () => {
  it('says that the job is open, what it is and when Rolish first saw it', async () => {
    const company = await known('Tidewater (fictional)', 'tidewater.example', 'tidewater');
    const role = await addOpenRole({ companyId: company, title: 'Product Manager' });
    await getPool().query(
      `UPDATE roles SET external_id = '4012345', first_seen_at = '2026-11-18T06:00:00Z' WHERE id = $1`,
      [role],
    );
    feed.set(BOARD, [fakeFeedRole({ externalId: '4012345' })]);
    const result = await checkJob(LINK);
    expect(result).toMatchObject({ tone: 'found', title: 'We found no warning signs' });
    expect(result.text).toContain('does not prove the job is real');
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      title: 'This job is open on Tidewater’s own job board',
      facts: [
        { label: 'Job', value: 'Product Manager' },
        { label: 'Company', value: 'Tidewater' },
        { label: 'Place', value: 'Bengaluru, India' },
        { label: 'Posted', value: 'Tue 1 Dec 2026' },
        { label: 'First seen by Rolish', value: 'Wed 18 Nov 2026' },
      ],
    });
  });

  it('does not say whose board it is when it does not know', async () => {
    feed.set(BOARD, [fakeFeedRole({ externalId: '4012345', title: 'PM, mail ravi@x.example' })]);
    const { tone, findings } = await checkJob(LINK);
    expect(tone).toBe('unknown');
    expect(findings[0]?.title).toBe('This job is open on the “tidewater” board on Greenhouse');
    expect(findings[0]?.text).toContain('We do not know the company behind this board');
    expect(JSON.stringify(findings)).not.toContain('ravi');
  });

  it('says so when the job is gone, the board is not there, or cannot be read', async () => {
    feed.set(BOARD, []);
    expect(await titles(LINK)).toEqual([
      'This job is not on the “tidewater” board on Greenhouse now',
    ]);
    forgetBoards();
    feed.set(BOARD, [], { skipped: 1, skippedIds: ['4012345'] });
    expect((await titles(LINK))[0]).toContain('This job is open on');
    forgetBoards();
    feed.fail(BOARD, new JobFeedError('not_found', 'none'));
    expect(await titles(LINK)).toEqual(['There is no such job board on Greenhouse']);
    forgetBoards();
    feed.fail(BOARD);
    expect(await titles(LINK)).toEqual(['We could not reach Greenhouse just now']);
    feed.set(BOARD, [fakeFeedRole()]);
    expect(await titles('https://boards.greenhouse.io/tidewater')).toEqual([
      'This link opens a list, not one job',
    ]);
  });

  it('reads a board once in five minutes, one for each press, and few for all visitors', async () => {
    feed.set(BOARD, [fakeFeedRole({ externalId: '4012345' })]);
    await checkJob(LINK);
    await checkJob(`Two jobs: ${LINK} and https://boards.greenhouse.io/other/jobs/1`);
    expect(feed.calls).toEqual([BOARD]);
    await checkJob(LINK, { now: Date.now() + 6 * 60_000 });
    expect(feed.calls).toHaveLength(2);
    forgetBoards();
    for (let i = 0; i < 25; i += 1) await checkJob(`https://boards.greenhouse.io/b${i}/jobs/1`);
    expect(feed.calls).toHaveLength(22);
  });

  it('reads the board behind a company’s own careers page', async () => {
    await known('Tidewater', 'tidewater.example', 'tidewater');
    feed.set(BOARD, [fakeFeedRole({ externalId: '4012345' })]);
    expect(await titles('https://www.tidewater.example/careers?gh_jid=4012345')).toEqual([
      'This job is open on Tidewater’s own job board',
    ]);
  });
});

describe('links we do not open', () => {
  it.each([
    ['https://www.linkedin.com/jobs/view/1', 'LinkedIn'],
    ['https://www.naukri.com/job-1', 'Naukri'],
  ])('says so for %s, and what to do instead', async (link, site) => {
    const { tone, findings } = await checkJob(link);
    expect(tone).toBe('unknown');
    expect(findings[0]?.title).toBe(`We cannot check jobs on ${site}`);
    expect(findings[0]?.text).toContain('company’s own website');
    expect(feed.calls).toEqual([]);
  });

  it('judges any other page by its domain alone', async () => {
    await known('Tidewater', 'tidewater.example');
    expect(await titles('https://jobs.tidewater.example/pm')).toEqual([
      'This link is on Tidewater’s own domain',
    ]);
    expect(await titles('https://tidewater-careers.example/pm')).toEqual([
      'tidewater-careers.example is not the website we know for Tidewater',
    ]);
    expect(await titles('https://forms.gle/abc')).toEqual([
      'We cannot tell who is behind forms.gle',
    ]);
    expect(await titles('https://chat.whatsapp.com/abc')).toEqual(['It moves you to a chat']);
  });

  it.each(['http://10.0.0.5/jobs', 'http://localhost/x', 'http://2130706433/'])(
    'refuses %s',
    (link) => expect(checkJob(link)).rejects.toThrow('not a public web address'),
  );
});

describe('an email address', () => {
  beforeEach(() => known('Tidewater', 'tidewater.example'));
  it.each([
    ['priya@tidewater.example', 'found', 'This email address is on Tidewater’s own domain'],
    ['priya@in.tidewater.example', 'found', 'This email address is on Tidewater’s own domain'],
    ['priya@gmail.com', 'care', 'gmail.com is open to anyone'],
    ['priya@mailinator.com', 'care', 'mailinator.com is open to anyone'],
    [
      'priya@tidewater-hr.example',
      'care',
      'tidewater-hr.example is not the website we know for Tidewater',
    ],
    ['priya@harbourline.example', 'unknown', 'We do not know harbourline.example'],
  ])('%s', async (address, tone, title) => {
    const result = await checkJob(address);
    expect(result.tone).toBe(tone);
    expect(result.findings.map((finding) => finding.title)).toEqual([title]);
    expect(JSON.stringify(result)).not.toContain('priya');
  });
  it('asks again for half an address', async () => {
    await expect(checkJob('priya@tidewater')).rejects.toThrow('full email address');
  });
});

describe('a message', () => {
  it('quotes the warning words, worst first, with contacts hidden', async () => {
    await known('Tidewater', 'tidewater.example');
    const result = await checkJob(
      'Dear candidate, you are selected at Tidewater.\nWhatsApp HR Priya on +91 98765 43210.\nPay a refundable security deposit of ₹2,000 before joining.\nMail tidewater.hr@gmail.com',
    );
    expect(result).toMatchObject({ tone: 'stop', title: 'Do not pay or send documents' });
    expect(result.text).toContain('It asks for money. Speak');
    expect(result.findings.map(({ title, quote }) => [title, quote])).toEqual([
      ['It asks for money', 'Pay a refundable security deposit of ₹2,000 before joining.'],
      ['It moves you to a chat', 'WhatsApp HR Priya on xxxxx xxxxx.'],
      ['gmail.com is open to anyone', undefined],
    ]);
    expect(result.findings[2]?.text).toContain('their own website is tidewater.example');
    expect(JSON.stringify(result)).not.toMatch(/98765|tidewater\.hr/);
  });

  it('finds a domain with a word stuck to it, and one in another alphabet', async () => {
    await known('Tidewater', 'tidewater.com');
    expect(await titles('Write to priya@tidewater.com.Please hurry, last day today')).toEqual([
      'This email address is on Tidewater’s own domain',
    ]);
    const [title] = await titles('Write to priya@tіdewater.com before the last day');
    expect(title).toMatch(/^xn--.* \(written in another alphabet\) is not the website we know/);
  });

  it('says that finding nothing proves nothing', async () => {
    const result = await checkJob('We are hiring a product manager in Pune. Apply by Friday.');
    expect(result).toMatchObject({ tone: 'unknown', title: 'We could not confirm this job' });
    expect(result.text).toContain('does not prove the job is real');
    await expect(checkJob('hello')).rejects.toThrow('too short');
    await expect(checkJob('  ')).rejects.toThrow('Paste a message');
    await expect(checkJob({ text: 'x' })).rejects.toThrow('Paste a message');
  });

  it('is quick on a wall of text', async () => {
    const from = Date.now();
    for (const wall of ['a', 'fee ', '9 ', 'a@b.', 'xxx@a.', 'send ', 'https://a.example/ '])
      await checkJob(`Hello there, a job for you. ${wall.repeat(20_000)}`).catch(() => null);
    expect(Date.now() - from).toBeLessThan(5000);
  });
});

/** Never a trace of what one person keeps, nor of a company nobody at Rolish has looked at. */
describe('what strangers may not learn', () => {
  const ASKS = [
    'hr@secretco.example',
    'hr@secretco-careers.example',
    'https://jobs.secretco.example/pm',
    'https://secretco.example/pm?gh_jid=4012345',
    'https://boards.greenhouse.io/secretco/jobs/4012345',
    'You are selected at Secretco. Write to someone@gmail.com today.',
  ];
  const answers = async () => {
    forgetBoards();
    feed.set({ provider: 'greenhouse', boardToken: 'secretco' }, [
      fakeFeedRole({ externalId: '4012345' }),
    ]);
    return Promise.all(ASKS.map((text) => checkJob(text)));
  };

  it('answers the same whether or not such a company or job is on record', async () => {
    const asha = await createTestUser('asha');
    const before = await answers();
    const db = getPool();
    // Named by one candidate for themselves, with a job only they can see.
    await db.query(
      `INSERT INTO companies (name, website_domain, created_by_user_id, is_private) VALUES ('Secretco', 'secretco.example', $1, true)`,
      [asha],
    );
    const { rows } = await db.query<{ id: number }>('SELECT id FROM companies');
    await db.query(
      `INSERT INTO roles (company_id, provider, external_id, owner_user_id, title, india_fit, description_text,
         apply_url, content_hash, first_seen_at, last_seen_at)
       VALUES ($1, 'added', '4012345', $2, 'Hidden job', 'elsewhere', 'Work.', $3, repeat('0', 64), now(), now())`,
      [rows[0]?.id, asha, 'https://boards.greenhouse.io/secretco/jobs/4012345'],
    );
    expect(await answers()).toEqual(before);
    // Added by a hiring user, and waiting for review.
    await addCompany('Secretco', { createdBy: asha, domain: 'secretco.example' });
    expect(await answers()).toEqual(before);
    // On the curated list, but put on hold.
    const held = await known('Secretco', 'secretco.example', 'secretco');
    expect(await answers()).not.toEqual(before);
    await db.query(
      `UPDATE companies SET held_at = now(), hold_reason = 'other', held_by = 'test' WHERE id = $1`,
      [held],
    );
    expect(await answers()).toEqual(before);
  });

  it('gives no first-seen date from a job that belongs to one person', async () => {
    const asha = await createTestUser('asha');
    const company = await known('Tidewater', 'tidewater.example', 'tidewater');
    feed.set(BOARD, [fakeFeedRole({ externalId: '4012345' })]);
    const before = await checkJob(LINK);
    await getPool().query(
      `INSERT INTO roles (company_id, provider, external_id, owner_user_id, title, india_fit, description_text,
         apply_url, content_hash, first_seen_at, last_seen_at)
       VALUES ($1, 'added', '4012345', $2, 'Hidden job', 'elsewhere', 'Work.', $3, repeat('0', 64), now(), now())`,
      [company, asha, LINK],
    );
    expect(await checkJob(LINK)).toEqual(before);
    expect(JSON.stringify(before)).not.toContain('First seen');
  });
});
