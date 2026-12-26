import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { upsertSampleCompany } from '@/modules/companies';
import { getRole } from '@/modules/roles';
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
import {
  getCompanyStanding,
  listCompaniesToReview,
  listDoubtfulDomains,
  resolveHeldCompany,
} from './review';
import { postRole } from './roles';
import { WORK_EMAIL_RECHECK_DAYS } from './types';
import {
  confirmWorkEmailCode,
  getHiringAccount,
  lapseWorkEmails,
  markCompanyReviewed,
  requestWorkEmailCode,
} from './verify';

const NOW = new Date('2026-12-26T10:00:00Z');
const daysAfter = (days: number) => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);
let notices: Notice[];

const facts = {
  industry: null,
  fundingStage: null,
  sizeBand: null,
  hqLocation: null,
  hasIndiaPresence: null,
  sources: {},
};
const curated = (name = 'Tidewater Pay (fictional)', websiteDomain = 'tidewater.example') =>
  upsertSampleCompany({ ...facts, name, websiteDomain });
const ask = async (label: string, email: string, companyName?: string, now = NOW) => {
  const user = await addHiringUser(label);
  const result = await requestWorkEmailCode(
    user,
    { fullName: 'Meera Example', jobTitle: 'Head of Product', email, companyName },
    { ip: null, now },
  );
  return { user, result };
};
const companyCount = async () =>
  (await getPool().query('SELECT id FROM companies WHERE deleted_at IS NULL')).rowCount;
const audits = async (action: string) =>
  (
    await getPool().query<{ subject_id: number; detail: unknown }>(
      'SELECT subject_id, detail FROM audit_logs WHERE action = $1 ORDER BY id',
      [action],
    )
  ).rows;

beforeEach(async () => {
  await resetDatabase();
  notices = captureNotices();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('a name that is already on Rolish', () => {
  it.each(['Tidewater Pay', 'TIDEWATER PAY Pvt. Ltd.', 'Tide-Water  Pay', 'Tidewaterpay'])(
    'is held and not created: %s',
    async (name) => {
      const { id } = await curated();
      const { user } = await ask('imp', 'x@tidewater-careers.example', name);
      const result = await confirmWorkEmailCode(user, codeIn(notices.at(-1)), { now: NOW });
      expect(result).toEqual({ held: true, companyName: name.replace(/\s+/g, ' ') });
      expect(await companyCount()).toBe(1);
      const after = await loadUser(user.id);
      expect(after).toMatchObject({ companyId: null, isWorkEmailVerified: false });
      expect((await getHiringAccount(after)).held).toMatchObject({
        domain: 'tidewater-careers.example',
        status: 'waiting',
      });
      expect((await listCompaniesToReview()).held).toEqual([
        expect.objectContaining({
          emailDomain: 'tidewater-careers.example',
          matchedCompanyId: id,
          matchedCompanyName: 'Tidewater Pay (fictional)',
          matchedCompanyDomain: 'tidewater.example',
        }),
      ]);
      expect(await audits('hiring.company_held')).toHaveLength(1);
    },
  );

  it('two people adding one name from two domains at once cannot both have it', async () => {
    const one = await ask('one', 'a@harbourline.example', 'Harbourline');
    const first = codeIn(notices.at(-1));
    const two = await ask('two', 'b@harbourline-jobs.example', 'Harbourline');
    const second = codeIn(notices.at(-1));
    const results = await Promise.all([
      confirmWorkEmailCode(one.user, first, { now: NOW }),
      confirmWorkEmailCode(two.user, second, { now: NOW }),
    ]);
    expect(results.filter((result) => 'held' in result)).toHaveLength(1);
    expect(await companyCount()).toBe(1);
  });

  it('can be attached to the company it is; the person then checks their address and is in', async () => {
    const { id } = await curated();
    const { user } = await ask('real', 'x@tidewaterpay.example', 'Tidewater Pay');
    await confirmWorkEmailCode(user, codeIn(notices.at(-1)), { now: NOW });
    const [held] = (await listCompaniesToReview()).held;
    await resolveHeldCompany(held?.id as number, 'attached', { now: NOW });
    expect(await audits('company.held_resolved')).toEqual([
      expect.objectContaining({ subject_id: id, detail: expect.anything() }),
    ]);
    await requestWorkEmailCode(
      user,
      { fullName: 'Meera Example', jobTitle: 'Head', email: 'x@tidewaterpay.example' },
      { ip: null, now: NOW },
    );
    const result = await confirmWorkEmailCode(user, codeIn(notices.at(-1)), { now: NOW });
    expect(result).toMatchObject({ companyId: id, created: false });
    // The website's own domain still proves the same company.
    const other = await addVerifiedHiringUser('web', 'y@tidewater.example', { now: NOW });
    expect(other.companyId).toBe(id);
    // Settled once: it cannot be settled again.
    await expect(resolveHeldCompany(held?.id as number, 'refused')).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('can be created as a different company of the same name, or refused', async () => {
    await curated();
    for (const [label, domain, decision, count] of [
      ['a', 'other-tidewater.example', 'created', 2],
      ['b', 'fake-tidewater.example', 'refused', 2],
    ] as const) {
      const { user } = await ask(label, `x@${domain}`, 'Tidewater Pay');
      await confirmWorkEmailCode(user, codeIn(notices.at(-1)), { now: NOW });
      const held = (await listCompaniesToReview()).held.find((item) => item.emailDomain === domain);
      await resolveHeldCompany(held?.id as number, decision, { now: NOW });
      expect(await companyCount()).toBe(count);
      expect((await getHiringAccount(await loadUser(user.id))).held?.status).toBe(decision);
    }
  });

  it('never replaces an email domain a company already has', async () => {
    const real = await addVerifiedHiringUser('real', 'a@harbourline.example', {
      companyName: 'Harbourline',
      now: NOW,
    });
    notices = captureNotices();
    const { user } = await ask('imp', 'x@harbourline-jobs.example', 'Harbourline');
    await confirmWorkEmailCode(user, codeIn(notices.at(-1)), { now: NOW });
    const [held] = (await listCompaniesToReview()).held;
    await expect(resolveHeldCompany(held?.id as number, 'attached')).rejects.toMatchObject({
      code: 'conflict',
    });
    const { rows } = await getPool().query('SELECT email_domain FROM companies WHERE id = $1', [
      real.companyId,
    ]);
    expect(rows).toEqual([{ email_domain: 'harbourline.example' }]);
  });
});

describe('waiting for review', () => {
  it('lists companies hiring users added, not curated ones, until each is reviewed', async () => {
    const { id } = await curated();
    const added = await addVerifiedHiringUser('meera', 'meera@harbourline.example', {
      companyName: 'Harbourline (fictional)',
      now: NOW,
    });
    expect((await listCompaniesToReview()).companies).toEqual([
      expect.objectContaining({
        id: added.companyId,
        name: 'Harbourline (fictional)',
        emailDomain: 'harbourline.example',
        verifiedPeople: 1,
      }),
    ]);
    expect(await getCompanyStanding(id)).toMatchObject({ isReviewed: true });
    expect(await getCompanyStanding(added.companyId)).toMatchObject({ isReviewed: false });
    await markCompanyReviewed(added.companyId, true, { now: NOW });
    expect((await listCompaniesToReview()).companies).toEqual([]);
    expect(await getCompanyStanding(added.companyId)).toMatchObject({ isReviewed: true });
    expect(await audits('company.reviewed')).toHaveLength(1);
  });

  it('reports stored domains the rule would now refuse, and changes nothing', async () => {
    await curated();
    await getPool().query(
      `INSERT INTO companies (name, email_domain) VALUES ('Shared (fictional)', 'com.vn'),
        ('Mailbox (fictional)', 'yahoo.fr'), ('Hosted (fictional)', 'mail.harbourline.example')`,
    );
    const before = (await getPool().query('SELECT * FROM companies ORDER BY id')).rows;
    expect((await listDoubtfulDomains()).map((item) => [item.domain, item.problem])).toEqual([
      ['com.vn', expect.stringMatching(/shared ending/)],
      ['yahoo.fr', expect.stringMatching(/mail provider/)],
    ]);
    expect((await getPool().query('SELECT * FROM companies ORDER BY id')).rows).toEqual(before);
  });
});

describe('what a work email request says and to whom', () => {
  it('leaves the name the requester typed out of the mail', async () => {
    await ask('spam', 'victim@harbourline.example', 'You won, call 1800 now');
    expect(notices[0]?.body).not.toContain('You won');
    expect(notices[0]?.body).toContain('harbourline.example');
  });

  it('answers the same whether or not the address is taken, counts the try, and tells the owner', async () => {
    await addVerifiedHiringUser('owner', 'meera@harbourline.example', {
      companyName: 'Harbourline (fictional)',
      now: NOW,
    });
    notices = captureNotices();
    const { user, result } = await ask('prober', 'meera@harbourline.example');
    expect(result).toEqual({ status: 'sent', email: 'meera@harbourline.example' });
    expect(notices).toHaveLength(1);
    expect(notices[0]?.body).toMatch(/already/);
    expect(codeIn(notices[0])).toBe('');
    // The screen asks for the code after a reload too, as it does for a free address.
    expect((await getHiringAccount(user, { now: NOW })).pending?.email).toBe(
      'meera@harbourline.example',
    );
    const { rowCount } = await getPool().query(
      'SELECT id FROM work_email_codes WHERE user_id = $1',
      [user.id],
    );
    expect(rowCount).toBe(1);
  });
});

describe('checking a work email again', () => {
  it('lapses after the set number of days, and closes the roles of an empty company', async () => {
    const meera = await addVerifiedHiringUser('meera', 'meera@harbourline.example', {
      companyName: 'Harbourline (fictional)',
      now: NOW,
    });
    const { roleId } = await postRole(meera.actor, {
      title: 'Product Manager',
      workMode: 'onsite',
      location: 'Bengaluru',
      description: 'Own the ledger that small merchants reconcile against.',
      skills: [],
      experienceMinYears: null,
      experienceMaxYears: null,
      payMinInr: null,
      payMaxInr: null,
      applyMethod: 'kaam',
      applyLink: null,
    });
    expect(await lapseWorkEmails({ now: daysAfter(WORK_EMAIL_RECHECK_DAYS - 1) })).toBe(0);
    expect(await lapseWorkEmails({ now: daysAfter(WORK_EMAIL_RECHECK_DAYS + 1) })).toBe(1);
    expect(await loadUser(meera.user.id)).toMatchObject({
      companyId: null,
      isWorkEmailVerified: false,
    });
    expect((await getRole(roleId))?.isOpen).toBe(false);
    expect(await audits('hiring.work_email_lapsed')).toHaveLength(1);
  });

  it('can be renewed early at the same address, without losing the company or the first date', async () => {
    const meera = await addVerifiedHiringUser('meera', 'meera@harbourline.example', {
      companyName: 'Harbourline (fictional)',
      now: NOW,
    });
    notices = captureNotices();
    const later = daysAfter(WORK_EMAIL_RECHECK_DAYS - 5);
    expect((await getHiringAccount(meera.user, { now: later })).recheck).toMatchObject({
      isDueSoon: true,
    });
    await requestWorkEmailCode(
      meera.user,
      { fullName: 'Meera Example', jobTitle: 'Head', email: 'meera@harbourline.example' },
      { ip: null, now: later },
    );
    expect(
      await confirmWorkEmailCode(meera.user, codeIn(notices.at(-1)), { now: later }),
    ).toMatchObject({ companyId: meera.companyId, created: false });
    expect(await lapseWorkEmails({ now: daysAfter(WORK_EMAIL_RECHECK_DAYS + 1) })).toBe(0);
    const account = await getHiringAccount(meera.user, { now: later });
    expect(account.verifiedAt).toEqual(NOW);
    expect(account.recheck?.isDueSoon).toBe(false);
  });
});
