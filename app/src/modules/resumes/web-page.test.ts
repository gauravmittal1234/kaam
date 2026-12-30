import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import '@/worker/handlers';
import type { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { eraseSteps } from '@/modules/account-deletion/steps';
import { saveProfile } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { PITCH_PROFILE } from '@/test/pitch';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import {
  allowPublicPage,
  blockPublicPage,
  findPublicPage,
  getPublicResume,
  getPublicResumeFile,
  getPitchContact,
  getResumeSettings,
  getResumeSource,
  getWebPage,
  listPagesTakenDown,
  makeResumeFile,
  publicCopyOf,
  publishWebPage,
  saveResumeSettings,
  suggestAddress,
  takeDownWebPage,
} from './index';
import { ONLY_A_NAME } from './public-copy';
import { DEFAULT_SETTINGS, NO_CONTACT, PAGE_PARTS } from './types';
import { MAX_ADDRESSES } from './web-page';

let storage: MemoryStorage;
let asha: number;
let ben: number;
const CONTACT = {
  email: 'asha.reach@example.test',
  phone: '+91 98765 43210',
  city: null,
  links: ['linkedin.com/in/asha-sample'],
};
const form = (change: object = {}) => ({
  address: 'asha-sample',
  contact: NO_CONTACT,
  isUnreachable: true,
  isListed: false,
  ...change,
});
const audits = async () =>
  (
    await getPool().query<{ action: string; detail: object }>(
      `SELECT action, detail FROM audit_logs WHERE action LIKE 'resume_page.%' ORDER BY id`,
    )
  ).rows;

beforeEach(async () => {
  await resetDatabase();
  ({ storage } = useTestPorts());
  asha = await createTestUser('asha');
  ben = await createTestUser('ben');
  await saveProfile(asha, PITCH_PROFILE, {});
  await saveProfile(ben, { ...PITCH_PROFILE, fullName: 'Ben Sample' }, {});
  await saveResumeSettings(asha, { ...DEFAULT_SETTINGS, contact: CONTACT });
  storage.files.clear();
});
afterEach(() => {
  resetPorts();
  delete process.env.INVITED_EMAILS;
  resetConfig();
});
afterAll(() => closeDb());

describe('a person’s own settings', () => {
  it('are kept for them alone, and shape their files', async () => {
    await saveResumeSettings(asha, { ...DEFAULT_SETTINGS, format: 'gulf', contact: CONTACT });
    expect((await getResumeSettings(asha)).format).toBe('gulf');
    // Nothing chosen yet: as we would set it, with the address they sign in with.
    expect(await getResumeSettings(ben)).toEqual({
      ...DEFAULT_SETTINGS,
      contact: { ...DEFAULT_SETTINGS.contact, email: 'ben@example.test' },
    });
    const mine = new TextDecoder().decode((await makeResumeFile(asha, 'txt'))?.bytes);
    const his = new TextDecoder().decode((await makeResumeFile(ben, 'txt'))?.bytes);
    expect(mine).toContain(CONTACT.email);
    expect(his).toContain('Ben Sample');
    expect(his).toContain('ben@example.test');
    expect(his).not.toContain(CONTACT.email);
    expect((await makeResumeFile(asha, 'pdf'))?.name).toBe('Asha Sample - Resume.pdf');
    expect(await makeResumeFile(await createTestUser('new'), 'pdf')).toBeNull();
  });

  it('leave the email off everywhere once it is taken off, and never put it on the web unasked', async () => {
    const said = async () => ({
      file: new TextDecoder().decode((await makeResumeFile(ben, 'txt'))?.bytes),
      pitch: (await getPitchContact(ben)).map((item) => item.text),
    });
    expect((await said()).pitch).toEqual(['ben@example.test']);
    await publishWebPage(ben, form({ address: 'ben-sample' }));
    expect((await getPublicResume('ben-sample'))?.document.contact).toEqual([]);

    const now = await getResumeSettings(ben);
    await saveResumeSettings(ben, { ...now, contact: { ...now.contact, email: '' } });
    expect((await getResumeSettings(ben)).contact.email).toBe('');
    const off = await said();
    expect(off.file).not.toContain('ben@example.test');
    expect(off.pitch).toEqual([]);

    await saveResumeSettings(ben, { ...now, contact: { ...now.contact, email: 'b@example.test' } });
    expect((await said()).pitch).toEqual(['b@example.test']);
  });

  it('are refused with a sentence about what was typed', async () => {
    const save = (contact: object) =>
      saveResumeSettings(asha, { ...DEFAULT_SETTINGS, contact: { ...CONTACT, ...contact } });
    await expect(save({ email: 'nope' })).rejects.toThrow('Check the email address.');
    await expect(save({ phone: 'call me' })).rejects.toThrow('Check the phone number.');
    await expect(save({ links: ['javascript:alert(1)'] })).rejects.toThrow('Check the link.');
    await expect(saveResumeSettings(asha, { format: 'gold' })).rejects.toThrow(
      /could not be saved/,
    );
  });
});

describe('publishing', () => {
  it('asks before a page with nothing but a name goes up', async () => {
    const { headline: _, summary: _s, ...name } = PITCH_PROFILE;
    await saveProfile(
      ben,
      { ...name, headline: null, summary: null, experience: [], education: [], skills: [] },
      {},
    );
    const ask = form({ address: 'ben-sample' });
    await expect(publishWebPage(ben, ask)).rejects.toThrow(ONLY_A_NAME);
    expect(await getPublicResume('ben-sample')).toBeNull();
    await publishWebPage(ben, { ...ask, isBare: true });
    expect((await getPublicResume('ben-sample'))?.document.sections).toEqual([]);
    expect((await getPublicResumeFile('ben-sample'))?.bytes.length).toBeGreaterThan(500);
    // "Publish anyway" says nothing about a page whose every part is hidden.
    const settings = await getResumeSettings(asha);
    const hidden = [...PAGE_PARTS];
    await saveResumeSettings(asha, { ...settings, page: { ...settings.page, hidden } });
    await expect(publishWebPage(asha, form({ isBare: true }))).rejects.toThrow(
      /nothing to publish/,
    );
  });

  it('makes nothing public until it is asked to', async () => {
    expect(await getWebPage(asha)).toMatchObject({ address: null, isLive: false });
    expect(await getPublicResume('asha-sample')).toBeNull();
  });

  it('puts up a copy with no contact line that was not chosen', async () => {
    const { url } = await publishWebPage(asha, form());
    expect(url).toBe('http://localhost:3100/r/asha-sample');
    const page = await getPublicResume('asha-sample');
    expect(page?.document).toMatchObject({ name: 'Asha Sample', contact: [] });
    expect(page?.isListed).toBe(false);
    expect(await getPublicResumeFile('asha-sample')).toMatchObject({
      name: 'Asha Sample - Resume.pdf',
    });

    await publishWebPage(asha, form({ contact: { ...NO_CONTACT, email: true, city: true } }));
    const contact = (await getPublicResume('asha-sample'))?.document.contact;
    expect(contact?.map((item) => item.text)).toEqual(['Bengaluru', CONTACT.email]);
    // The file of the earlier copy is gone, and nothing private is anywhere in the row.
    expect(storage.files.size).toBe(1);
    const { rows } = await getPool().query('SELECT resume_pages::text AS row FROM resume_pages');
    expect(rows[0].row).not.toMatch(/98765|42,?00,?000|4200000|3600000|notice/);
    expect(await audits()).toEqual([
      {
        action: 'resume_page.published',
        detail: { isListed: false, isNewAddress: true, shows: [] },
      },
      {
        action: 'resume_page.updated',
        detail: { isListed: false, isNewAddress: false, shows: ['email', 'city'] },
      },
    ]);
  });

  it('asks how people can reach them, and shows nothing nobody ticked', async () => {
    const ask = /how people can reach you/;
    const unasked = (contact: object = {}) =>
      publishWebPage(asha, form({ isUnreachable: false, contact: { ...NO_CONTACT, ...contact } }));
    await expect(unasked()).rejects.toThrow(ask);
    // A city is no way to reach anybody, and neither is a phone number that is not there.
    await expect(unasked({ city: true })).rejects.toThrow(ask);
    await saveResumeSettings(asha, {
      ...DEFAULT_SETTINGS,
      contact: { ...CONTACT, phone: '' },
    });
    await expect(unasked({ phone: true })).rejects.toThrow(ask);
    expect((await getWebPage(asha)).isLive).toBe(false);

    await unasked({ email: true });
    expect((await getWebPage(asha)).contact).toEqual({ ...NO_CONTACT, email: true });
  });

  it('keeps the copy as it was when the profile changes, and says so to its owner', async () => {
    await publishWebPage(asha, form());
    // Saving again without a change is no change, though every row is written anew.
    await saveProfile(asha, PITCH_PROFILE, {});
    expect((await getWebPage(asha)).hasChanged).toBe(false);
    await saveProfile(asha, { ...PITCH_PROFILE, headline: 'Head of product' }, {});
    expect((await getWebPage(asha)).hasChanged).toBe(true);
    expect((await getPublicResume('asha-sample'))?.document.headline).toBe(PITCH_PROFILE.headline);
    await publishWebPage(asha, form());
    expect((await getPublicResume('asha-sample'))?.document.headline).toBe('Head of product');
    expect((await getWebPage(asha)).hasChanged).toBe(false);
  });

  it('asks nothing either when they have stories that their old design had no place for', async () => {
    const stories = [{ title: 'The slow desk', problem: '', action: 'Moved it', result: '' }];
    await saveResumeSettings(asha, {
      ...DEFAULT_SETTINGS,
      contact: CONTACT,
      special: { ...DEFAULT_SETTINGS.special, stories },
      web: { design: 'cases', palette: 'leaf' },
    });
    await publishWebPage(asha, form());
    const copy = publicCopyOf(
      (await getResumeSource(asha))!,
      await getResumeSettings(asha),
      NO_CONTACT,
    );
    const { stories: _, ...page } = copy.page;
    const web = { design: 'feature', palette: 'bottle' };
    const hash = createHash('sha256')
      .update(JSON.stringify([page, copy.file, copy.look, web, copy.special].filter(Boolean)))
      .digest('hex');
    await getPool().query('UPDATE resume_pages SET content_hash = $1', [hash]);
    expect((await getWebPage(asha)).hasChanged).toBe(false);
  });

  it('asks nothing of the owner of a page whose design we replaced', async () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      contact: CONTACT,
      web: { design: 'data', palette: 'blue' },
    };
    await saveResumeSettings(asha, settings);
    await publishWebPage(asha, form());
    const source = await getResumeSource(asha);
    const { page, file, look } = publicCopyOf(source!, await getResumeSettings(asha), NO_CONTACT);
    const web = { design: 'tiles', palette: 'sky' };
    const hash = createHash('sha256')
      .update(JSON.stringify([page, file, look, web]))
      .digest('hex');
    await getPool().query(
      `UPDATE resume_pages SET content_hash = $1, content = jsonb_set(content::jsonb, '{web}', $2)`,
      [hash, JSON.stringify(web)],
    );
    expect((await getWebPage(asha)).hasChanged).toBe(false);
    expect((await getPublicResume('asha-sample'))?.look).toEqual(settings.web);
    // Another colour is a change of theirs, and waits for them to publish it.
    await saveResumeSettings(asha, { ...settings, web: { design: 'data', palette: 'plum' } });
    expect((await getWebPage(asha)).hasChanged).toBe(true);
  });

  it('gives an address to one person, and keeps an old one from everybody else', async () => {
    expect(await suggestAddress('Asha Sample')).toBe('asha-sample');
    await publishWebPage(asha, form());
    expect(await suggestAddress('Asha Sample')).toMatch(/^asha-sample-\d{4}$/);
    expect(await suggestAddress('आशा')).toMatch(/^cv-\d{4}$/);
    await expect(publishWebPage(ben, form())).rejects.toThrow(/taken/);
    expect(await getWebPage(ben)).toMatchObject({ isLive: false, address: null });

    await publishWebPage(asha, form({ address: 'asha-pm' }));
    expect(await getPublicResume('asha-sample')).toBeNull();
    expect(await getPublicResume('asha-pm')).not.toBeNull();
    await expect(publishWebPage(ben, form())).rejects.toThrow(/taken/);
    // She may go back to it.
    await publishWebPage(asha, form());
    expect(await getPublicResume('asha-pm')).toBeNull();
    expect(await getPublicResume('asha-sample')).not.toBeNull();
  });

  it('refuses a bad address, and an address too many', async () => {
    await expect(publishWebPage(asha, form({ address: 'admin' }))).rejects.toThrow(/kept for/);
    await expect(publishWebPage(asha, form({ address: 'a b' }))).rejects.toThrow(/small letters/);
    for (let n = 0; n < MAX_ADDRESSES; n += 1) {
      await publishWebPage(asha, form({ address: `asha-${n}` }));
    }
    await expect(publishWebPage(asha, form({ address: 'asha-more' }))).rejects.toMatchObject({
      code: 'rate_limited',
    });
    await publishWebPage(asha, form({ address: 'asha-0' }));
    expect(storage.files.size).toBe(1);
  });

  it('lets two people asking for one address at once have it once', async () => {
    const results = await Promise.allSettled([
      publishWebPage(asha, form({ address: 'the-sample' })),
      publishWebPage(ben, form({ address: 'the-sample' })),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const refused = results.find((result) => result.status === 'rejected');
    expect(String(refused?.reason)).toMatch(/taken/);
    expect(storage.files.size).toBe(1);
  });

  it('needs a profile and something to show', async () => {
    await expect(publishWebPage(await createTestUser('new'), form())).rejects.toThrow(
      /Add your resume first/,
    );
    await saveResumeSettings(asha, {
      ...DEFAULT_SETTINGS,
      sections: { summary: false, experience: false, education: false, skills: false },
    });
    await expect(publishWebPage(asha, form())).rejects.toThrow(/nothing to publish/);
  });

  it('is open to search engines only when chosen, and never while Rolish is private', async () => {
    await publishWebPage(asha, form({ isListed: true }));
    expect((await getPublicResume('asha-sample'))?.isListed).toBe(true);
    process.env.INVITED_EMAILS = 'asha@example.test';
    resetConfig();
    expect((await getPublicResume('asha-sample'))?.isListed).toBe(false);
  });
});

describe('taking a page down', () => {
  it('deletes the copy and its file at once, for its owner only', async () => {
    await publishWebPage(asha, form());
    await takeDownWebPage(ben);
    expect(await getPublicResume('asha-sample')).not.toBeNull();
    await takeDownWebPage(asha);
    expect(await getPublicResume('asha-sample')).toBeNull();
    expect(await getPublicResumeFile('asha-sample')).toBeNull();
    expect(storage.files.size).toBe(0);
    expect(await getWebPage(asha)).toMatchObject({ isLive: false, address: 'asha-sample' });
    const { rows } = await getPool().query('SELECT content FROM resume_pages');
    expect(rows).toEqual([{ content: null }]);
    await takeDownWebPage(asha);
  });

  it('happens by itself when the account closes', async () => {
    await publishWebPage(asha, form());
    await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [asha]);
    expect(await getPublicResume('asha-sample')).toBeNull();
    expect(await getPublicResumeFile('asha-sample')).toBeNull();
    await expect(publishWebPage(asha, form())).rejects.toMatchObject({ code: 'unauthenticated' });

    await publishWebPage(ben, form({ address: 'ben-sample' }));
    const erase = eraseSteps().find(([name]) => name === 'resumes')?.[1];
    const person = { userId: asha, kind: 'candidate', email: null } as const;
    await erase?.({ ...person, closedAt: new Date(), now: new Date() });
    await erase?.({ ...person, closedAt: new Date(), now: new Date() });
    for (const table of ['resume_pages', 'resume_page_addresses']) {
      expect((await getPool().query(`SELECT 1 FROM ${table}`)).rows, table).toHaveLength(1);
    }
    expect((await getPool().query('SELECT 1 FROM resume_settings')).rows).toEqual([]);
    expect(storage.files.size).toBe(1);
    expect(await getPublicResume('ben-sample')).not.toBeNull();
  });
});

describe('staff', () => {
  it('take a page down with a reason, and it stays down until they allow it', async () => {
    await publishWebPage(asha, form());
    const found = await findPublicPage('https://app.example/r/Asha-Sample?x=1');
    expect(Object.keys(found ?? {}).sort()).toEqual([
      'address',
      'blockedAt',
      'blockedReason',
      'pageId',
      'publishedAt',
    ]);
    const { pageId } = found!;
    await blockPublicPage(pageId, { reason: 'impersonation', by: 'staff:7' });
    expect(await getPublicResume('asha-sample')).toBeNull();
    expect(storage.files.size).toBe(0);
    expect((await getWebPage(asha)).blocked).toMatchObject({ reason: 'impersonation' });
    await expect(publishWebPage(asha, form())).rejects.toThrow(/took this page down/);
    // Another address is no way round it.
    await expect(publishWebPage(asha, form({ address: 'asha-two' }))).rejects.toThrow(/took this/);
    expect(await listPagesTakenDown()).toMatchObject([{ pageId, address: 'asha-sample' }]);
    await expect(blockPublicPage(pageId, { reason: 'abuse', by: 'staff:7' })).rejects.toMatchObject(
      { code: 'conflict' },
    );

    await allowPublicPage(pageId, { by: 'staff:7' });
    // Allowed is not published: that is for the person.
    expect(await getPublicResume('asha-sample')).toBeNull();
    await publishWebPage(asha, form());
    expect(await getPublicResume('asha-sample')).not.toBeNull();
    expect((await audits()).map((row) => row.action)).toEqual([
      'resume_page.published',
      'resume_page.blocked',
      'resume_page.allowed',
      'resume_page.published',
    ]);
    expect(await findPublicPage('nobody-here')).toBeNull();
    await expect(allowPublicPage(9999, { by: 'staff:7' })).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});
