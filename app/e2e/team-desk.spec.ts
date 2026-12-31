import { expect, test } from './test';
import { closeRole, isPhone, look } from './helpers';
import { seedDesk, signInTo } from './desk';

test('words typed for one candidate stay with that candidate', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const desk = seedDesk();
  await signInTo(desk, page, browser, baseURL as string);
  const [omar, rohan] = desk.applications;
  const at = (id: number) => `/hiring/messages?application=${id}`;
  const box = page.getByLabel('Message the candidate');
  const open = page.getByTestId('open-conversation');

  // Both have been written to, so both are in the list.
  for (const id of [omar, rohan]) {
    await page.goto(at(id));
    await box.fill('Thank you for your idea.');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(open.getByText('Thank you for your idea.')).toBeVisible();
    await expect(box).toHaveValue('');
  }
  const go = async (name: string) => {
    if (isPhone(page)) await page.goto('/hiring/messages');
    await page.getByTestId('conversation-row').filter({ hasText: name }).click();
    await expect(open).toContainText(name);
  };
  await go('Omar Sample');
  await box.fill('For Omar only.');
  await go('Rohan Example');
  await expect(box).toHaveValue('');
  await box.fill('For Rohan only.');
  // Each finds their own words again, also after a reload and on the application itself.
  await go('Omar Sample');
  await expect(box).toHaveValue('For Omar only.');
  await expect(page.getByTestId('unsaved-back')).toContainText('not sent');
  await page.goto(`/hiring/applications/${rohan}`);
  await expect(box).toHaveValue('For Rohan only.');
  // Sent: nothing of it is kept.
  await page.goto(at(omar));
  await expect(box).toHaveValue('For Omar only.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(box).toHaveValue('');
  await page.reload();
  await expect(box).toHaveValue('');

  // Somebody who said yes to an invitation is written to in the same way.
  const invitation = `/hiring/people/invitations?open=${desk.invitationId}`;
  const reply = page.getByTestId('invitation-reply').getByRole('textbox');
  await page.goto(invitation);
  await reply.fill('Could we talk on Friday?');
  await page.goto('/hiring');
  await page.goto(invitation);
  await expect(reply).toHaveValue('Could we talk on Friday?');
});

test('a shared link to a job that is closed, or to none, says so and leads on', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const desk = seedDesk();
  await signInTo(desk, page, browser, baseURL as string);
  await page.goto(`/hiring/roles/${desk.roleId}`);
  const code = /\/j\/([\w-]+)/.exec(await page.content())?.[1] as string;
  expect(code).toBeTruthy();
  await closeRole(page);

  const stranger = await (
    await browser.newContext({ baseURL, viewport: page.viewportSize() })
  ).newPage();
  const heading = stranger.getByRole('heading', { level: 1 });
  await stranger.goto(`/j/${code}`);
  await expect(heading).toHaveText('This job is closed');
  // The public job pages are off here, so the way on is to the start.
  await expect(stranger.getByRole('link', { name: 'Go to Rolish' })).toBeVisible();
  await look(stranger, 'share-closed');
  await stranger.goto('/j/nothing-like-this');
  await expect(heading).toHaveText('We could not find this job');
  await look(stranger, 'share-wrong');
  await stranger.context().close();

  // Opened again, the same address leads to the job.
  await page.getByRole('button', { name: 'Reopen role' }).click();
  await expect(page.getByText('Open again.')).toBeVisible();
  const again = await page.request.get(`/j/${code}/closed`, { maxRedirects: 0 });
  expect(again.status()).toBe(307);
  expect(again.headers().location).toBe(`/j/${code}`);
});
