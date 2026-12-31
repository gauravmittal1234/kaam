import { expect, test } from './test';
import { expectNoSidewaysScroll, isPhone, look, nextPart } from './helpers';
import { seedDesk, signInTo } from './desk';

test('a role abroad is posted with its places and its own currency, and offered in it', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const desk = seedDesk();
  await signInTo(desk, page, browser, baseURL as string);

  await page.goto('/hiring/roles/new');
  const form = page.getByTestId('role-form');
  await form.getByLabel('Role title').fill('Product Manager, Cards');
  await nextPart(page);
  await form.getByLabel('Where the work happens').selectOption('onsite');
  // A place nobody knows is asked about, in words, before anything is posted.
  const place = form.getByLabel('Location', { exact: true });
  await place.fill('Hosurr');
  await form
    .getByRole('button', { name: isPhone(page) ? 'Next' : 'Post role', exact: true })
    .click();
  await expect(place).toHaveAccessibleDescription(/We do not know “Hosurr”/);
  await look(page, 'role-place-unknown');
  await place.fill('duba');
  await look(page, 'role-place');
  await page.getByRole('option', { name: 'Dubai, United Arab Emirates' }).click();
  await expect(place).toHaveValue('Dubai, United Arab Emirates');
  // The code alone with room, the whole name on a phone.
  await expect(form.getByLabel('Currency')).toHaveValue(/AED/);
  await form.getByRole('button', { name: 'Add another place' }).click();
  await form.getByLabel('Place 2').fill('Abu Dhabi');
  await look(page, 'role-places');
  await nextPart(page);
  await form.getByLabel('Pay from').fill('240,000');
  await form.getByLabel('Pay to').fill('300,000');
  await expectNoSidewaysScroll(page);
  await look(page, 'role-abroad');
  await nextPart(page);
  await form
    .getByLabel('Description')
    .fill('Own the cards that small shops give to their staff, from the first idea to launch.');
  await nextPart(page);
  await form.getByRole('button', { name: 'Post role' }).click();
  await expect(page).toHaveURL(/\/hiring\/roles\/\d+\?posted=1$/, { timeout: 30_000 });
  await expect(page.getByText(/AED\s240,000 to AED\s300,000/).first()).toBeVisible();
  await expect(page.getByText(/Abu Dhabi/).first()).toBeVisible();
  await expectNoSidewaysScroll(page);
  await look(page, 'role-abroad-posted');

  // An offer for work abroad, in what it is paid in.
  await page.goto(`/hiring/applications/${desk.applications[0]}?open=offer`);
  const tab = page.getByRole('tab', { name: /^Offer/ });
  if (await tab.count()) await tab.click();
  await page.getByTestId('offers-card').getByRole('button', { name: 'Make an offer' }).click();
  const composer = page.getByRole('dialog');
  const currency = composer.getByLabel('Currency');
  await expect(currency).toHaveValue('Indian rupees (INR)');
  await currency.fill('dirham');
  await look(page, 'offer-currency');
  await page.getByRole('option', { name: 'UAE dirhams (AED)' }).click();
  await composer.getByLabel('Fixed pay for a year').fill('280,000');
  await expect(composer).toContainText('AED 280,000 a year.');
  await composer.getByLabel('Joining bonus').fill('9,000');
  await expectNoSidewaysScroll(page);
  await look(page, 'offer-abroad');
  await composer.getByRole('button', { name: 'Check the offer' }).click();
  await expect(composer.getByTestId('offer-total')).toHaveText('AED 289,000');
  await look(page, 'offer-abroad-check');
  await composer.getByRole('button', { name: 'Send this offer' }).click();
  await expect(page.getByTestId('offers-card').getByTestId('offer-total')).toHaveText(
    'AED 289,000',
  );
});
