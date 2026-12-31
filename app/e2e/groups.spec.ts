import { expect, test, type Browser, type Page } from './test';
import { expectNoSidewaysScroll, signInAsNew, openMore, isPhone } from './helpers';

/** A second signed-in person, in their own browser context. */
async function newPerson(
  browser: Browser,
  baseURL: string,
  label: string,
  kind: 'candidate' | 'hiring' = 'candidate',
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await signInAsNew(page, browser, baseURL, label, kind);
  return { page, close: () => context.close() };
}

async function writePost(page: Page, text: string): Promise<void> {
  const composer = page.getByTestId('composer-post');
  await composer.getByLabel('Write a post').fill(text);
  await composer.getByRole('button', { name: 'Post', exact: true }).click();
}

test.describe('Groups: candidates share with each other, and hiring teams cannot see any of it', () => {
  test('an invite-only group: join by link, post, comment, report, and a moderator removes; a hiring account is refused everywhere', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(300_000);
    const groupName = `Payments PMs ${Date.now()}`;
    await signInAsNew(page, browser, baseURL!, 'group-owner');

    // The owner creates an invite-only group.
    await page.goto('/groups');
    await expect(page.getByRole('heading', { level: 1, name: 'Groups' })).toBeVisible();
    await expect(page.getByTestId('grievance-note')).toContainText('Use Report');
    await expectNoSidewaysScroll(page);
    await page.getByRole('link', { name: 'Something else' }).click();
    await page.getByLabel('Group name').fill(groupName);
    await page.getByLabel('What is it for? (optional)').fill('Roles and interview notes.');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByLabel('Product', { exact: true }).check();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByLabel(/Invite only/)).toBeChecked();
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'Create group' }).click();
    await expect(page).toHaveURL(/\/groups\/\d+$/);
    const groupPath = new URL(page.url()).pathname;
    await expect(page.getByRole('heading', { level: 1, name: groupName })).toBeVisible();
    // With nobody to read it there is no box to write in: inviting is the one thing to do.
    await expect(page.getByTestId('only-you')).toContainText('Only you are here so far');
    await expect(page.getByRole('button', { name: 'Invite friends' })).toHaveCount(1);
    await expect(page.getByTestId('composer-post')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Your menu, you are in Groups' })).toBeVisible();

    // An invite-only group is not listed among open groups.
    await page.goto('/groups/browse');
    await expect(page.getByText(groupName)).toHaveCount(0);

    // The owner makes an invite link. It is shown once.
    await page.goto(`${groupPath}/manage`);
    if (isPhone(page)) {
      // The one button stands at the foot from the start, whatever is above it.
      const save = page.getByRole('button', { name: 'Save', exact: true });
      await expect(save).toBeInViewport({ ratio: 1 });
      await expectNoSidewaysScroll(page);
      await save.click();
      await expect(page.getByText('Saved.').filter({ visible: true })).toHaveCount(1);
    }
    await page.getByRole('button', { name: 'Invite people' }).click();
    await page.getByTestId('make-invite').click();
    const link = (await page.getByTestId('invite-link').innerText()).trim();
    expect(link).toMatch(/\/groups\/join\/[\w-]{43}$/);
    const invitePath = new URL(link).pathname;
    await expectNoSidewaysScroll(page);

    // A second candidate joins with the link.
    const ben = await newPerson(browser, baseURL!, 'group-ben');
    await ben.page.goto(`${groupPath}`);
    await expect(ben.page.getByText('This was not found in your groups')).toBeVisible();
    await ben.page.goto(invitePath);
    await expect(ben.page.getByRole('heading', { level: 1, name: groupName })).toBeVisible();
    await ben.page.getByTestId('join-group').click();
    await expect(ben.page).toHaveURL(new RegExp(`${groupPath}$`));

    // He posts. Markup in a post is shown as text; only an https address becomes a link.
    await expect(ben.page.getByTestId('posting-reminder').first()).toContainText('offer letters');
    await writePost(
      ben.page,
      'Tidewater Pay (fictional) is hiring.\nSee https://jobs.example.org/roles/7 <img src=x onerror="window.__xss=1"> http://example.org/plain',
    );
    const post = ben.page.getByTestId('group-post').first();
    await expect(post).toContainText('<img src=x onerror=');
    const anchor = post.locator('a[href="https://jobs.example.org/roles/7"]');
    await expect(anchor).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc');
    await expect(post.locator('a[href^="http://"]')).toHaveCount(0);
    await expect(post.locator('img')).toHaveCount(0);
    expect(
      await ben.page.evaluate(() => (window as unknown as { __xss?: number }).__xss),
    ).toBeUndefined();

    // A phone number in a post brings a warning, not a block.
    await writePost(ben.page, 'Call the recruiter on 98765 43210');
    const warning = ben.page.getByTestId('sensitive-warning');
    await expect(warning).toContainText('a phone number');
    await expect(ben.page.getByTestId('group-post')).toHaveCount(1);
    await warning.getByRole('button', { name: 'Let me change it' }).click();
    await ben.page.getByTestId('composer-post').getByLabel('Write a post').fill('');
    await expectNoSidewaysScroll(ben.page);

    // The owner sees new activity, opens the post and comments.
    await page.goto('/groups');
    await expect(page.getByTestId('my-group').filter({ hasText: groupName })).toContainText(
      'New activity',
    );
    await page.goto(groupPath);
    await page.getByTestId('open-post').first().click();
    await expect(page).toHaveURL(/\/posts\/\d+$/);
    const postPath = new URL(page.url()).pathname;
    const comment = page.getByTestId('composer-comment');
    await comment.getByLabel('Write a comment').fill('Thanks, applying today.');
    await comment.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(page.getByTestId('group-comment')).toHaveCount(1);
    await expectNoSidewaysScroll(page);
    await page.goto('/groups');
    await expect(page.getByTestId('my-group').filter({ hasText: groupName })).not.toContainText(
      'New activity',
    );

    // A third candidate joins and writes something a member reports.
    const chitra = await newPerson(browser, baseURL!, 'group-chitra');
    await chitra.page.goto(invitePath);
    await chitra.page.getByTestId('join-group').click();
    await expect(chitra.page).toHaveURL(new RegExp(`${groupPath}$`));
    await chitra.page.goto(postPath);
    const chitraComment = chitra.page.getByTestId('composer-comment');
    await chitraComment.getByLabel('Write a comment').fill('Buy followers cheap at my shop');
    await chitraComment.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(chitra.page.getByTestId('group-comment')).toHaveCount(2);

    await ben.page.goto(postPath);
    const bad = ben.page.getByTestId('group-comment').filter({ hasText: 'Buy followers' });
    await bad.getByRole('button', { name: /^More about/ }).click();
    await (isPhone(ben.page) ? ben.page.getByRole('dialog') : bad)
      .getByRole('button', { name: 'Report', exact: true })
      .click();
    const asked = ben.page.getByRole('dialog');
    await asked.getByLabel('What is wrong?').selectOption({ label: 'Spam or selling' });
    await asked.getByRole('button', { name: 'Send report' }).click();
    await expect(ben.page.getByTestId('report-sent')).toBeVisible();

    // The owner sees the report (not who made it) and removes the comment.
    await page.goto(`${groupPath}/manage`);
    const report = page.getByTestId('group-report');
    await expect(report).toHaveCount(1);
    await expect(report).toContainText('Spam or selling');
    await expect(report).toContainText('Buy followers cheap at my shop');
    await report.getByRole('button', { name: 'Remove it' }).click();
    await expect(report).toHaveCount(0);
    await expect(page.getByText('Reported by members')).toHaveCount(0);
    await ben.page.goto(postPath);
    await expect(ben.page.getByTestId('group-comment')).toHaveCount(1);
    await expect(ben.page.locator('body')).not.toContainText('Buy followers');

    // Members: display name and join date only.
    await page.goto(`${groupPath}/members`);
    const members = page.getByTestId('group-member');
    await expect(members).toHaveCount(3);
    await expect(members.first()).toContainText('Joined');
    for (const text of await members.allInnerTexts()) expect(text).not.toMatch(/@|example\.test/);
    await expectNoSidewaysScroll(page);

    // A hiring account is refused everywhere, valid invite link included.
    const hira = await newPerson(browser, baseURL!, 'group-hiring', 'hiring');
    await expect(hira.page.getByRole('link', { name: 'Groups' })).toHaveCount(0);
    await expect(hira.page.getByRole('link', { name: 'Network' })).toHaveCount(0);
    for (const target of [
      '/groups',
      '/groups/browse',
      '/groups/new',
      '/groups/share?roleId=100',
      groupPath,
      `${groupPath}/members`,
      `${groupPath}/manage`,
      postPath,
      invitePath,
      '/network',
    ]) {
      await hira.page.goto(target);
      await expect(hira.page, target).toHaveURL(/\/hiring(\/verify)?(\?side=other)?$/);
      const body = await hira.page.locator('body').innerText();
      expect(body, target).not.toContain(groupName);
      expect(body, target).not.toContain('Tidewater Pay (fictional) is hiring');
      expect(body, target).not.toContain('Thanks, applying today');
    }
    // The upload route too.
    const refused = await hira.page.request.post('/api/network/connections', {
      headers: { origin: baseURL! },
      multipart: {
        file: {
          name: 'Connections.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('First Name,Last Name,URL\nA,B,https://www.linkedin.com/in/a-b\n'),
        },
      },
    });
    expect(refused.status()).toBe(403);
    // And the group still has exactly its three members.
    await page.reload();
    await expect(page.getByTestId('group-member')).toHaveCount(3);

    await Promise.all([ben.close(), chitra.close(), hira.close()]);
  });

  test('an open group can be found and joined; a display name can be changed', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    const groupName = `Open PM circle ${Date.now()}`;
    await signInAsNew(page, browser, baseURL!, 'open-owner');
    await page.goto('/groups/new');
    await page.getByLabel('Group name').fill(groupName);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByLabel(/^Open\./).check();
    await page.getByRole('button', { name: 'Create group' }).click();
    await expect(page).toHaveURL(/\/groups\/\d+$/);
    const groupPath = new URL(page.url()).pathname;
    await page.goto('/groups');
    await expect(page.getByTestId('only-you')).toBeVisible();
    await expectNoSidewaysScroll(page);
    await openMore(page, 'More about groups');
    await page.getByRole('button', { name: 'How you appear' }).click();
    await page.getByLabel('Your display name in groups').fill('Asha S.');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByText('Saved.')).toBeVisible();

    const ben = await newPerson(browser, baseURL!, 'open-ben');
    await ben.page.goto('/groups/browse');
    const listed = ben.page.getByTestId('open-group').filter({ hasText: groupName });
    await expect(listed).toHaveCount(1);
    await expectNoSidewaysScroll(ben.page);
    // Not a member yet: the group's name, and nothing that is in it.
    await ben.page.goto(groupPath);
    await expect(ben.page.getByText('Join to read and write posts.')).toBeVisible();
    await expect(ben.page.getByText('Only members can read posts.')).toBeVisible();
    const join = ben.page.getByTestId('join-group').filter({ visible: true });
    await expect(join).toHaveCount(1);
    if (isPhone(ben.page)) {
      // Nothing that looks as if they were in it, and the one button at the foot.
      await expect(ben.page.getByText('Joined today').filter({ visible: true })).toHaveCount(0);
      await expect(join).toBeInViewport({ ratio: 1 });
      await expectNoSidewaysScroll(ben.page);
    }
    await ben.page.goto(`${groupPath}/members`);
    await expect(ben.page.getByText('This was not found in your groups')).toBeVisible();
    await ben.page.goto(groupPath);
    await join.click();
    await expect(ben.page.getByTestId('composer-post')).toBeVisible();
    await ben.page.goto(`${groupPath}/members`);
    await expect(ben.page.getByTestId('group-member').filter({ hasText: 'Asha S.' })).toHaveCount(
      1,
    );
    await ben.page.goto(groupPath);
    await ben.page
      .getByTestId('composer-post')
      .getByRole('textbox')
      .fill('Written by Ben before leaving.');
    await ben.page.getByTestId('composer-post').getByRole('button', { name: /^Post/ }).click();
    await expect(ben.page.getByTestId('group-post')).toHaveCount(1);
    await ben.page.goto(`${groupPath}/members`);
    // Leaving works.
    await ben.page.getByRole('button', { name: 'Leave group' }).click();
    await ben.page.getByRole('button', { name: 'Yes, leave' }).click();
    await expect(ben.page).toHaveURL(/\/groups$/);
    await expect(ben.page.getByText('You are not in any group yet')).toBeVisible();
    await ben.close();
    // What someone who has left wrote can still be hidden, and shown again.
    await page.goto(groupPath);
    const written = page.getByTestId('group-post');
    await written.getByRole('button', { name: /^More about/ }).click();
    // On a phone what else can be done is a sheet of its own.
    const more = isPhone(page) ? page.getByRole('dialog') : written;
    await more.getByRole('button', { name: /^Block/ }).click();
    await expect(written).toContainText('You blocked this member');
    await expect(written).not.toContainText('Written by Ben');
    await expectNoSidewaysScroll(page);
    await written.getByRole('button', { name: /^Unblock/ }).click();
    await expect(written).toContainText('Written by Ben');
  });
});
