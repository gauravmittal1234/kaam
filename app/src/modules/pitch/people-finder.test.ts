import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetConfig } from '@/lib/config';
import { getPool } from '@/lib/db';
import { EmailFinderError } from '@/ports/email-finder';
import { resetPorts } from '@/ports/registry';
import {
  addCandidate,
  draftedPitch,
  POSTING,
  setUpPitchWorld,
  type PitchWorld,
} from '@/test/pitch';
import {
  addDoNotContact,
  addRecipient,
  approvePitch,
  chooseOtherPerson,
  contactHelpText,
  getPitch,
  listOtherPeople,
  PITCH_NAME_LOOKUPS_PER_DAY,
  removeRecipient,
  setSizeTier,
} from './index';
import { addressSourceText, nameSourceText } from './format';

const DOMAIN = 'tidewater.example';
let world: PitchWorld;
let pitchId: number;

function setAdapter(values: Record<string, string>) {
  Object.assign(process.env, values);
  resetConfig();
}
afterEach(() => {
  for (const name of ['EMAIL_FINDER_ADAPTER', 'HUNTER_API_KEY', 'EMAIL_FINDER_CREDITS_PER_MONTH']) {
    delete process.env[name];
  }
  resetConfig();
  resetPorts();
});

const view = async () => (await getPitch(world.asha, pitchId))!;
const byType = async (type: string) => (await view()).recipients.find((item) => item.type === type);
const staff = () => {
  const add = (fullName: string, position: string, department: string) =>
    world.finder.addPerson(DOMAIN, { fullName, position, department });
  add('Meera Placeholder', 'Head of Product', 'product');
  add('Asit Placeholder', 'Director of Product, Growth', 'product');
  add('Bela Placeholder', 'Product Manager', 'product');
  add('Hema Placeholder', 'Talent Acquisition Lead', 'hr');
  add('Kiran Placeholder', 'Founder & CEO', 'executive');
};

describe('a pitch with the people the finder names', () => {
  it('goes to the head of the area and a recruiter, each with its reason and source', async () => {
    world = await setUpPitchWorld({ sizeBand: '51-200' });
    staff();
    pitchId = await draftedPitch(world);
    const pitch = await view();
    expect(pitch.plan).toMatchObject({
      to: { type: 'hiring_manager', fullName: 'Meera Placeholder' },
      cc: { type: 'recruiter', fullName: 'Hema Placeholder' },
    });
    expect(pitch.documents!.email.body).toMatch(/^Hi Meera,/);
    const manager = pitch.plan!.to!;
    expect(manager).toMatchObject({
      email: 'meera.placeholder@tidewater.example',
      nameSource: 'finder',
      emailSource: 'finder',
      emailConfidence: 'high',
      isEmailVerified: false,
      emailProvenance: 'worked_out',
    });
    expect(nameSourceText(manager)).toBe(
      'found by an email finder. Head of Product at the company; the role is in product',
    );
    expect(addressSourceText(manager)).toBe(
      'found by an email finder, not verified; it was worked out from how the company writes its addresses',
    );
    expect(pitch.contactHelp).toBeNull();
    // Nothing goes out without the candidate.
    expect(pitch.status).toBe('needs_review');
  });

  it('goes to the founder at a small company', async () => {
    world = await setUpPitchWorld({ sizeBand: '11-50' });
    staff();
    pitchId = await draftedPitch(world);
    expect((await view()).plan!.to).toMatchObject({
      type: 'founder',
      fullName: 'Kiran Placeholder',
    });
    expect(await byType('recruiter')).toBeUndefined();
  });

  it('keeps the people the post names, and spends no search on their places', async () => {
    world = await setUpPitchWorld({
      sizeBand: '51-200',
      posting: `${POSTING}\nHiring manager: Priya Example`,
    });
    staff();
    pitchId = await draftedPitch(world);
    expect(await byType('hiring_manager')).toMatchObject({
      fullName: 'Priya Example',
      nameSource: 'job_post',
      email: null,
    });
    expect(await byType('recruiter')).toMatchObject({ nameSource: 'finder' });
    expect(world.finder.searches.map((search) => search.departments)).toEqual([['hr']]);
  });

  it('is shared: the second candidate’s pitch searches nothing', async () => {
    world = await setUpPitchWorld({ sizeBand: '51-200' });
    staff();
    pitchId = await draftedPitch(world);
    expect(world.finder.searches).toHaveLength(2);
    const other = await addCandidate('bo');
    const second = await draftedPitch(world, other);
    expect(world.finder.searches).toHaveLength(2);
    expect((await getPitch(other, second))!.plan!.to).toMatchObject({
      fullName: 'Meera Placeholder',
    });
  });

  it.each([
    ['is off', () => setAdapter({ EMAIL_FINDER_ADAPTER: 'off' })],
    [
      'has no credits left',
      () => (world.finder.failure = new EmailFinderError('limit_reached', 'no')),
    ],
    ['breaks', () => (world.finder.failure = new Error('boom'))],
    ['knows nobody', () => world.finder.clearPeople()],
  ])('is what it was before when the finder %s', async (_name, prepare) => {
    world = await setUpPitchWorld({ sizeBand: '51-200' });
    staff();
    prepare();
    pitchId = await draftedPitch(world);
    const pitch = await view();
    expect(pitch.status).toBe('needs_review');
    expect(pitch.recipients.map((item) => item.type)).toEqual(['careers_inbox']);
  });
});

describe('somebody else', () => {
  beforeEach(async () => {
    world = await setUpPitchWorld({ sizeBand: '51-200' });
    staff();
    pitchId = await draftedPitch(world);
  });

  it('offers the others who fit without a search, and puts the chosen one in place', async () => {
    const searches = world.finder.searches.length;
    const others = await listOtherPeople(world.asha, pitchId, 'hiring_manager');
    // The CEO and the product manager do not fit, and the present one is not "somebody else".
    expect(others).toEqual([
      {
        personId: expect.any(Number),
        fullName: 'Asit Placeholder',
        position: 'Director of Product, Growth',
        reason: 'Director of Product, Growth at the company; the role is in product',
      },
    ]);
    await approvePitch(world.asha, pitchId);
    await chooseOtherPerson(world.asha, pitchId, {
      type: 'hiring_manager',
      personId: others[0]!.personId,
    });
    expect(world.finder.searches).toHaveLength(searches);
    const pitch = await view();
    expect(pitch.plan!.to).toMatchObject({ fullName: 'Asit Placeholder', nameSource: 'finder' });
    expect(pitch.documents!.email.body).toMatch(/^Hi Asit,/);
    expect(pitch.status).toBe('needs_review');
  });

  it('is only for the pitch’s owner, and only for people on offer', async () => {
    const other = await addCandidate('bo');
    const [person] = await listOtherPeople(world.asha, pitchId, 'hiring_manager');
    const input = { type: 'hiring_manager', personId: person!.personId };
    await expect(listOtherPeople(other, pitchId, 'recruiter')).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(chooseOtherPerson(other, pitchId, input)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(
      chooseOtherPerson(world.asha, pitchId, { ...input, type: 'recruiter' }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      chooseOtherPerson(world.asha, pitchId, { ...input, type: 'careers_inbox' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await addDoNotContact({
      kind: 'address',
      value: 'asit.placeholder@tidewater.example',
      reason: 'asked',
    });
    await expect(chooseOtherPerson(world.asha, pitchId, input)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

describe('a name the candidate gives', () => {
  beforeEach(async () => {
    world = await setUpPitchWorld({ sizeBand: '51-200' });
    staff();
    pitchId = await draftedPitch(world);
  });

  it('gets the address found before, without a paid search', async () => {
    // Not in the finder's by-name answers: only the stored people know this address.
    await addRecipient(world.asha, pitchId, { type: 'founder', fullName: 'asit placeholder' });
    expect(await byType('founder')).toMatchObject({
      email: 'asit.placeholder@tidewater.example',
      nameSource: 'candidate',
      emailSource: 'finder',
    });
  });

  it('is looked up for a few names a day only: the credits are everybody’s', async () => {
    world.finder.set(DOMAIN, 'Last Person', 'last@tidewater.example');
    const name = (fullName: string) =>
      addRecipient(world.asha, pitchId, { type: 'founder', fullName });
    for (let index = 0; index < PITCH_NAME_LOOKUPS_PER_DAY; index += 1) await name('No Body');
    expect(await name('Last Person')).toEqual({ hasEmail: false });
    await getPool().query("UPDATE pitch_recipients SET created_at = now() - interval '25 hours'");
    expect(await name('Last Person')).toEqual({ hasEmail: true });
  });
});

describe('when nobody was found', () => {
  beforeEach(async () => {
    world = await setUpPitchWorld({ sizeBand: '51-200' });
    pitchId = await draftedPitch(world);
  });

  it('says what the candidate can do: the inbox, the company’s page, an address, the text', async () => {
    const { contactHelp, documents } = await view();
    expect(contactHelp).toEqual({
      reason: 'nobody_found',
      options: [
        { kind: 'type_address' },
        { kind: 'careers_inbox', email: 'careers@tidewater.example' },
        { kind: 'apply_link', url: 'https://jobs.tidewater.example/spm-checkout' },
        { kind: 'copy_text', subject: documents!.email.title, body: documents!.email.body },
      ],
    });
    expect(contactHelpText(contactHelp!)).toMatch(/^We found nobody/);
  });

  it('still names the inbox after the candidate took it off, but not when it is listed', async () => {
    const kinds = async () => (await view()).contactHelp!.options.map((option) => option.kind);
    await removeRecipient(world.asha, pitchId, (await byType('careers_inbox'))!.id);
    expect(await kinds()).toContain('careers_inbox');
    await addDoNotContact({ kind: 'address', value: 'careers@tidewater.example', reason: 'x' });
    expect(await kinds()).not.toContain('careers_inbox');
  });

  it('goes away when somebody with an address is there', async () => {
    await setSizeTier(world.asha, pitchId, 'mid').catch(() => undefined);
    await addRecipient(world.asha, pitchId, { type: 'recruiter', fullName: 'Dev Placeholder' });
    expect((await view()).contactHelp).not.toBeNull();
    await addRecipient(world.asha, pitchId, {
      type: 'recruiter',
      fullName: 'Dev Placeholder',
      email: 'dev@tidewater.example',
    });
    expect((await view()).contactHelp).toBeNull();
  });

  it('says when the month’s searches are used up, or the finder is off', async () => {
    setAdapter({
      EMAIL_FINDER_ADAPTER: 'hunter',
      HUNTER_API_KEY: 'k-123456789',
      EMAIL_FINDER_CREDITS_PER_MONTH: '0',
    });
    expect((await view()).contactHelp!.reason).toBe('limit_reached');
    setAdapter({ EMAIL_FINDER_ADAPTER: 'off' });
    expect((await view()).contactHelp!.reason).toBe('finder_off');
  });
});
