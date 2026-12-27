import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InvitedOnlyNotify } from '@/adapters/notify/invited-only';
import { loadConfig, resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import type { Notice } from '@/ports/notify';
import { buildPorts, overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { codeIn } from '@/test/hiring';
import { requestSignInCode, verifySignInCode } from './service';
import { getSessionUser } from './sessions';
import { addStaff, getSessionStaff } from './staff';

const ASHA = 'asha.demo@example.test';
const RAVI = 'ravi.demo@example.test';
let sent: Notice[];

/** Close Rolish to all but these addresses, or open it with "everyone". */
function invite(list: string) {
  process.env.INVITED_EMAILS = list;
  resetConfig();
  const inner = { send: async (notice: Notice) => void sent.push(notice) };
  overridePorts({
    notify: list === 'everyone' ? inner : new InvitedOnlyNotify(inner, new Set(list.split(','))),
  });
}
const ask = (email: string) =>
  requestSignInCode({ email, accountKind: 'candidate', ip: null }, { now: new Date() });
async function signIn(email: string) {
  const { requestToken } = await ask(email);
  return verifySignInCode({ email, code: codeIn(sent.at(-1)), requestToken });
}
const userCount = async () =>
  (await getPool().query<{ n: number }>('SELECT count(*)::int AS n FROM users')).rows[0]?.n;

beforeEach(async () => {
  await resetDatabase();
  sent = [];
});
afterEach(() => {
  delete process.env.INVITED_EMAILS;
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

describe('while Rolish is private', () => {
  it('lets an invited person in, however they type their address', async () => {
    invite(ASHA);
    expect(await signIn(' Asha.Demo@Example.Test ')).toMatchObject({ user: { email: ASHA } });
  });

  it('answers a stranger the same way, but sends nothing and makes no account', async () => {
    invite(ASHA);
    const stranger = await ask(RAVI);
    expect(Object.keys(stranger)).toEqual(Object.keys(await ask(ASHA)));
    expect(sent.map((notice) => notice.to)).toEqual([ASHA]);
    expect(await userCount()).toBe(0);
  });

  it('refuses a right code from an address taken off the list, in the words of a wrong one', async () => {
    invite(`${ASHA},${RAVI}`);
    const { requestToken } = await ask(RAVI);
    const code = codeIn(sent.at(-1));
    invite(ASHA);
    const refusal = await verifySignInCode({ email: RAVI, code, requestToken }).catch(String);
    const wrong = await verifySignInCode({
      email: ASHA,
      code: '00000000',
      requestToken: undefined,
    }).catch(String);
    expect(refusal).toBe(wrong);
    expect(await userCount()).toBe(0);
  });

  it('ends what a person already had when they are taken off the list, and gives it back', async () => {
    invite('everyone');
    const { sessionToken } = await signIn(RAVI);
    expect(await getSessionUser(sessionToken)).toMatchObject({ email: RAVI });
    invite(ASHA);
    expect(await getSessionUser(sessionToken)).toBeNull();
    invite(`${ASHA},${RAVI}`);
    expect(await getSessionUser(sessionToken)).toMatchObject({ email: RAVI });
  });

  it('holds for staff too', async () => {
    await addStaff(RAVI, 'Desk One');
    invite(RAVI);
    const { sessionToken } = await signIn(RAVI);
    expect(await getSessionStaff(sessionToken)).toMatchObject({ email: RAVI });
    invite(ASHA);
    expect(await getSessionStaff(sessionToken)).toBeNull();
  });
});

describe('the sender', () => {
  it('is locked whenever there is a list, and only then', () => {
    const notifyWith = (list?: string) =>
      buildPorts(loadConfig({ env: { NODE_ENV: 'test', INVITED_EMAILS: list }, envFiles: [] }))
        .notify;
    expect(notifyWith(ASHA)).toBeInstanceOf(InvitedOnlyNotify);
    expect(notifyWith('everyone')).not.toBeInstanceOf(InvitedOnlyNotify);
    expect(notifyWith()).not.toBeInstanceOf(InvitedOnlyNotify);
  });
});
