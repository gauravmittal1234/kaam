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
    candidateName: 'Asha Sample',
    role: { title: 'Senior Product Manager', companyName: 'Tidewater Pay' },
    link: 'https://jobs.tidewater.example/spm',
    latest: { title: 'Senior Product Manager', company: 'Lantern Labs' },
  };
  it('puts the line of the profile beside the line of the posting', () => {
    const block = forwardBlock({
      ...base,
      reasons: [
        {
          skill: 'Pricing',
          need: '• Run pricing for new payment methods',
          yours: { text: 'Ran the pricing test.', where: 'Senior Product Manager, Lantern Labs' },
        },
        { skill: 'SQL', need: 'Know SQL', yours: null },
      ],
    });
    expect(block).toBe(
      [
        'Asha Sample, for Senior Product Manager at Tidewater Pay',
        '',
        'Why I could fit:',
        '• The job asks: “Run pricing for new payment methods”',
        '  I did: “Ran the pricing test.” (Senior Product Manager, Lantern Labs)',
        '• The job asks: “Know SQL”',
        '  I have: SQL, in my skills',
        '',
        'The job: https://jobs.tidewater.example/spm',
      ].join('\n'),
    );
    expect(forwardMessage('Priya', block)).toMatch(/^Hi Priya, would you pass this on/);
  });
  it('claims nothing when nothing lines up', () => {
    const block = forwardBlock({ ...base, reasons: [], link: null });
    expect(block).not.toContain('fit');
    expect(block).toContain('My latest job: Senior Product Manager, Lantern Labs');
    expect(block).toContain('The job is posted on Rolish.');
    expect(forwardBlock({ ...base, reasons: [], latest: null })).not.toContain('latest');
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
