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

test('a colleague is taken off the team and let back, and emails are switched off', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const desk = seedDesk();
  // The colleague is signed in elsewhere while it happens.
  const other = await (
    await browser.newContext({ baseURL, viewport: page.viewportSize() })
  ).newPage();
  await signInTo({ ...desk, email: desk.colleague }, other, browser, baseURL as string);
  await signInTo(desk, page, browser, baseURL as string);

  await page.goto('/hiring/team');
  await look(page, 'team');
  const ravi = page.getByTestId('team-list').getByRole('listitem').filter({ hasText: 'Ravi' });
  await ravi.getByRole('button', { name: /^Take off/ }).click();
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText('signed out at once');
  await look(page, 'team-take-off');
  await question.getByRole('button', { name: 'Take off the team' }).click();
  await expect(ravi).toHaveCount(0);
  await expect(page.getByTestId('team-removed')).toContainText('Ravi Example');
  await look(page, 'team-removed');
  await other.goto('/hiring/applicants');
  await expect(other).toHaveURL(/\/sign-in/);
  await other.context().close();
  await page.getByRole('button', { name: /^Let back/ }).click();
  await expect(page.getByTestId('team-removed')).toHaveCount(0);

  await page.goto('/hiring/account');
  const emails = page.getByRole('switch', { name: 'New applicants and messages' });
  await expect(emails).toBeChecked();
  // The switch itself lies over its picture.
  await emails.click({ force: true });
  await expect(page.getByText('Emails off')).toBeVisible();
  await page.reload();
  await expect(emails).not.toBeChecked();
  await look(page, 'account');
});

test('the company is put right, and says when that means a new review', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const desk = seedDesk();
  await signInTo(desk, page, browser, baseURL as string);
  await page.goto('/hiring/verify');
  await page.getByRole('button', { name: 'See it as a candidate' }).click();
  await expect(page.getByRole('dialog')).toContainText('Reviewed by Rolish');
  await look(page, 'company-seen');
  await page.keyboard.press('Escape');

  const edit = page.getByRole('button', { name: 'Edit company' });
  const form = page.getByRole('dialog', { name: 'About your company' });
  await edit.click();
  await form.getByLabel('Industry').click();
  await look(page, 'company-industry');
  await form.getByRole('option', { name: 'Other' }).click();
  await form.getByLabel('Funding').fill('family');
  await form.getByRole('option', { name: 'Family owned' }).click();
  await form.getByLabel('Based in').fill('Jaip');
  await form.getByRole('option', { name: 'Jaipur', exact: true }).click();
  await expect(form).not.toContainText('checks a new name');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText('Family owned')).toBeVisible();
  await expect(page.getByText('Reviewed by Rolish').first()).toBeVisible();

  await edit.click();
  await form.getByLabel('Company name').fill(`Another ${desk.email.split('@')[0]}`);
  await expect(form).toContainText('Rolish checks a new name or website first');
  await look(page, 'company-edit');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Not reviewed yet').first()).toBeVisible();
  await look(page, 'company-review');
});

test('a note is changed, an invited talk is under Messages, and the other side says why', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const desk = seedDesk();
  await signInTo(desk, page, browser, baseURL as string);
  await page.goto('/hiring/applicants');
  await look(page, 'applicants');
  await page.goto('/hiring/messages');
  await expect(page.getByTestId('invited-row')).toBeVisible();
  await look(page, 'messages');
  await page.goto(`/hiring/people/invitations?open=${desk.invitationId}`);
  await look(page, 'invitation');
  await page.goto(`/hiring/roles/new?from=${desk.roleId}`);
  await expect(page.getByLabel('Role title')).toHaveValue('Senior Product Manager');
  await look(page, 'role-copy');
  // The other side is one address away, and says why it is not shown.
  await page.goto('/matches');
  await expect(page).toHaveURL(/\/hiring\?side=other$/);
  await expect(page.getByTestId('other-side')).toContainText('This email is for hiring');
  await look(page, 'other-side');
  await page.getByTestId('other-side').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('other-side')).toHaveCount(0);

  await page.goto(`/hiring/applications/${desk.applications[0]}`);
  await page.getByRole('tab', { name: /^Notes/ }).click();
  await page.getByLabel('Add a private note').fill('Strong on ledgers.');
  await page.getByRole('button', { name: 'Save note' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByTestId('note-edit').getByRole('textbox').fill('Strong on ledgers and SQL.');
  await page.getByTestId('note-edit').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Strong on ledgers and SQL.')).toBeVisible();
  await look(page, 'application');
});
