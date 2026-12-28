import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll } from './helpers';

/** /check, for someone with no account who got a job message and is unsure. */

const MESSAGE = [
  'Dear candidate, you are selected.',
  'Pay a refundable security deposit of ₹2,000 before joining.',
  'WhatsApp Priya on +91 98765 43210 or mail priya.hr@gmail.com',
].join('\n');

test('paste a message, see the warning first, and send no contact', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(`${request.url()} ${request.postData() ?? ''}`);
  });
  await page.goto('/check');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await expect(
    page.getByTestId('what-to-do').getByRole('link', { name: 'Call 1930' }),
  ).toHaveAttribute('href', 'tel:1930');

  const check = page.getByRole('button', { name: 'Check it' });
  await expect(async () => {
    await check.click();
    await expect(page.getByText('Paste a message, link or email address.')).toBeVisible();
  }).toPass();

  const box = page.getByLabel('Job message, job link or recruiter’s email address');
  await box.fill(MESSAGE);
  await check.click();
  const answer = page.getByRole('heading', { name: 'Do not pay or send documents' });
  await expect(answer).toBeFocused();
  await expect(answer).toBeInViewport();
  await expect(page.getByTestId('check-finding')).toHaveCount(3);
  await expect(page.getByTestId('check-finding').first()).toContainText(
    'Pay a refundable security deposit of ₹2,000 before joining.',
  );
  await expect(page.getByTestId('check-add')).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  const all = sent.join('\n');
  expect(all).toContain('xxx@gmail.com');
  expect(all).not.toMatch(/priya\.hr|98765/);
  expect(page.url()).toMatch(/\/check$/);

  await page.getByRole('button', { name: 'Check another' }).click();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('');
  await expect(page.getByTestId('check-result')).toHaveCount(0);
});

test('a LinkedIn link: we cannot check it, what to do, and the way into the app', async ({
  page,
}) => {
  await page.goto('/check');
  const box = page.getByLabel('Job message, job link or recruiter’s email address');
  await expect(async () => {
    await box.fill('https://www.linkedin.com/jobs/view/4012345');
    await page.getByRole('button', { name: 'Check it' }).click();
    await expect(page.getByText('We cannot check jobs on LinkedIn')).toBeVisible();
  }).toPass();
  await expect(page.getByText(/does not prove the job is real/)).toBeVisible();
  await page.getByRole('link', { name: 'Add it to my jobs' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});
