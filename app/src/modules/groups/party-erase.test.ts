import { afterAll, afterEach, beforeEach, expect, it } from 'vitest';
import '@/worker/handlers';
import { closeDb, getPool } from '@/lib/db';
import { deleteAccount, requestDeletionCode } from '@/modules/account-deletion';
import { eraseClosedAccount } from '@/modules/account-deletion/erase';
import { addKnownPerson } from '@/modules/network';
import { resetPorts } from '@/ports/registry';
import { captureNotices, codeIn, loadUser } from '@/test/hiring';
import { draftedPitch, setUpPitchWorld } from '@/test/pitch';
import { useTestPorts } from '@/test/ports';
import {
  askToRead,
  createInvite,
  createParty,
  getParty,
  joinWithInvite,
  setCountShown,
} from './index';
import { candidate } from './testing';

beforeEach(() => {
  useTestPorts();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

it('a deleted account leaves no number, no shared page and nobody added by hand', async () => {
  const w = await setUpPitchWorld();
  const ben = await candidate('ben', 'Ben Example');
  const { groupId } = await createParty(ben, { name: 'Sunday search' });
  const { token } = await createInvite(ben, groupId, {});
  await joinWithInvite(w.asha, token);
  await setCountShown(w.asha, groupId, true);
  await askToRead(w.asha, groupId, await draftedPitch(w));
  await addKnownPerson(w.asha, {
    name: 'Priya Rao',
    company: 'Tidewater Pay',
    knownFrom: 'friend',
  });

  const user = await loadUser(w.asha);
  const seen = captureNotices();
  await requestDeletionCode(user);
  await deleteAccount(user, codeIn(seen.at(-1)));
  await eraseClosedAccount(w.asha);

  const count = async (text: string) => (await getPool().query(text, [w.asha])).rows[0].n as number;
  expect(
    await count('SELECT count(*)::int AS n FROM group_page_reads WHERE owner_user_id = $1'),
  ).toBe(0);
  expect(
    await count(
      'SELECT count(*)::int AS n FROM group_members WHERE user_id = $1 AND is_count_shown',
    ),
  ).toBe(0);
  expect(await count('SELECT count(*)::int AS n FROM connections WHERE user_id = $1')).toBe(0);
  const view = await getParty(ben, groupId);
  expect(view?.members).toHaveLength(1);
  expect(view?.pages).toEqual([]);
});
