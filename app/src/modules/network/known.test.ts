import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/lib/db';
import { saveProfile } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { PITCH_PROFILE } from '@/test/pitch';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import {
  addKnownPerson,
  deleteAllConnections,
  forwardBlock,
  forwardMessage,
  importConnections,
  linkTo,
  listConnections,
} from './index';

const csv = (...rows: string[]) =>
  new TextEncoder().encode(
    ['First Name,Last Name,URL,Email Address,Company,Position,Connected On', ...rows].join('\n'),
  );

describe('what the profile says about a company', () => {
  const places = { work: ['Lantern Labs Pvt Ltd'], college: ['Anna University'] };
  it('links an old employer and a college that is hiring, by the same name only', () => {
    expect(linkTo('Lantern Labs', places)).toEqual({
      kind: 'worked',
      place: 'Lantern Labs Pvt Ltd',
    });
    expect(linkTo('Anna University', places)?.kind).toBe('studied');
    expect(linkTo('Lantern', places)).toBeNull();
    expect(linkTo('', places)).toBeNull();
  });
});

describe('the note to pass on', () => {
  const base = {
    role: { title: 'Senior Product Manager', companyName: 'Tidewater Pay' },
    link: 'https://jobs.tidewater.example/spm',
    latest: { title: 'Product Manager', company: 'Lantern Labs', highlights: [] as string[] },
  };
  const did = (text: string) => ({
    skill: 'Pricing',
    need: 'Run pricing',
    yours: { text, title: 'Product Manager', company: 'Harbour Works' },
  });
  it('is three sentences a friend can read on a phone, with one proof and the link', () => {
    const block = forwardBlock({
      ...base,
      reasons: [did('• Ran the pricing test for 3 plans.'), did('Led a team of 4.')],
    });
    expect(forwardMessage('Priya', block)).toBe(
      'Hi Priya, I’d like to apply for the Senior Product Manager role at Tidewater Pay. ' +
        'At Harbour Works I ran the pricing test for 3 plans. ' +
        'Could you pass this on to whoever is hiring for it? https://jobs.tidewater.example/spm',
    );
  });
  it('takes the proof from the newest job when no line of the posting is answered', () => {
    const latest = {
      ...base.latest,
      highlights: ['Responsible for pricing', 'Shipped UPI refunds'],
    };
    expect(forwardBlock({ ...base, reasons: [], latest })).toContain(
      'At Lantern Labs I shipped UPI refunds.',
    );
  });
  it('never bends a line that does not say what they did, nor quotes a long one', () => {
    for (const text of [
      'Responsible for pricing',
      'Need based pricing work',
      'Leads pricing',
      `Ran ${'a very long test '.repeat(12)}`,
      'Ran a test. Then left',
    ]) {
      expect(forwardBlock({ ...base, reasons: [did(text)] })).toContain(
        'My latest job is Product Manager at Lantern Labs.',
      );
    }
  });
  it('claims nothing without a profile line, and says where a job without a page is', () => {
    expect(forwardBlock({ ...base, reasons: [], link: null, latest: null })).toBe(
      'I’d like to apply for the Senior Product Manager role at Tidewater Pay, which is posted on Rolish. ' +
        'Could you pass this on to whoever is hiring for it?',
    );
  });
});

describe('adding somebody by hand', () => {
  let asha: number;
  beforeEach(async () => {
    await resetDatabase();
    useTestPorts();
    asha = await createTestUser('asha');
    await saveProfile(asha, PITCH_PROFILE, {});
  });
  afterEach(() => resetPorts());
  afterAll(() => closeDb());
  const list = async () => (await listConnections(asha, {})).items;
  const priya = {
    name: 'Priya  Rao',
    company: 'Tidewater Pay',
    knownFrom: 'work',
    knownAt: 'Lantern Labs (fictional)',
  };

  it('keeps the name, the company and how they know them, and no address', async () => {
    const person = await addKnownPerson(asha, priya);
    expect(person).toMatchObject({
      name: 'Priya Rao',
      companyName: 'Tidewater Pay',
      knownFrom: 'work',
      knownAt: 'Lantern Labs (fictional)',
      profileUrl: null,
      isInLatestExport: true,
    });
  });

  it('takes a place only from their own profile, never free words', async () => {
    const person = await addKnownPerson(asha, { ...priya, knownAt: 'a divorce lawyer' });
    expect(person.knownAt).toBeNull();
    expect((await addKnownPerson(asha, { ...priya, knownFrom: 'friend' })).knownAt).toBeNull();
  });

  it('does not add the same person at the same company twice', async () => {
    await addKnownPerson(asha, priya);
    await addKnownPerson(asha, { ...priya, name: 'priya rao', knownFrom: 'friend' });
    expect(await list()).toMatchObject([{ name: 'Priya Rao', knownFrom: 'friend' }]);
  });

  it('refuses a missing name, company or way of knowing, and a hiring account', async () => {
    await expect(addKnownPerson(asha, { ...priya, name: ' ' })).rejects.toThrow('name');
    await expect(addKnownPerson(asha, { ...priya, company: '' })).rejects.toThrow('company');
    await expect(addKnownPerson(asha, { ...priya, knownFrom: 'x' })).rejects.toThrow(
      'how you know',
    );
    const hira = await createTestUser('hira', 'hiring');
    await expect(addKnownPerson(hira, priya)).rejects.toThrow();
  });

  it('is the same person when the file comes, and keeps how they know them', async () => {
    await addKnownPerson(asha, priya);
    await importConnections(
      asha,
      csv('Priya,Rao,https://www.linkedin.com/in/priya-rao,,,,12 Mar 2023'),
    );
    expect(await list()).toMatchObject([
      {
        name: 'Priya Rao',
        companyName: 'Tidewater Pay',
        knownFrom: 'work',
        profileUrl: 'https://www.linkedin.com/in/priya-rao',
      },
    ]);
  });

  it('does not take a namesake for them', async () => {
    await addKnownPerson(asha, priya);
    await importConnections(
      asha,
      csv(
        'Priya,Rao,https://www.linkedin.com/in/priya-1,,Other Company,Analyst,12 Mar 2023',
        'Dev,Malhotra,https://www.linkedin.com/in/dev,,,,12 Mar 2023',
      ),
    );
    const held = await list();
    expect(held).toHaveLength(3);
    expect(held.find((person) => person.companyName === 'Tidewater Pay')).toMatchObject({
      profileUrl: null,
      isInLatestExport: true,
    });
  });

  it('is erased with the rest', async () => {
    await addKnownPerson(asha, priya);
    expect(await deleteAllConnections(asha)).toEqual({ deleted: 1 });
    expect(await list()).toEqual([]);
  });
});
