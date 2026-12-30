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

test('from an approved job to the end, on every kind of site', async () => {
  const { app, panel, sent, context, serve, hold } = world;

  await test.step('Naukri: the first press is theirs', async () => {
    serve(naukri(1), 'naukri', 'ok');
    const address = await approve(world, naukri(1));
    await look(world);
    const tab = await signed(world, 'Press Apply yourself, Rolish does the rest');
    await expect(panel.locator('.site')).toContainText('Waits until you have sent the open one');
    expect(sent).toEqual([]);
    await tab.locator('#apply-button').click();
    // Nobody has answered this question yet. What the chat still asks they write there.
    await tab.getByText('30 days', { exact: true }).click();
    await tab.getByText('Save', { exact: true }).click();
    await expect(tab.getByText('What is your current company?')).toBeVisible();
    await tab.locator('.textArea').fill('Northwind Bazaar');
    await tab.getByText('Save', { exact: true }).click();
    await expect.poll(() => sent.length).toBe(1);
    await applied(address);
  });

  await test.step('Naukri: Rolish presses, stops for a question, and goes on without a second press', async () => {
    serve(naukri(2), 'naukri', 'question');
    const address = await approve(world, naukri(2), 'Senior ');
    let presses = 0;
    await context.exposeFunction('pressed', () => (presses += 1));
    await look(world);
    await expect(panel.getByText('What is your notice period?')).toBeVisible({ timeout: 40_000 });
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
  });

  await test.step('Naukri: the next one goes by itself, with the answers from before', async () => {
    serve(naukri(3), 'naukri', 'question');
    const address = await approve(world, naukri(3), 'Lead ');
    await look(world);
    await expect.poll(() => sent.length, { timeout: 40_000 }).toBe(3);
    await applied(address);
  });

  await test.step('LinkedIn leads on to Greenhouse, which is on: it counts there', async () => {
    await app.goto('/ready/sites');
    await app.getByRole('button', { name: /^Company pages/ }).click();
    await app.getByRole('button', { name: 'Allow', exact: true }).click();
    const link = 'https://www.linkedin.com/jobs/view/4100200301/';
    serve(link, 'linkedin', 'follow');
    const address = await approve(world, link, 'Principal ');
    await look(world);
    // Their profile here has no phone number, so the form's question comes to Rolish first.
    await expect(panel.getByText('Answer in Rolish')).toBeVisible({ timeout: 60_000 });
    await app.bringToFront();
    await app.goto(address);
    const needs = app.getByTestId('needs-you');
    await needs.getByLabel('Country').selectOption('India +91');
    await needs.getByLabel('Phone').fill('+919876543210');
    await needs.getByRole('button', { name: 'Save and go on' }).click();
    await expect(needs).toHaveCount(0);
    await look(world);
    await expect.poll(() => sent.length, { timeout: 60_000 }).toBe(4);
    expect(sent[3]).toHaveProperty('first_name');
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
    await app.getByRole('button', { name: /^Company pages/ }).click();
    await app.getByRole('button', { name: 'Turn off' }).click();
    await expect(app.getByText('Off. Nothing more goes out there.')).toBeVisible();
    open();
    await expect(
      panel.getByText('This job is applied for on another site. Open it and apply there.'),
    ).toBeVisible({
      timeout: 60_000,
    });
    expect(sent).toHaveLength(4);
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
    await expect.poll(() => sent.length).toBe(5);
    await app.bringToFront();
    await expect(async () => {
      await app.goto(address);
      await expect(app.getByRole('main')).toContainText('You told us so.', { timeout: 3000 });
    }).toPass({ timeout: 60_000 });
  });
});
