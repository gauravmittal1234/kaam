/** Both halves at once: from "Apply for me" in Rolish to the end, on our own copies of the forms. */
import { expect, test } from '@playwright/test';
import { CITIES, QUESTION } from '../e2e/forms';
import { approve, look, openWorld, signed, type World } from './world';

let world: World;
test.beforeEach(async ({ baseURL }) => {
  world = await openWorld(baseURL as string);
});
test.afterEach(async ({ baseURL: _ }, info) => {
  // What stood in every tab says more than the line that failed.
  if (info.status !== info.expectedStatus) {
    for (const tab of world.context.pages()) {
      const text = await tab
        .locator('body')
        .innerText()
        .catch(() => '');
      const sign = await tab
        .locator('rolish-sign')
        .innerText({ timeout: 500 })
        .catch(() => '');
      process.stdout.write(`\n--- ${tab.url()} [${sign}]\n${text.slice(0, 700)}\n`);
    }
  }
  await world.close();
});

const naukri = (n: number) =>
  `https://www.naukri.com/job-listings-growth-product-manager-harbourline-foods-pune-30122650${1000 + n}`;
const applied = async (address: string) => {
  await world.app.bringToFront();
  await expect(async () => {
    await world.app.goto(address);
    await expect(world.app.getByRole('heading', { name: 'You applied' })).toBeVisible({
      timeout: 3000,
    });
  }).toPass({ timeout: 60_000 });
};

/** It ended without being sent. */
const isOver = async (address: string) => {
  await expect(async () => {
    await world.app.goto(address);
    await expect(world.app.getByRole('button', { name: 'Apply for me' })).toBeVisible({
      timeout: 3000,
    });
  }).toPass({ timeout: 90_000 });
};
/** Theirs, with the date and time in India: a new name for every upload. */
const OURS = /^Asha-Sample-Resume-\d{1,2}[A-Z][a-z]{2}-\d{6}\.pdf$/;
const USUAL_FILE = 'My usual resume.pdf';
const USUAL = /^My usual resume-\d{1,2}[A-Z][a-z]{2}-\d{6}\.pdf$/;

test('Naukri: from one try of the resume to what Rolish sends by itself, and every stop', async () => {
  const { app, panel, sent, context, serve, profile } = world;
  const names = () => profile.uploads.map(({ name }) => name);
  const settings = async () => {
    await app.bringToFront();
    await app.goto('/ready/sites?site=naukri');
  };
  /** Theirs is on the profile again, and Rolish says so. */
  const isBack = async () => {
    await look(world);
    await expect.poll(() => names().at(-1), { timeout: 60_000 }).toMatch(USUAL);
    await expect(panel.getByText('Your usual resume is back on Naukri.')).toBeVisible({
      timeout: 60_000,
    });
    expect(profile.fileName).toMatch(USUAL);
    await expect(async () => {
      await settings();
      await expect(app.getByText(/Your usual one went back on/)).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 40_000 });
  };
  const goOn = async () => {
    await panel.bringToFront();
    const button = panel.getByRole('button', { name: 'Go on', exact: true });
    if (await button.isVisible()) await button.click();
  };

  await test.step('one update alone: nobody gets anything', async () => {
    await settings();
    await app.getByLabel(/Update my Naukri resume/).check();
    await app.getByTestId('usual-resume-file').setInputFiles({
      ...{ name: USUAL_FILE, mimeType: 'application/pdf' },
      buffer: Buffer.from('%PDF-1.4 the usual one'),
    });
    await expect(app.getByLabel(/My usual resume\.pdf/)).toBeChecked();
    await app.getByRole('button', { name: 'Allow', exact: true }).click();
    await app.getByRole('button', { name: 'Update my Naukri resume now' }).click();
    await expect(app.getByText('Your Naukri resume will be updated')).toBeVisible();
    await look(world);
    await expect(panel.getByText(/^The resume update works/)).toBeVisible({ timeout: 60_000 });
    expect(names()).toEqual([expect.stringMatching(OURS)]);
    await settings();
    await expect(app.getByText('It worked. Look at your Naukri profile')).toBeVisible();
    await app.getByRole('button', { name: 'Put my usual one back' }).click();
    await expect(app.getByText('Your usual one goes back next')).toBeVisible();
    await isBack();
    expect(names()).toHaveLength(2);
    expect(sent).toEqual([]);
  });

  await test.step('the first application: the resume first, and the press is theirs', async () => {
    serve(naukri(1), 'naukri', 'ok');
    const address = await approve(world, naukri(1));
    await look(world);
    const tab = await signed(world, 'Press Apply yourself, Rolish does the rest');
    expect(names()).toHaveLength(3);
    expect(profile.fileName).toMatch(OURS);
    expect(sent).toEqual([]);
    await tab.locator('#apply-button').click();
    await tab.getByText('30 days', { exact: true }).click();
    await tab.getByText('Save', { exact: true }).click();
    await expect(tab.getByText('What is your current company?')).toBeVisible();
    await tab.locator('.textArea').fill('Northwind Bazaar');
    await tab.getByText('Save', { exact: true }).click();
    await expect.poll(() => sent.length).toBe(1);
    await applied(address);
    await isBack();
    expect(names()).toHaveLength(4);
  });

  await test.step('Rolish presses, stops for a question, and goes on: no second press or upload', async () => {
    serve(naukri(2), 'naukri', 'question');
    const address = await approve(world, naukri(2), 'Senior ');
    let presses = 0;
    await context.exposeFunction('pressed', () => (presses += 1));
    await look(world);
    await expect(panel.getByText('What is your notice period?')).toBeVisible({ timeout: 60_000 });
    const tab = context.pages().find((page) => page.url().startsWith(naukri(2)));
    await tab?.evaluate(() =>
      document
        .querySelector('#apply-button')
        ?.addEventListener('click', () => (window as unknown as { pressed(): void }).pressed()),
    );
    const needs = app.getByTestId('needs-you');
    for (const [question, answer] of [
      ['What is your notice period?', '30 days'],
      [QUESTION, CITIES[1] as string],
    ] as const) {
      await expect(panel.getByText(question)).toBeVisible({ timeout: 40_000 });
      expect(sent).toHaveLength(1);
      await app.bringToFront();
      await app.goto(address);
      await needs.getByLabel(question).selectOption(answer);
      await needs.getByRole('button', { name: 'Save and go on' }).click();
      await expect(needs).toHaveCount(0);
      await look(world);
    }
    await expect.poll(() => sent.length, { timeout: 40_000 }).toBe(2);
    expect(sent[1]).toMatchObject({ [QUESTION]: CITIES[1] });
    await applied(address);
    expect(presses).toBe(0);
    await isBack();
    expect(names()).toHaveLength(6);
  });

  await test.step('the next one goes by itself, with the answers from before', async () => {
    serve(naukri(3), 'naukri', 'question');
    const address = await approve(world, naukri(3), 'Lead ');
    await look(world);
    await expect.poll(() => sent.length, { timeout: 60_000 }).toBe(3);
    await applied(address);
    await isBack();
    expect(names()).toHaveLength(8);
    // The page is the only proof, so no two uploads of a day look the same.
    expect(names().filter((name) => OURS.test(name))).toHaveLength(4);
    expect(names().filter((name) => USUAL.test(name))).toHaveLength(4);
    expect(new Set(names()).size).toBe(8);
  });

  let count = 3;
  for (const [kind, said, uploads] of [
    ['ignores', 'Naukri does not show the new resume. Nothing was sent.', 1],
    ['sign-in', 'Sign in there, then go on.', 0],
    ['code', 'The page asks for a code. Type it there.', 0],
  ] as const) {
    await test.step(`${kind} on the profile: no application`, async () => {
      const before = names().length;
      count += 1;
      serve(naukri(count), 'naukri', 'question');
      const address = await approve(
        world,
        naukri(count),
        `${['Staff', 'Chief', 'Group'][count - 4]} `,
      );
      profile.kind = kind;
      await look(world);
      await expect(panel.getByText(said)).toBeVisible({ timeout: 90_000 });
      expect(names()).toHaveLength(before + uploads);
      profile.kind = 'ok';
      await app.bringToFront();
      await app.goto(address);
      await app.getByRole('button', { name: 'Skip this job' }).click();
      await expect(app.getByTestId('needs-you')).toHaveCount(0);
      await isBack();
      expect(sent).toHaveLength(3);
    });
  }

  await test.step('stopped on the profile page: nothing goes, and theirs comes back', async () => {
    serve(naukri(7), 'naukri', 'question');
    await approve(world, naukri(7), 'Deputy ');
    profile.kind = 'ignores';
    const before = names().length;
    await look(world);
    const tab = await signed(world, 'Rolish is updating your resume here');
    await expect.poll(() => names().length).toBe(before + 1);
    await tab.getByRole('button', { name: 'Stop' }).click();
    await expect(
      panel.getByText('Your usual resume goes back on Naukri when you go on.'),
    ).toBeVisible({ timeout: 40_000 });
    profile.kind = 'ok';
    await goOn();
    await isBack();
    expect(sent).toHaveLength(3);
  });

  await test.step('switched off on the way: Rolish answers 409, nothing goes, theirs comes back', async () => {
    let open = () => {};
    serve(naukri(8), 'naukri', 'question');
    const address = await approve(world, naukri(8), 'Interim ');
    const before = names().length;
    profile.kind = 'ok';
    // From the upload on no page of Naukri comes, until it is switched off.
    profile.given = () => {
      world.hold.set('www.naukri.com', new Promise((done) => (open = done)));
      delete profile.given;
    };
    await look(world);
    await expect.poll(() => names().length, { timeout: 60_000 }).toBe(before + 1);
    await settings();
    await app.getByRole('button', { name: 'Turn off' }).click();
    await expect(app.getByText('Off. Nothing more goes out there.')).toBeVisible();
    open();
    await isOver(address);
    await look(world);
    await goOn();
    await expect.poll(() => profile.fileName, { timeout: 60_000 }).toMatch(USUAL);
    expect(sent).toHaveLength(3);
  });
});

test('from an approved job to the end, on the other kinds of site', async () => {
  const { app, panel, sent, serve, hold } = world;

  await test.step('LinkedIn leads on to Greenhouse, which is on: it counts there', async () => {
    await app.goto('/ready/sites');
    await app.getByRole('button', { name: /Company pages/ }).click();
    await app.getByRole('button', { name: 'Allow', exact: true }).click();
    const link = 'https://www.linkedin.com/jobs/view/4100200301/';
    serve(link, 'linkedin', 'follow');
    const address = await approve(world, link, 'Principal ');
    await look(world);
    // Their profile here has no phone number, so the form's questions come to Rolish first.
    await expect(panel.getByText('Answer in Rolish')).toBeVisible({ timeout: 60_000 });
    await app.bringToFront();
    await app.goto(address);
    const needs = app.getByTestId('needs-you');
    await needs.getByLabel('Country').selectOption('India +91');
    await needs.getByLabel('Phone').fill('+919876543210');
    await needs.getByLabel('What is your notice period?').selectOption('30 days');
    await needs.getByRole('button', { name: 'Save and go on' }).click();
    await expect(needs).toHaveCount(0);
    await look(world);
    await expect.poll(() => sent.length, { timeout: 60_000 }).toBe(1);
    expect(sent[0]).toHaveProperty('first_name');
    await applied(address);
    // Nothing has gone through on LinkedIn itself, so the first press there is still theirs.
    await look(world);
    await expect(panel.locator('.site').filter({ hasText: 'LinkedIn' })).toContainText(
      'You send the first one',
    );
  });

  await test.step('switched off while the form opens: 409, and nothing is pressed', async () => {
    let open = () => {};
    hold.set('job-boards.greenhouse.io', new Promise((done) => (open = done)));
    const link = 'https://www.linkedin.com/jobs/view/4100200302/';
    serve(link, 'linkedin', 'follow');
    const address = await approve(world, link, 'Staff ');
    await look(world);
    await expect(panel.getByText('Going to the company page')).toBeVisible({ timeout: 40_000 });
    await app.bringToFront();
    await app.goto('/ready/sites');
    await app.getByRole('button', { name: /Company pages/ }).click();
    await app.getByRole('button', { name: 'Turn off' }).click();
    await expect(app.getByText('Off. Nothing more goes out there.')).toBeVisible();
    open();
    await expect(
      panel.getByText('This job is applied for on another site. Open it and apply there.'),
    ).toBeVisible({
      timeout: 60_000,
    });
    expect(sent).toHaveLength(1);
    await app.goto(address);
    await expect(app.getByTestId('needs-you')).toBeVisible();
  });

  await test.step('Foundit: they apply by hand, and say that it went', async () => {
    const link = 'https://www.foundit.in/job/growth-product-manager-harbourline-30122651';
    serve(link, 'foundit', 'ok');
    const address = await approve(world, link, 'Associate ');
    await look(world);
    const goOn = panel.getByRole('button', { name: 'Go on', exact: true });
    if (await goOn.isVisible()) await goOn.click();
    const tab = await signed(world, 'Press Apply, Rolish helps you fill in');
    await tab.getByRole('button', { name: 'Apply now' }).click();
    await expect(tab.getByLabel('Full name')).not.toHaveValue('');
    await tab.getByRole('button', { name: 'Next' }).click();
    await tab.getByRole('button', { name: 'Submit' }).click();
    await expect(tab.getByText('Did it go through?')).toBeVisible();
    await tab.getByRole('button', { name: 'Yes' }).click();
    await expect.poll(() => sent.length).toBe(2);
    await app.bringToFront();
    await expect(async () => {
      await app.goto(address);
      await expect(app.getByRole('main')).toContainText('You told us so.', { timeout: 3000 });
    }).toPass({ timeout: 60_000 });
  });
});
