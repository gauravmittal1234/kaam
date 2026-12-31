import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CODE_TTL_MS, MAX_CODE_ATTEMPTS } from '@/lib/auth/codes';
import {
  FAILURE_WINDOW_MS,
  MAX_CODES_PER_EMAIL,
  MAX_CODES_PER_IP,
  MAX_FAILURES_PER_EMAIL,
  RATE_WINDOW_MS,
} from '@/lib/auth/service';
import { createSession } from '@/lib/auth/sessions';
import { closeDb, getPool } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { upsertSampleCompany } from '@/modules/companies';
import type { Notice } from '@/ports/notify';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import {
  addHiringUser,
  addVerifiedHiringUser,
  captureNotices,
  codeIn,
  loadUser,
} from '@/test/hiring';
import { createTestUser } from '@/test/users';
import { assertVerifiedHiring } from './access';
import {
  confirmBySignIn,
  confirmWorkEmailCode,
  getHiringAccount,
  canReceiveOnRolish,
  leaveCompany,
  listTeam,
  markCompanyReviewed,
  requestWorkEmailCode,
} from './verify';

const NOW = new Date('2026-12-26T10:00:00Z');
const WORK = 'meera@harbourline.example';
const DETAILS = { fullName: 'Meera Example', jobTitle: 'Head of Product' };
let notices: Notice[];
let meera: User;

const wrong = (code: string) => (code === '00000000' ? '00000001' : '00000000');
const ask = (
  over: Partial<Parameters<typeof requestWorkEmailCode>[1]> = {},
  options: { now?: Date; ip?: string | null; user?: User } = {},
) =>
  requestWorkEmailCode(
    options.user ?? meera,
    { ...DETAILS, email: WORK, companyName: 'Harbourline (fictional)', ...over },
    { ip: options.ip ?? null, now: options.now ?? NOW },
  );
const companies = async () =>
  (
    await getPool().query<{
      id: number;
      name: string;
      email_domain: string | null;
      reviewed_at: Date | null;
      created_by_user_id: number | null;
    }>('SELECT id, name, email_domain, reviewed_at, created_by_user_id FROM companies ORDER BY id')
  ).rows;

beforeEach(async () => {
  await resetDatabase();
  notices = captureNotices();
  meera = await addHiringUser('meera.personal');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('asking for a work email code', () => {
  it('emails an eight-digit code to the work address and stores only its hash', async () => {
    expect(await ask()).toEqual({ status: 'sent', email: WORK });
    expect(notices).toHaveLength(1);
    expect(notices[0]?.to).toBe(WORK);
    const code = codeIn(notices[0]);
    expect(code).toMatch(/^\d{8}$/);
    const { rows } = await getPool().query('SELECT * FROM work_email_codes');
    expect(JSON.stringify(rows)).not.toContain(code);
    // Nothing is bound yet.
    expect((await loadUser(meera.id)).isWorkEmailVerified).toBe(false);
    expect(await companies()).toEqual([]);
  });

  it.each([
    'meera@gmail.com',
    'meera@outlook.com',
    'meera@yahoo.co.in',
    'meera@proton.me',
    'meera@icloud.com',
    'meera@rediffmail.com',
    'meera@mail.gmail.com',
    'meera@mailinator.com',
  ])('refuses %s: a personal or throwaway address proves no employer', async (email) => {
    await expect(ask({ email })).rejects.toMatchObject({
      code: 'validation',
      message: expect.stringMatching(/work email/i),
    });
    expect(notices).toHaveLength(0);
  });

  it('asks for a company name when no company has that domain, and sends nothing until it has one', async () => {
    expect(await ask({ companyName: undefined })).toEqual({
      status: 'needs_company',
      domain: 'harbourline.example',
    });
    expect(notices).toHaveLength(0);
  });

  it('refuses a candidate, and a hiring user who is already verified', async () => {
    const candidate = await loadUser(await createTestUser('asha'));
    await expect(ask({}, { user: candidate })).rejects.toMatchObject({ code: 'forbidden' });
    const done = await addVerifiedHiringUser('ravi', 'ravi@harbourline.example', {
      companyName: 'Harbourline (fictional)',
    });
    await expect(
      ask({ email: 'ravi@tidewater.example' }, { user: done.user }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });

  it('caps requests per user, per work address and per network address', async () => {
    for (let i = 0; i < MAX_CODES_PER_EMAIL; i += 1) await ask();
    await expect(ask()).rejects.toMatchObject({ code: 'rate_limited' });
    // Someone else cannot have more sent to the same address either.
    const other = await addHiringUser('other.personal');
    await expect(ask({}, { user: other })).rejects.toMatchObject({ code: 'rate_limited' });
    // After the window both may ask again.
    await ask({}, { now: new Date(NOW.getTime() + RATE_WINDOW_MS + 1000) });

    await resetDatabase();
    for (let i = 0; i < MAX_CODES_PER_IP; i += 1) {
      const user = await addHiringUser(`p${i}`);
      await ask({ email: `p${i}@harbourline.example` }, { user, ip: '203.0.113.9' });
    }
    const last = await addHiringUser('last');
    await expect(
      ask({ email: 'last@harbourline.example' }, { user: last, ip: '203.0.113.9' }),
    ).rejects.toMatchObject({ code: 'rate_limited' });
  });

  it('counts requests made at the same moment one at a time', async () => {
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => ask()));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(
      MAX_CODES_PER_EMAIL,
    );
  });
});

describe('confirming a work email code', () => {
  it('creates the company as not reviewed and binds the user to it', async () => {
    await ask();
    const result = await confirmWorkEmailCode(meera, codeIn(notices[0]), { now: NOW });
    const [company] = await companies();
    expect(company).toMatchObject({
      name: 'Harbourline (fictional)',
      email_domain: 'harbourline.example',
      reviewed_at: null,
      created_by_user_id: meera.id,
    });
    expect(result).toEqual({ companyId: company?.id, companyName: company?.name, created: true });
    const after = await loadUser(meera.id);
    expect(after).toMatchObject({ companyId: company?.id, isWorkEmailVerified: true });
    expect(after.displayName).toBe('Meera Example');
    expect(assertVerifiedHiring(after, company?.id)).toMatchObject({ companyId: company?.id });
    expect(await getHiringAccount(after)).toMatchObject({
      jobTitle: 'Head of Product',
      workEmail: WORK,
      company: { id: company?.id, name: 'Harbourline (fictional)', isReviewed: false },
    });
  });

  it('binds to the existing company by its stored domain, for the domain and its sub-domains only', async () => {
    const { id } = await upsertSampleCompany({
      name: 'Tidewater Pay (fictional)',
      websiteDomain: 'tidewater.example',
      industry: null,
      fundingStage: null,
      sizeBand: null,
      hqLocation: null,
      hasIndiaPresence: null,
      sources: {},
    });
    // No company name is needed: the domain decides, and a name given is ignored.
    await ask({ email: 'priya@mail.tidewater.example', companyName: 'Some Other Name' });
    const result = await confirmWorkEmailCode(meera, codeIn(notices[0]), { now: NOW });
    expect(result).toEqual({
      companyId: id,
      companyName: 'Tidewater Pay (fictional)',
      created: false,
    });
    expect(await companies()).toHaveLength(1);

    // A look-alike domain is a different company, never this one.
    const other = await addHiringUser('other.personal');
    expect(
      await ask({ email: 'x@nottidewater.example', companyName: undefined }, { user: other }),
    ).toEqual({ status: 'needs_company', domain: 'nottidewater.example' });
    await ask(
      { email: 'x@tidewater.example.evil.example', companyName: 'Evil (fictional)' },
      { user: other },
    );
    await confirmWorkEmailCode(other, codeIn(notices.at(-1)), { now: NOW });
    expect((await loadUser(other.id)).companyId).not.toBe(id);
  });

  it('puts a second person from the same domain in the same company', async () => {
    const first = await addVerifiedHiringUser('meera2', WORK, {
      companyName: 'Harbourline (fictional)',
    });
    const second = await addVerifiedHiringUser('ravi', 'ravi@eu.harbourline.example', {
      companyName: 'A Different Name',
    });
    expect(second.companyId).toBe(first.companyId);
    expect(await companies()).toHaveLength(1);
  });

  it('refuses a wrong code, and locks the code after five wrong tries', async () => {
    await ask();
    const code = codeIn(notices[0]);
    for (let i = 0; i < MAX_CODE_ATTEMPTS; i += 1) {
      await expect(confirmWorkEmailCode(meera, wrong(code), { now: NOW })).rejects.toMatchObject({
        code: 'validation',
      });
    }
    await expect(confirmWorkEmailCode(meera, code, { now: NOW })).rejects.toMatchObject({
      code: 'validation',
    });
    expect((await loadUser(meera.id)).isWorkEmailVerified).toBe(false);
  });

  it('allows one try per code once ten wrong guesses were made in a day', async () => {
    let at = NOW;
    let failures = 0;
    while (failures < MAX_FAILURES_PER_EMAIL) {
      at = new Date(at.getTime() + RATE_WINDOW_MS + 1000);
      await ask({}, { now: at });
      const code = codeIn(notices.at(-1));
      for (let i = 0; i < MAX_CODE_ATTEMPTS && failures < MAX_FAILURES_PER_EMAIL; i += 1) {
        await expect(confirmWorkEmailCode(meera, wrong(code), { now: at })).rejects.toThrow();
        failures += 1;
      }
    }
    at = new Date(at.getTime() + RATE_WINDOW_MS + 1000);
    await ask({}, { now: at });
    const guarded = codeIn(notices.at(-1));
    await expect(confirmWorkEmailCode(meera, wrong(guarded), { now: at })).rejects.toThrow();
    // That one wrong try used the code up.
    await expect(confirmWorkEmailCode(meera, guarded, { now: at })).rejects.toThrow();
    // The owner, typing the right code first time, still gets in.
    at = new Date(at.getTime() + RATE_WINDOW_MS + 1000);
    await ask({}, { now: at });
    await confirmWorkEmailCode(meera, codeIn(notices.at(-1)), { now: at });
    expect((await loadUser(meera.id)).isWorkEmailVerified).toBe(true);
    expect(FAILURE_WINDOW_MS).toBeGreaterThan(RATE_WINDOW_MS);
  });

  it('refuses an expired code, a used code, and a code replaced by a newer one', async () => {
    await ask();
    const first = codeIn(notices[0]);
    await expect(
      confirmWorkEmailCode(meera, first, { now: new Date(NOW.getTime() + CODE_TTL_MS + 1) }),
    ).rejects.toMatchObject({ code: 'validation' });
    await ask();
    const second = codeIn(notices[1]);
    if (first !== second) {
      await expect(confirmWorkEmailCode(meera, first, { now: NOW })).rejects.toThrow();
    }
    await confirmWorkEmailCode(meera, second, { now: NOW });
    await leaveCompany(assertVerifiedHiring(await loadUser(meera.id)));
    await expect(
      confirmWorkEmailCode(await loadUser(meera.id), second, { now: NOW }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('cannot be confirmed by a different user than the one who asked', async () => {
    await ask();
    const other = await addHiringUser('other.personal');
    await expect(
      confirmWorkEmailCode(other, codeIn(notices[0]), { now: NOW }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect((await loadUser(other.id)).isWorkEmailVerified).toBe(false);
  });

  it('lets one work address verify one account at a time', async () => {
    await addVerifiedHiringUser('first', WORK, { companyName: 'Harbourline (fictional)' });
    const sent = captureNotices();
    // The answer gives nothing away; the address's owner is told, and no code exists.
    expect(await ask()).toEqual({ status: 'sent', email: WORK });
    expect(sent.map((notice) => codeIn(notice))).toEqual(['']);
    await expect(confirmWorkEmailCode(meera, '12345678', { now: NOW })).rejects.toMatchObject({
      code: 'validation',
    });
    expect((await loadUser(meera.id)).isWorkEmailVerified).toBe(false);
  });
});

describe('a sign-in with a code to the work address', () => {
  const signedIn = async (email: string, at = NOW, kind = 'hiring') => {
    const { rows } = await getPool().query<{ id: number }>(
      'INSERT INTO users (email, kind) VALUES ($1, $2) RETURNING id',
      [email, kind],
    );
    const user = await loadUser((rows[0] as { id: number }).id);
    await createSession(user.id, { now: at });
    return user;
  };
  const join = (user: User, over: object = {}) =>
    confirmBySignIn(
      user,
      { ...DETAILS, companyName: 'Harbourline (fictional)', ...over },
      { now: NOW },
    );
  const NOT_PROVEN = { code: 'conflict', message: expect.stringMatching(/code to your work/) };

  it('is the check: no second code, and the new company still waits for Rolish', async () => {
    const user = await signedIn(WORK);
    expect((await getHiringAccount(user, { now: NOW })).signIn).toEqual({
      email: WORK,
      domain: 'harbourline.example',
      companyName: null,
    });
    await expect(join(user, { companyName: '' })).rejects.toMatchObject({ code: 'validation' });
    expect(await join(user)).toMatchObject({ created: true });
    expect(notices).toEqual([]);
    const account = await getHiringAccount(await loadUser(user.id), { now: NOW });
    expect(account).toMatchObject({ workEmail: WORK, verifiedAt: NOW, signIn: null });
    expect(account.company?.isReviewed).toBe(false);
    expect(await canReceiveOnRolish((await companies())[0]!.id)).toBe(false);

    // The next one from there joins the same company, whatever name they type.
    const second = await signedIn('ravi@harbourline.example');
    expect((await getHiringAccount(second, { now: NOW })).signIn?.companyName).toBe(
      'Harbourline (fictional)',
    );
    expect(await join(second, { companyName: 'Another' })).toMatchObject({ created: false });
    expect(await companies()).toHaveLength(1);
  });

  it.each(['meera@gmail.com', 'meera@mail.gmail.com', 'meera@mailinator.com'])(
    'counts for nothing at %s',
    async (email) => {
      const user = await signedIn(email);
      expect((await getHiringAccount(user, { now: NOW })).signIn).toBeNull();
      await expect(join(user)).rejects.toMatchObject(NOT_PROVEN);
    },
  );

  it('counts for a day only, and not once signed out: a session can outlive a job', async () => {
    const old = await signedIn(WORK, new Date(NOW.getTime() - 25 * 3_600_000));
    expect((await getHiringAccount(old, { now: NOW })).signIn).toBeNull();
    await expect(join(old)).rejects.toMatchObject(NOT_PROVEN);
    const out = await signedIn('out@harbourline.example');
    await getPool().query('UPDATE sessions SET revoked_at = $2 WHERE user_id = $1', [out.id, NOW]);
    await expect(join(out)).rejects.toMatchObject(NOT_PROVEN);
  });

  it('refuses a candidate, a second company, and an address that proved another account', async () => {
    const asha = await signedIn('asha@harbourline.example', NOW, 'candidate');
    await expect(join(asha)).rejects.toMatchObject({ code: 'forbidden' });
    const done = await signedIn('ravi@harbourline.example');
    await join(done);
    await expect(join(done)).rejects.toMatchObject({ code: 'conflict' });
    await addVerifiedHiringUser('other', WORK);
    const late = await signedIn(WORK);
    await expect(join(late)).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/already been used/),
    });
  });

  it('waits for Rolish when the name is already here', async () => {
    await ask();
    await confirmWorkEmailCode(meera, codeIn(notices.at(-1)), { now: NOW });
    const user = await signedIn('zed@harbour-line.example');
    expect(await join(user)).toEqual({ held: true, companyName: 'Harbourline (fictional)' });
    expect((await loadUser(user.id)).isWorkEmailVerified).toBe(false);
  });
});

describe('company review flag, team and leaving', () => {
  it('lets a company a hiring user added receive nothing until it is reviewed', async () => {
    const { companyId } = await addVerifiedHiringUser('meera2', WORK, {
      companyName: 'Harbourline (fictional)',
    });
    expect(await canReceiveOnRolish(companyId)).toBe(false);
    await markCompanyReviewed(companyId, true, { now: NOW });
    expect(await canReceiveOnRolish(companyId)).toBe(true);
    await markCompanyReviewed(companyId, false);
    expect(await canReceiveOnRolish(companyId)).toBe(false);
  });

  it('lists verified people of the same company, and never an address', async () => {
    const a = await addVerifiedHiringUser('meera2', WORK, {
      companyName: 'Harbourline (fictional)',
    });
    await addVerifiedHiringUser('ravi', 'ravi@harbourline.example', { jobTitle: 'Recruiter' });
    await addVerifiedHiringUser('zed', 'zed@tidewater.example', {
      companyName: 'Tidewater (fictional)',
    });
    await addHiringUser('unverified');
    const team = await listTeam(a.actor);
    expect(team).toEqual([
      {
        userId: a.user.id,
        name: 'Meera2 Example',
        jobTitle: 'Head of Product',
        isYou: true,
        checkedAt: expect.any(Date),
        openRoles: 0,
        roleTitles: [],
        cardsIn: 0,
        invitesOut: 0,
      },
      {
        userId: expect.any(Number),
        name: 'Ravi Example',
        jobTitle: 'Recruiter',
        isYou: false,
        checkedAt: expect.any(Date),
        openRoles: 0,
        roleTitles: [],
        cardsIn: 0,
        invitesOut: 0,
      },
    ]);
    expect(JSON.stringify(team)).not.toMatch(/@|example\.test/);
  });

  it('leaving ends the verification at once, and frees the work address', async () => {
    const a = await addVerifiedHiringUser('meera2', WORK, {
      companyName: 'Harbourline (fictional)',
    });
    await leaveCompany(a.actor);
    const after = await loadUser(a.user.id);
    expect(after).toMatchObject({ companyId: null, isWorkEmailVerified: false });
    expect(() => assertVerifiedHiring(after, a.companyId)).toThrow();
    expect(await getHiringAccount(after)).toMatchObject({ workEmail: null, company: null });
    // The company stays; the same address can verify again.
    captureNotices();
    const again = await addVerifiedHiringUser('meera3', WORK);
    expect(again.companyId).toBe(a.companyId);
  });
});
