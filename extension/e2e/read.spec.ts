import { build } from 'esbuild';
import { expect, test, type Page } from '@playwright/test';
import type { PageReading } from '../panel/read/rules';
import { PAGES } from './pages';

/** The reader in a real browser, on pages written for this test. Every request is answered here. */
let script = '';
test.beforeAll(async () => {
  const { outputFiles } = await build({
    absWorkingDir: new URL('..', import.meta.url).pathname,
    entryPoints: ['panel/page.ts'],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'rolishPage',
  });
  script = outputFiles[0]?.text ?? '';
});

async function open(page: Page, name: keyof typeof PAGES) {
  const { url, html } = PAGES[name];
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
  );
  await page.goto(url);
}
const read = (page: Page) => page.evaluate(`${script}; rolishPage.read()`) as Promise<PageReading>;

test('Naukri: from the parts of its page', async ({ page }) => {
  await open(page, 'naukri');
  const before = await page.content();
  const { kind, site, job } = await read(page);
  expect({ kind, site }).toEqual({ kind: 'job', site: 'Naukri' });
  expect(job).toMatchObject({
    title: 'Senior Product Manager',
    company: 'Brindlecart',
    places: 'Bengaluru',
    pay: '30-45 Lacs P.A.',
    experience: '5 - 8 years',
    link: 'https://www.naukri.com/job-listings-senior-product-manager-brindlecart-bengaluru-5-to-8-years-301',
  });
  expect(job?.description).toContain('• Talk to ten customers a month.');
  expect(job?.description).not.toContain('Similar jobs');
  // It looked and left nothing.
  expect(await page.content()).toBe(before);
});

test('IIMJobs: from the title and the heading over the text', async ({ page }) => {
  await open(page, 'iimjobs');
  expect((await read(page)).job).toMatchObject({
    title: 'Senior Product Manager - Supply',
    company: 'Brindlecart',
    places: 'Bangalore',
    experience: '5 to 8 years',
    source: { site: 'IIMJobs' },
  });
});

test('a career page: from its structured data, escaped twice', async ({ page }) => {
  await open(page, 'careers');
  const { job } = await read(page);
  expect(job).toMatchObject({
    title: 'Data Analyst',
    company: 'Swiggy',
    pay: '₹18,00,000 to ₹25,00,000 a year',
    link: 'https://careers.swiggy.com/roles/data-analyst?gh_jid=77',
  });
  expect(job?.description).toBe('Work on delivery times.\n\n• Write SQL every day and explain it.');
});

test('data left from the job before is not used', async ({ page }) => {
  await open(page, 'stale');
  expect((await read(page)).job).toMatchObject({ title: 'Product Designer', company: 'Zepto' });
});

test('a list of jobs is not read', async ({ page }) => {
  await open(page, 'list');
  expect(await read(page)).toMatchObject({ kind: 'list', job: null });
});

test('LinkedIn: the open job and who hires for it, not the list beside it', async ({ page }) => {
  await open(page, 'linkedinJob');
  const { job, person } = await read(page);
  expect(job).toMatchObject({
    title: 'Senior Product Manager',
    company: 'Brindlecart',
    places: 'Bengaluru, Karnataka, India',
    link: 'https://www.linkedin.com/jobs/view/4012345678/',
  });
  expect(person).toMatchObject({
    name: 'Meera Sample',
    title: 'Head of Product',
    company: 'Brindlecart',
    profileUrl: 'https://www.linkedin.com/in/meera-sample',
  });
});

test('LinkedIn, the newer page: read by the order of its parts', async ({ page }) => {
  await open(page, 'linkedinNew');
  expect((await read(page)).job).toMatchObject({
    title: 'Head of Product, Lending',
    company: 'Brindlecart',
    places: 'Greater Delhi Area',
    workMode: 'remote',
    jobType: 'full_time',
    link: 'https://www.linkedin.com/jobs/view/4098765432/',
  });
});

test('LinkedIn: a hiring post with its author', async ({ page }) => {
  await open(page, 'post');
  const { kind, job, person } = await read(page);
  expect(kind).toBe('post');
  expect(job).toMatchObject({
    title: 'Senior Product Manager',
    company: 'Brindlecart',
    places: 'Bengaluru',
    pay: '30-45 LPA',
    source: {
      isPost: true,
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:7100000000000000001/',
    },
  });
  expect(job?.source.howToApply).toContain('hiring@brindlecart.example');
  expect(job?.description).not.toMatch(/Interested!|Like/);
  expect(person).toMatchObject({ name: 'Meera Sample', email: 'hiring@brindlecart.example' });
});

test('LinkedIn: on the feed, only the post whose words are selected', async ({ page }) => {
  await open(page, 'feed');
  expect(await read(page)).toMatchObject({ kind: 'unknown', job: null, person: null });
  await page.evaluate(() =>
    getSelection()?.selectAllChildren(document.getElementById('chosen') as HTMLElement),
  );
  expect(await read(page)).toMatchObject({
    kind: 'post',
    url: 'https://www.linkedin.com/feed/update/urn:li:activity:7100000000000000006/',
    job: { title: 'Growth Manager', company: 'Zepto', places: 'Mumbai' },
    person: { name: 'Second One' },
  });
});

test('LinkedIn: a profile', async ({ page }) => {
  await open(page, 'profile');
  expect(await read(page)).toMatchObject({
    kind: 'profile',
    job: null,
    person: {
      name: 'Meera Sample',
      title: 'Head of Product',
      company: 'Brindlecart',
      profileUrl: 'https://www.linkedin.com/in/meera-sample',
    },
  });
});

test('LinkedIn, the newer page of a profile: what they do and where', async ({ page }) => {
  await open(page, 'profileNew');
  expect((await read(page)).person).toMatchObject({
    name: 'Meera Sample',
    title: 'Management Trainee',
    company: 'Brindlecart',
  });
});

test('LinkedIn: a profile whose line names no company they work at now', async ({ page }) => {
  await open(page, 'profileJob');
  expect((await read(page)).person).toMatchObject({
    title: 'Group Product Manager',
    company: 'Brindlecart',
  });
});

test('any other page: nothing of it is taken', async ({ page }) => {
  await open(page, 'inbox');
  const reading = await read(page);
  expect(reading).toMatchObject({ kind: 'unknown', job: null, person: null });
  expect(JSON.stringify(reading)).not.toMatch(/bank|token/);
});
