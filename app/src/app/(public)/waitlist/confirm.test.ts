import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { closeDb } from '@/lib/db';
import { currentNotice, joinWaitlist, sendWaitlistMail } from '@/modules/waitlist';
import { getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';
import ConfirmPage from './confirm/[token]/page';

beforeEach(() => resetDatabase());
afterAll(async () => {
  resetPorts();
  await closeDb();
});

it('the confirm page shows the details as they are stored, before the button', async () => {
  const notices = captureNotices();
  // Someone else typed this address after its owner did.
  await joinWaitlist(
    {
      as: 'hiring',
      name: 'Mallory <b>Typed</b>',
      email: 'asha@example.test',
      role: 'Evil & Sons (fictional)',
      agree: 'yes',
      notice: currentNotice().version,
    },
    { ip: null },
  );
  const { rows } = await getPool().query("SELECT payload FROM jobs WHERE kind = 'waitlist.mail'");
  await sendWaitlistMail(rows[0].payload);
  const token = /\/waitlist\/confirm\/([\w-]{43})/.exec(notices[0]!.body)![1]!;
  const page = async (value: string) =>
    renderToStaticMarkup(
      await ConfirmPage({
        params: Promise.resolve({ token: value }),
        searchParams: Promise.resolve({}),
      }),
    );
  const html = await page(token);
  const [before, after] = html.split('<button');
  expect(after).toBeDefined();
  expect(before).toContain('Mallory &lt;b&gt;Typed&lt;/b&gt;');
  expect(before).toContain('Hiring');
  expect(before).toContain('Evil &amp; Sons (fictional)');
  expect(before).toMatch(/not what you typed/i);
  expect(await page('A'.repeat(43))).not.toMatch(/Mallory|Evil/);
});
