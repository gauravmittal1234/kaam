import { afterAll, afterEach, beforeEach, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { getCompany, loadCompanyStanding } from '@/modules/companies';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addHiringUser, addVerifiedHiringUser } from '@/test/hiring';
import { findCompanyByDomains } from './queries';
import { formerNames, loadLastApproved } from './former-names';
import { listCompaniesToReview } from './review';
import { markCompanyReviewed } from './verify';
import { saveCompanyFacts } from './website';

/** A company put right by its own team, and what that does to its review. */

const FACTS = { about: '', industry: '', fundingStage: '', sizeBand: '' };
const refused = (code: string) => ({ code });

beforeEach(() => resetDatabase());
afterEach(() => resetPorts());
afterAll(() => closeDb());

const reviewed = async (label = 'zed', site = 'harbourline.example', name = 'Harbourline') => {
  const who = await addVerifiedHiringUser(label, `${label}@${site}`, { companyName: name });
  await markCompanyReviewed(who.companyId, true);
  return who;
};
const isReviewed = async (id: number) => (await loadCompanyStanding(id))?.isReviewed;

it('puts place, and industry and funding of other kinds, on record', async () => {
  const { actor, companyId } = await reviewed();
  await saveCompanyFacts(actor, {
    ...FACTS,
    industry: 'Other',
    fundingStage: 'Family owned',
    hqLocation: ' Jaipur ',
  });
  const company = await getCompany(companyId);
  expect(company?.facts.industry.value).toBe('Other');
  expect(company?.facts.fundingStage.value).toBe('Family owned');
  expect(company?.facts.hqLocation.value).toBe('Jaipur');
  // Left out of the form: it stays.
  await saveCompanyFacts(actor, FACTS);
  expect((await getCompany(companyId))?.facts.hqLocation.value).toBe('Jaipur');
  expect(await isReviewed(companyId)).toBe(true);
});

it('goes back to be reviewed with another name or website, and staff are told again', async () => {
  const { actor, companyId, user } = await reviewed();
  await getPool().query(
    "INSERT INTO staff_alerts (queue, item_id, stage, notified_at) VALUES ('companies', $1, 'new', now())",
    [companyId],
  );
  // The same name written another way, and the domain that was checked, are no news.
  expect(
    await saveCompanyFacts(actor, {
      ...FACTS,
      name: 'Harbourline Pvt Ltd',
      website: 'https://www.harbourline.example/jobs',
    }),
  ).toEqual({ isBackInReview: false });
  expect(await getCompany(companyId)).toMatchObject({
    name: 'Harbourline Pvt Ltd',
    websiteDomain: 'harbourline.example',
  });
  expect(await saveCompanyFacts(actor, { ...FACTS, name: 'Tidewater' })).toEqual({
    isBackInReview: true,
  });
  expect(await isReviewed(companyId)).toBe(false);
  expect((await getPool().query('SELECT 1 FROM staff_alerts')).rows).toEqual([]);

  // Staff approve what they had before them, not what it was changed to since.
  await expect(
    markCompanyReviewed(companyId, true, { seen: { name: 'Harbourline', website: null } }),
  ).rejects.toMatchObject(refused('conflict'));
  const seen = { name: 'Tidewater', website: 'harbourline.example' };
  expect(await markCompanyReviewed(companyId, true, { seen })).toBe(true);
  expect(await saveCompanyFacts(actor, { ...FACTS, website: 'tidewater.example' })).toEqual({
    isBackInReview: true,
  });
  const { rows } = await getPool().query(
    "SELECT actor_user_id, detail FROM audit_logs WHERE action = 'company.identity_changed' ORDER BY id DESC LIMIT 1",
  );
  expect(rows[0]).toMatchObject({
    actor_user_id: user.id,
    detail: { to: { name: 'Tidewater', website: 'tidewater.example' }, isBackInReview: true },
  });
});

it('a website nobody looked at decides for no address whose company it is', async () => {
  const { actor, companyId } = await reviewed();
  await saveCompanyFacts(actor, { ...FACTS, website: 'tidewater.example' });
  expect(await findCompanyByDomains(['tidewater.example'])).toBeNull();
  expect((await findCompanyByDomains(['harbourline.example']))?.id).toBe(companyId);
  await markCompanyReviewed(companyId, true);
  expect((await findCompanyByDomains(['tidewater.example']))?.id).toBe(companyId);
});

it('nobody joins by a new website before it is approved, also where no email domain is kept', async () => {
  const { actor, companyId } = await reviewed();
  await saveCompanyFacts(actor, { ...FACTS, website: 'tidewater.example' });
  await getPool().query('UPDATE companies SET email_domain = NULL WHERE id = $1', [companyId]);
  expect(await findCompanyByDomains(['tidewater.example'])).toBeNull();
});

it('staff see what an approved company was before, and approve only what they saw', async () => {
  const { actor, companyId } = await reviewed();
  expect(await loadLastApproved(companyId)).toBeNull();
  await saveCompanyFacts(actor, { ...FACTS, name: 'Tidewater', website: 'tidewater.example' });
  // Changed once more while it waits: what was approved stays the one to compare with.
  await saveCompanyFacts(actor, { ...FACTS, name: 'Lantern' });
  const [waiting] = (await listCompaniesToReview()).companies;
  expect(waiting).toMatchObject({
    name: 'Lantern',
    websiteDomain: 'tidewater.example',
    wasName: 'Harbourline',
    wasWebsite: null,
    isSecondReview: true,
  });
  const old = { name: 'Tidewater', website: 'tidewater.example' };
  await expect(markCompanyReviewed(companyId, true, { seen: old })).rejects.toMatchObject(
    refused('conflict'),
  );
  await markCompanyReviewed(companyId, true, { seen: { ...old, name: 'Lantern' } });
  expect((await listCompaniesToReview()).companies).toEqual([]);
});

it('candidates read the name they knew for 90 days, and no name that was never approved', async () => {
  const { actor, companyId } = await reviewed();
  await saveCompanyFacts(actor, { ...FACTS, name: 'Harbourline Ltd' });
  expect(await formerNames(companyId)).toEqual([]);
  await saveCompanyFacts(actor, { ...FACTS, name: 'Tidewater' });
  await saveCompanyFacts(actor, { ...FACTS, name: 'Lantern' });
  expect(await formerNames(companyId)).toEqual(['Harbourline Ltd']);
  const later = new Date(Date.now() + 91 * 86_400_000);
  expect(await formerNames(companyId, later)).toEqual([]);
  await saveCompanyFacts(actor, { ...FACTS, name: 'Harbourline' });
  expect(await formerNames(companyId)).toEqual([]);
});

it('takes no name or website of another company, and no address that is none', async () => {
  const { actor, companyId } = await reviewed();
  await reviewed('una', 'tidewater.example', 'Tidewater');
  for (const [change, code] of [
    [{ name: 'Tide Water Ltd' }, 'conflict'],
    [{ website: 'jobs.tidewater.example' }, 'conflict'],
    [{ website: 'gmail.com' }, 'validation'],
    [{ website: 'not a site' }, 'validation'],
    [{ name: '  ' }, 'validation'],
  ] as const) {
    await expect(saveCompanyFacts(actor, { ...FACTS, ...change })).rejects.toMatchObject(
      refused(code),
    );
  }
  // Nothing is half saved.
  await expect(
    saveCompanyFacts(actor, { ...FACTS, name: 'New name', industry: 'Nonsense' }),
  ).rejects.toMatchObject(refused('validation'));
  expect(await getCompany(companyId)).toMatchObject({ name: 'Harbourline', websiteDomain: null });
  expect(await isReviewed(companyId)).toBe(true);
});

it('a company Rolish listed itself is not renamed by its team', async () => {
  const { actor, companyId } = await reviewed();
  await getPool().query('UPDATE companies SET created_by_user_id = NULL WHERE id = $1', [
    companyId,
  ]);
  await expect(saveCompanyFacts(actor, { ...FACTS, name: 'Other' })).rejects.toMatchObject(
    refused('forbidden'),
  );
  await saveCompanyFacts(actor, { ...FACTS, about: 'We make lanterns.' });
  expect((await getCompany(companyId))?.about).toBe('We make lanterns.');
});

it('nobody else can', async () => {
  const { actor, companyId } = await reviewed();
  const other = await addHiringUser('other');
  await expect(
    saveCompanyFacts({ ...actor, userId: other.id }, { ...FACTS, name: 'Mine' }),
  ).rejects.toMatchObject(refused('forbidden'));
  expect((await getCompany(companyId))?.name).toBe('Harbourline');
});
