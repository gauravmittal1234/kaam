import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, openRole, signInAsNew } from './helpers';
import { closeSheet, openPanel, sendPitchNow } from './pitch-panels';

const APP_DIR = path.resolve(__dirname, '..');
const ROLE = 'Senior Product Manager, Checkout';
const LIE = 'I also led a team of 40 at Lantern Labs.';

/** What a chat would answer: the same made-up draft our own fake AI writes, with its quotes. */
const fixtures = JSON.parse(readFileSync(path.join(APP_DIR, 'e2e/fixtures/llm.json'), 'utf8'));

function seedMatchesFor(email: string): void {
  execFileSync('npx', ['tsx', 'scripts/e2e-seed-matches.ts', email], {
    cwd: APP_DIR,
    env: {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test',
      LLM_ADAPTER: 'fake',
      FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json',
      LOG_LEVEL: 'error',
    },
    stdio: 'pipe',
    timeout: 60_000,
  });
}

/** Written from the brief: the id of each source is found by the words quoted from it. */
function answerTo(brief: string, extra = ''): string {
  const { idea: _, ...draft } = structuredClone(fixtures['pitch.write']);
  if (extra) draft.email.paragraphs[0] += ` ${extra}`;
  const idOf = (quote: string) => {
    const from = brief.slice(Math.max(0, brief.indexOf(quote)));
    return /\(end of ([^)]+)\)/.exec(from)?.[1] ?? 'profile';
  };
  const evidence = Object.entries(fixtures['pitch.claims'].evidence as Record<string, string>).map(
    ([sentence, quote]) => ({ sentence, sourceId: idOf(quote), quote }),
  );
  if (extra) {
    evidence.push({
      sentence: extra,
      sourceId: 'profile',
      quote: 'Led a team of 6 across design and engineering.',
    });
  }
  return `Here is the pitch:\n\n\`\`\`json\n${JSON.stringify({ ...draft, evidence, companyFacts: [] }, null, 2)}\n\`\`\`\nGood luck!`;
}

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  if (page.viewportSize()!.width < 600) await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.screenshot({
    path: `${process.env.SHOTS}/${name}-${page.viewportSize()!.width}.png`,
    fullPage: true,
  });
};

test('a candidate has their own AI write the pitch by copy and paste, and has one claim put right', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const email = await signInAsNew(page, browser, baseURL as string, 'own-ai');
  seedMatchesFor(email);

  // The setting, for every new draft.
  await page.goto('/connect-ai');
  const setting = page.getByTestId('writer-setting');
  await expect(setting.getByRole('radio', { name: /^Rolish/ })).toBeChecked();
  await setting.getByRole('radio', { name: /^My own AI/ }).check();
  await expect(page.getByText('Your own AI writes from now on.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '1-connect');

  await page.goto('/matches');
  await openRole(page, ROLE);
  await page
    .getByRole('link', { name: `Start pitch for ${ROLE}` })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole('radio', { name: /^My own AI/ })).toBeChecked();
  await expectNoSidewaysScroll(page);
  await shot(page, '2-start');
  await page.getByRole('button', { name: 'Get it ready for my AI' }).click();

  // Read and ready, with the brief to copy.
  const own = page.getByTestId('own-writing');
  await expect(own.getByRole('heading', { name: 'Ready for your AI to write' })).toBeVisible({
    timeout: 90_000,
  });
  await expectNoSidewaysScroll(page);
  await shot(page, '3-waiting');
  const pitchUrl = page.url();
  const brief = (await page.getByTestId('brief-text').textContent()) as string;
  if (process.env.SHOTS)
    (await import('node:fs')).writeFileSync(`${process.env.SHOTS}/brief.txt`, brief);
  expect(brief).not.toMatch(/Asha|42,00,000|careers@/);
  await own.getByText('Ask a connected app').click();
  await expect(own).toContainText('No app is connected yet');
  await shot(page, '4-ask');
  await own.getByText('Copy and paste').click();

  // It is a step for them, and not something Rolish is busy with.
  await page.goto('/tracker');
  const listed = page.getByTestId('tracker-row').filter({ hasText: ROLE });
  await expect(listed).toContainText('Ready for your AI');
  await expect(listed).not.toContainText(/Being written|minute or two/);
  await shot(page, '5-tracker');
  await page.goto(pitchUrl);

  // Something that is no draft at all: said plainly, and nothing is lost.
  const box = own.getByRole('textbox');
  await box.fill('Sorry, I cannot help with that.');
  await own.getByRole('button', { name: 'Check it and make my draft' }).click();
  await expect(own.getByRole('alert')).toContainText('We could not find a pitch in that');
  await expect(box).toHaveValue('Sorry, I cannot help with that.');
  await shot(page, '6-unread');

  // A claim that the profile does not hold is refused, with the reason and the nearest line.
  await box.fill(answerTo(brief, LIE));
  await own.getByRole('button', { name: 'Check it and make my draft' }).click();
  const refused = own.getByTestId('own-refused');
  await expect(refused.getByRole('heading', { name: 'One thing to fix' })).toBeVisible();
  await expect(refused).toContainText(LIE);
  await expect(refused).toContainText('Nearest line in your profile');
  await expect(own.getByTestId('copy-fixes')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '7-refused');
  // Nothing of it is in the pitch, and it is still here after a reload.
  await page.reload();
  await expect(refused).toContainText(LIE);

  await box.fill(answerTo(brief));
  await own.getByRole('button', { name: 'Check it and make my draft' }).click();
  await expect(page.getByTestId('pitch-status')).toHaveText('Needs your review');
  await expect(page.getByTestId('email-body')).toContainText('I cut checkout drop-off');
  await expect(page.getByTestId('email-body')).not.toContainText('team of 40');
  // Who wrote it, and what our check can and cannot tell.
  await expect(page.getByTestId('doc-email')).toContainText('Written by your AI');
  await expect(page.getByTestId('own-ai-note')).toBeVisible();
  await expect(page.getByTestId('send-to')).toBeEnabled();
  await expectNoSidewaysScroll(page);
  await shot(page, '8-review');

  // Sent by the person, to somebody they name. The follow-up is for their own AI too.
  await openPanel(page, 'People');
  const people = page.getByTestId('recipients');
  const unique = `${Date.now()}`;
  for (const [type, name] of [
    ['hiring_manager', 'Priya Example'],
    ['founder', 'Farah Example'],
  ] as const) {
    const add = people.getByRole('button', { name: 'Add someone' });
    if (await add.isVisible()) await add.click();
    await people.getByLabel('Who is this?').selectOption(type);
    await people.getByLabel('Their name').fill(name);
    await people
      .getByLabel(/Their work email/)
      .fill(`${name.split(' ')[0]!.toLowerCase()}.${unique}@tidewater.example`);
    await people.getByRole('button', { name: 'Add this person' }).click();
    await expect(people.getByTestId('recipient').filter({ hasText: name })).toBeVisible();
  }
  await closeSheet(page);
  await sendPitchNow(page);
  await expect(page.getByTestId('sent')).toContainText('priya.', { timeout: 60_000 });
  await page.goto(`/tracker/${new URL(pitchUrl).pathname.split('/').pop()}#follow-ups`);
  const followUp = page.getByTestId('follow-up').first();
  await expect(followUp).toContainText('Your own AI writes it');
  await expect(followUp.getByTestId('copy-message-brief')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '10-follow-up');
  await followUp.getByLabel('Paste what it wrote').fill('Hi,\n\nIs the checkout idea of use?');
  await followUp.getByRole('button', { name: 'Make it my draft' }).click();
  await expect(followUp).toHaveAttribute('data-status', 'needs_approval');
  await expect(followUp).toContainText('Hi Farah,');
  await expect(followUp).toContainText('Is the checkout idea of use?');

  // Interview preparation has a brief as well.
  await page.goto('/prep/new');
  await expect(page.getByTestId('copy-prep-brief')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '9-prep');
});
