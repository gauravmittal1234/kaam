import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, expect, test, type Page } from '@playwright/test';
import { Pool } from 'pg';
import { startPanel, type PanelWorld, type SitePage } from './panel-world';

/**
 * Makes the pictures of the side panel for the set-up page and the Chrome Web Store, from the
 * panel itself: `PICTURES=1 npm run test:e2e:extension -- panel-pictures.spec.ts`.
 *
 * The first is a real opening on Razorpay's own careers page. Its text is asked for when the
 * picture is made, so that what the panel says about it is true, and nothing is made once it has
 * closed. No person stands there. In every picture with a person the company is ours: Brindlecart.
 */
test.skip(process.env.PICTURES !== '1', 'Only when the pictures are to be made again.');

const APP = path.resolve(__dirname, '../src/modules/panel/pictures');
const STORE = path.resolve(__dirname, '../../docs/store/pictures');
const BOARD = 'https://job-boards.greenhouse.io';
const REAL = { board: 'razorpaysoftwareprivatelimited', id: 4749341005 };
const OURS = `${BOARD}/brindlecart/jobs/1001`;

const jobPage = (url: string, posting: { title: string } & Record<string, unknown>): SitePage => ({
  url,
  html: `<title>${posting.title}</title><h1>${posting.title}</h1><script type="application/ld+json">${JSON.stringify(
    {
      '@type': 'JobPosting',
      ...posting,
    },
  ).replaceAll('<', '\\u003c')}</script>`,
});

/** The real opening as it is today, from the address Greenhouse gives everybody for this. */
async function realJob(): Promise<SitePage> {
  const answer = await fetch(
    `https://boards-api.greenhouse.io/v1/boards/${REAL.board}/jobs/${REAL.id}`,
  );
  if (!answer.ok) throw new Error('That opening has closed: choose another real one.');
  const job = (await answer.json()) as {
    title: string;
    location: { name: string };
    content: string;
  };
  return jobPage(`${BOARD}/${REAL.board}/jobs/${REAL.id}`, {
    title: job.title,
    hiringOrganization: { name: 'Razorpay' },
    jobLocation: { address: { addressLocality: job.location.name } },
    description: job.content,
  });
}

const PAGES = {
  job: jobPage(OURS, {
    title: 'Senior Product Manager',
    hiringOrganization: { name: 'Brindlecart' },
    jobLocation: { address: { addressLocality: 'Bengaluru' } },
    description: `<p>Checkout and payments for small shops, from first idea to revenue.</p><ul>
      <li>Meet shop owners often and turn what they need into a plan.</li>
      <li>Run experiments, and read the numbers in SQL.</li></ul>`,
  }),
  post: {
    url: 'https://www.linkedin.com/feed/update/urn:li:activity:7100000000000000009/',
    html: `<title>Post</title><main><div data-urn="urn:li:activity:7100000000000000009">
      <a href="https://www.linkedin.com/in/example-person"><span class="update-components-actor__title"><span aria-hidden="true">Meera Iyer</span></span></a>
      <span class="update-components-actor__description">Head of Product at Brindlecart</span>
      <div class="update-components-text">We are hiring a Senior Product Manager in Bengaluru, to build for small shops.<br><br>You will own the product and its go-to-market, run experiments and talk to customers.<br><br>Apply on our careers page, or send me a message with two lines on what you have built.</div>
      <a href="${OURS}">Apply</a></div></main>`,
  },
} satisfies Record<string, SitePage>;

let real: SitePage;
let world: PanelWorld;
test.beforeAll(() => {
  mkdirSync(APP, { recursive: true });
  mkdirSync(STORE, { recursive: true });
  mkdirSync('test-results', { recursive: true });
});
test.beforeEach(async ({ baseURL }) => {
  real = await realJob();
  world = await startPanel(baseURL as string, [real, ...Object.values(PAGES)]);
});
test.afterEach(() => world.stop());

/** The example person, in words that fit a picture. */
async function dressUp(email: string): Promise<void> {
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test';
  if (!new URL(url).pathname.endsWith('_test')) throw new Error('Only on a test database.');
  const pool = new Pool({ connectionString: url });
  try {
    await pool.query(
      `UPDATE candidate_profiles SET full_name = 'Asha Rao'
        WHERE user_id = (SELECT id FROM users WHERE email = $1)`,
      [email],
    );
  } finally {
    await pool.end();
  }
}

const data = (file: string) => readFileSync(file).toString('base64');

/** One store picture: what it does in a few words, beside the panel over a plain page. */
async function store(page: Page, name: string, title: string, text: string, file: string) {
  const font = (weight: string) =>
    data(path.resolve(__dirname, `../../extension/panel/fonts/Inter-${weight}.ttf`));
  const face = (weight: string, value: number) =>
    `@font-face{font-family:Inter;font-weight:${value};src:url(data:font/ttf;base64,${font(weight)})}`;
  await page.setContent(`<style>${face('Regular', 400)}${face('SemiBold', 600)}
    *{box-sizing:border-box;margin:0}
    body{width:1280px;height:800px;overflow:hidden;background:#20238a;font:400 22px/32px Inter;color:#c9cbf5;position:relative}
    .words{position:absolute;left:72px;top:0;bottom:0;width:500px;display:grid;align-content:center;gap:20px}
    h1{font:600 48px/56px Inter;letter-spacing:-.025em;color:#fff;text-wrap:balance}
    p{text-wrap:pretty}
    .window{position:absolute;left:640px;top:64px;width:720px;height:800px;border-radius:16px 0 0 0;background:#fff;box-shadow:0 24px 64px rgba(8,9,40,.45);overflow:hidden}
    .chrome{height:44px;background:#eceef4;display:flex;align-items:center;gap:8px;padding:0 16px}
    .chrome i{width:10px;height:10px;border-radius:50%;background:#cbced9}
    .page{position:absolute;left:0;top:44px;width:200px;bottom:0;padding:32px 24px;display:grid;gap:14px;align-content:start}
    .page i{height:10px;border-radius:5px;background:#eceef4}.page i:first-child{height:22px;width:80%;background:#dfe1ea;margin-bottom:8px}
    .page i:nth-child(3n){width:70%}
    img{position:absolute;left:200px;top:44px;width:440px;border-left:1px solid #e2e4ec}
    small{position:absolute;left:72px;bottom:40px;font:400 15px/20px Inter;color:#c9cbf5}
    </style><div class="words"><h1>${title}</h1><p>${text}</p></div>
    <div class="window"><div class="chrome"><i></i><i></i><i></i></div>
    <div class="page">${'<i></i>'.repeat(26)}</div>
    <img src="data:image/png;base64,${data(file)}"></div><small>Example</small>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(STORE, `${name}.png`) });
}

test('make the pictures', async () => {
  test.setTimeout(240_000);
  const { panel, email, seed, connect, clickIconOn } = world;
  seed();
  await dressUp(email);
  await connect();
  await panel.setViewportSize({ width: 380, height: 640 });
  const take = async (name: string, folder = APP) => {
    // No button looks pressed or pointed at in a picture.
    await panel.mouse.move(0, 0);
    await panel.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await panel.waitForTimeout(400);
    const file = path.join(folder, `${name}.png`);
    await panel.screenshot({ path: file });
    return file;
  };

  await clickIconOn(PAGES.post);
  await expect(panel.getByText('Check it before you save')).toBeVisible();
  const post = await take('post');

  await clickIconOn(real);
  await expect(panel.locator('.fit')).toBeVisible();
  // For the set-up page a shorter one, so that the button is in it.
  await panel.setViewportSize({ width: 380, height: 500 });
  await take('job');
  await panel.setViewportSize({ width: 380, height: 640 });
  await panel.getByRole('button', { name: /more reasons?$/ }).click();
  const job = await take('job-long', 'test-results');

  await clickIconOn(PAGES.job);
  await expect(panel.locator('.fit')).toBeVisible();
  await panel.getByRole('button', { name: 'Save this job' }).click();
  await expect(panel.getByText('Saved from Greenhouse')).toBeVisible();
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  await panel.getByLabel('Their name').fill('Meera Iyer');
  await panel.getByLabel('Job title').fill('Head of Product');
  await panel.getByLabel('In 3 days').check({ force: true });
  await panel.getByRole('button', { name: 'Add to this job' }).click();
  await panel.getByRole('button', { name: 'Words to send to Meera Iyer' }).click();
  await expect(panel.getByLabel(/^Up to 300 letters/)).toHaveValue(/Meera/);
  await panel.evaluate(() => {
    const app = document.getElementById('app') as HTMLElement;
    const people = [...app.querySelectorAll('h2')].find(
      (h) => h.textContent === 'People on this job',
    );
    app.scrollTop += (people?.getBoundingClientRect().top ?? 0) - 110;
  });
  const person = await take('person');

  await panel.getByRole('tab', { name: 'Answers' }).click();
  await expect(panel.getByRole('heading', { name: 'Answers for forms' })).toBeVisible();
  // The address of the test person says nothing to anybody.
  await panel.evaluate(() => {
    for (const row of document.querySelectorAll('.answers li')) {
      if (/^(Email|Current company)/.test(row.textContent ?? '')) row.remove();
    }
  });
  const answers = await take('answers');

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await store(
    page,
    '1-save-a-job',
    'Save a job from the page you are on',
    'Naukri, IIMJobs, LinkedIn, Indeed or a company’s own careers page. See how it fits you before you save it.',
    job,
  );
  await store(
    page,
    '2-hiring-posts',
    'Save the openings people post themselves',
    'The job and the person who wrote about it are kept together. You check both first.',
    post,
  );
  await store(
    page,
    '3-hiring-manager',
    'Know who is hiring, and what to say',
    'Add the hiring manager to the job, set a reminder, and copy a short note. You send it yourself.',
    person,
  );
  await store(
    page,
    '4-answers',
    'Your answers, ready for every form',
    'Notice period, experience by skill and your resume. Press one to copy it.',
    answers,
  );
  await browser.close();
});
