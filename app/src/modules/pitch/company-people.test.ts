import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getPool } from '@/lib/db';
import { resetConfig } from '@/lib/config';
import { EmailFinderError } from '@/ports/email-finder';
import { resetPorts } from '@/ports/registry';
import { draftedPitch, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import {
  findPeopleForRole,
  PEOPLE_KEPT_DAYS,
  peopleInDepartment,
  runCompanyPeopleUpkeep,
} from './company-people';
import {
  addDoNotContact,
  addRecipient,
  approvePitch,
  forgetPerson,
  getPitch,
  setSizeTier,
} from './index';

const DOMAIN = 'tidewater.example';
const NOW = new Date('2026-12-27T06:30:00Z');
const later = (days: number) => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);
let world: PitchWorld;
let company: { id: number; websiteDomain: string | null };

const look = (now = NOW) => peopleInDepartment(company, 'product', { now });
const emails = async (now = NOW) => (await look(now)).people.map((person) => person.email);
const rows = async (sql: string, values: unknown[] = []) =>
  (await getPool().query<Record<string, unknown>>(sql, values)).rows;
const kept = async () =>
  (await rows('SELECT email FROM company_people ORDER BY email')).map((row) => row.email);

beforeEach(async () => {
  world = await setUpPitchWorld();
  company = { id: world.companyId, websiteDomain: DOMAIN };
  world.finder.addPerson(DOMAIN, {
    fullName: 'Meera Placeholder',
    position: 'Head of Product',
    department: 'product',
  });
});
afterEach(() => {
  delete process.env.EMAIL_FINDER_ADAPTER;
  resetConfig();
  resetPorts();
});

describe('people found at a company', () => {
  it('are looked up once and shared for 60 days', async () => {
    expect(await look()).toMatchObject({
      status: 'found',
      people: [{ fullName: 'Meera Placeholder', email: 'meera.placeholder@tidewater.example' }],
    });
    await look(later(59));
    expect(world.finder.searches).toHaveLength(1);
    await look(later(61));
    expect(world.finder.searches).toHaveLength(2);
  });

  it('are asked for one department at a time, ten at most, without the dearer title filter', async () => {
    await look();
    expect(world.finder.searches[0]).toMatchObject({
      companyDomain: DOMAIN,
      departments: ['product'],
      seniorities: ['senior', 'executive'],
      limit: 10,
    });
    expect(world.finder.searches[0]!.jobTitles).toBeUndefined();
    await peopleInDepartment(company, 'hr', { now: NOW });
    expect(world.finder.searches[1]).toMatchObject({ departments: ['hr'], seniorities: [] });
  });

  it('are looked up once when many ask at the same moment', async () => {
    const answers = await Promise.all(Array.from({ length: 5 }, () => look()));
    expect(world.finder.searches).toHaveLength(1);
    expect(answers.every((answer) => answer.people.length === 1)).toBe(true);
  });

  it('that do not exist are remembered for 14 days', async () => {
    world.finder.clearPeople();
    expect(await look()).toEqual({ status: 'nobody', people: [] });
    await look(later(13));
    expect(world.finder.searches).toHaveLength(1);
    await look(later(15));
    expect(world.finder.searches).toHaveLength(2);
  });

  it('are not shown any more once a new search does not name them', async () => {
    await look();
    world.finder.clearPeople();
    world.finder.addPerson(DOMAIN, {
      fullName: 'Ravi Placeholder',
      position: 'VP Product',
      department: 'product',
    });
    expect(await emails(later(61))).toEqual(['ravi.placeholder@tidewater.example']);
  });

  it('are left out when the name, title or address cannot be used', async () => {
    const add = (fullName: string, more: { position?: string; email?: string }) =>
      world.finder.addPerson(DOMAIN, {
        fullName,
        position: 'Head of Product',
        department: 'product',
        ...more,
      });
    add('Other Domain', { email: 'other@elsewhere.example' });
    add('Look Alike', { email: 'a@eviltidewater.example' });
    add('<b>Bold</b>', { email: 'bold@tidewater.example' });
    add('Inbox Person', { email: 'careers@tidewater.example' });
    add('Blank Title', { position: ' ' });
    add('Sub Domain', { email: 'sub@in.tidewater.example' });
    expect((await emails()).sort()).toEqual([
      'meera.placeholder@tidewater.example',
      'sub@in.tidewater.example',
    ]);
  });
});

describe('when the finder cannot answer', () => {
  it('says so, remembers nothing, and keeps what an earlier search found', async () => {
    await look();
    world.finder.failure = new EmailFinderError('unavailable', 'no');
    expect(await look(later(61))).toMatchObject({ status: 'unavailable', people: [{}] });
    world.finder.failure = new EmailFinderError('limit_reached', 'no');
    expect(await look(later(61))).toMatchObject({ status: 'limit_reached' });
    world.finder.failure = null;
    expect(await look(later(61))).toMatchObject({ status: 'found' });
  });

  it('asks nothing when it is off or the company has no website', async () => {
    expect(await peopleInDepartment({ ...company, websiteDomain: null }, 'product')).toEqual({
      status: 'nobody',
      people: [],
    });
    await look();
    process.env.EMAIL_FINDER_ADAPTER = 'off';
    resetConfig();
    expect(await look()).toEqual({ status: 'off', people: [] });
    expect(world.finder.searches).toHaveLength(1);
  });
});

describe('people who must not be contacted', () => {
  it('are never stored', async () => {
    await addDoNotContact({
      kind: 'address',
      value: 'meera.placeholder@tidewater.example',
      reason: 'asked',
    });
    expect(await look()).toEqual({ status: 'nobody', people: [] });
    expect(await kept()).toEqual([]);
  });

  it('are not even looked for when the whole company is listed', async () => {
    await addDoNotContact({ kind: 'domain', value: DOMAIN, reason: 'asked' });
    expect(await look()).toEqual({ status: 'nobody', people: [] });
    expect(world.finder.searches).toHaveLength(0);
  });

  it.each([
    ['address', 'meera.placeholder@tidewater.example'],
    ['domain', DOMAIN],
  ] as const)('are hidden at once when their %s is listed later', async (kind, value) => {
    await look();
    await addDoNotContact({ kind, value, reason: 'asked' });
    expect((await look()).people).toEqual([]);
    expect(await rows('SELECT 1 FROM company_people WHERE deleted_at IS NULL')).toEqual([]);
  });

  it('are hidden even when an entry was written straight into the list', async () => {
    await look();
    await getPool().query(
      "INSERT INTO do_not_contact_entries (kind, value, reason) VALUES ('address', 'meera.placeholder@tidewater.example', 'by hand')",
    );
    expect((await look()).people).toEqual([]);
  });
});

describe('a person who asks to be forgotten', () => {
  const MEERA = 'meera.placeholder@tidewater.example';

  it('is erased, taken out of unsent pitches, and never found again', async () => {
    const pitchId = await draftedPitch(world);
    await setSizeTier(world.asha, pitchId, 'mid');
    await approvePitch(world.asha, pitchId);
    expect((await getPitch(world.asha, pitchId))!.plan!.to).toMatchObject({ email: MEERA });

    expect(await forgetPerson(` ${MEERA.toUpperCase()} `)).toEqual({ erased: 2 });
    expect(await rows('SELECT 1 FROM company_people')).toEqual([]);
    expect(await rows('SELECT 1 FROM pitch_recipients WHERE email = $1', [MEERA])).toEqual([]);
    const pitch = (await getPitch(world.asha, pitchId))!;
    // The approval covered them, so it no longer stands, and the greeting no longer names them.
    expect(pitch.status).toBe('needs_review');
    expect(pitch.documents!.email.body).toMatch(/^Hello,/);
    expect((await look(later(100))).people).toEqual([]);
  });

  it('stays where a candidate wrote them in, but nothing can be sent to them', async () => {
    const pitchId = await draftedPitch(world);
    await setSizeTier(world.asha, pitchId, 'mid');
    await addRecipient(world.asha, pitchId, {
      type: 'recruiter',
      fullName: 'Meera Placeholder',
      email: MEERA,
    });
    await forgetPerson(MEERA);
    const pitch = (await getPitch(world.asha, pitchId))!;
    expect(pitch.recipients.map((item) => item.type)).toContain('recruiter');
    expect(pitch.approval.blockers.join()).toMatch(/do-not-contact/);
  });

  it('must be a real address', async () => {
    await expect(forgetPerson('everyone')).rejects.toMatchObject({ code: 'validation' });
  });
});

describe('upkeep', () => {
  it('deletes what is older than 90 days, unless a pitch uses it', async () => {
    await look();
    world.finder.addPerson(DOMAIN, {
      fullName: 'Hema Placeholder',
      position: 'Recruiter',
      department: 'hr',
    });
    await peopleInDepartment(company, 'hr', { now: NOW });
    const pitchId = await draftedPitch(world);
    const pitch = (await getPitch(world.asha, pitchId))!;
    const recruiter = pitch.recipients.find((item) => item.type === 'recruiter')!;
    await getPool().query('UPDATE pitch_recipients SET deleted_at = now() WHERE id = $1', [
      recruiter.id,
    ]);
    await runCompanyPeopleUpkeep(later(PEOPLE_KEPT_DAYS - 1));
    expect(await kept()).toHaveLength(2);
    expect(await runCompanyPeopleUpkeep(later(PEOPLE_KEPT_DAYS + 1))).toEqual({ deleted: 1 });
    expect(await kept()).toEqual(['meera.placeholder@tidewater.example']);
    expect(await rows('SELECT 1 FROM company_people_lookups')).toEqual([]);
  });

  it('deletes somebody on the list who was stored in the same moment they were listed', async () => {
    await look();
    await getPool().query(
      "INSERT INTO do_not_contact_entries (kind, value, reason) VALUES ('address', 'meera.placeholder@tidewater.example', 'same moment')",
    );
    expect(await runCompanyPeopleUpkeep(NOW)).toEqual({ deleted: 1 });
    expect(await kept()).toEqual([]);
  });

  it('deletes what was hidden at the next run', async () => {
    await look();
    await addDoNotContact({ kind: 'domain', value: DOMAIN, reason: 'asked' });
    expect(await runCompanyPeopleUpkeep(NOW)).toEqual({ deleted: 1 });
  });
});

describe('people for a role', () => {
  const role = {
    title: 'Senior Product Manager, Checkout',
    department: null,
    descriptionText: 'Own the checkout.',
  };
  const find = (
    tier: 'small' | 'mid' | null,
    more: Partial<Parameters<typeof findPeopleForRole>[0]> = {},
  ) => findPeopleForRole({ role, company, tier, types: undefined, now: NOW, ...more });

  it('gives the best of each type and at most two others', async () => {
    for (const name of ['Asit', 'Bela', 'Charu']) {
      world.finder.addPerson(DOMAIN, {
        fullName: `${name} Placeholder`,
        position: 'Director of Product',
        department: 'product',
      });
    }
    const found = await find('mid');
    expect(found.status).toBe('ok');
    expect(found.choices.hiring_manager).toHaveLength(3);
    expect(found.choices.recruiter).toEqual([]);
  });

  it('spends no second search at a small company whose executives include the right one', async () => {
    world.finder.addPerson(DOMAIN, {
      fullName: 'Kiran Placeholder',
      position: 'Founder & CEO',
      department: 'executive',
    });
    world.finder.addPerson(DOMAIN, {
      fullName: 'Lata Placeholder',
      position: 'Chief Product Officer',
      department: 'executive',
    });
    const found = await find('small');
    expect(found.choices.founder![0]!.person.fullName).toBe('Kiran Placeholder');
    expect(found.choices.hiring_manager![0]!.person.fullName).toBe('Lata Placeholder');
    expect(world.finder.searches.map((search) => search.departments)).toEqual([['executive']]);
  });

  it('does not give one person two places, nor somebody already on the pitch', async () => {
    const found = await find('mid', { taken: ['meera.placeholder@tidewater.example'] });
    expect(found.choices.hiring_manager).toEqual([]);
  });

  it('keeps what it has when the credits run out half way, and says so', async () => {
    await look();
    world.finder.failure = new EmailFinderError('limit_reached', 'no');
    const found = await find('mid');
    expect(found.status).toBe('limit_reached');
    expect(found.choices.hiring_manager).toHaveLength(1);
  });
});
