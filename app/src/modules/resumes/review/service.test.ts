import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { getConfirmedProfile, profileToForm, saveProfile } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { PITCH_PROFILE } from '@/test/pitch';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { jobKeys } from '../build';
import { getResumeSettings, getResumeSource, saveResumeSettings } from '../settings';
import { DEFAULT_SETTINGS } from '../types';
import { linesEdit } from './engine';
import { applyReviewEdits } from './service';

let asha: number;
let ben: number;
beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
  asha = await createTestUser('asha');
  ben = await createTestUser('ben');
  await saveProfile(asha, PITCH_PROFILE, {});
  await saveProfile(ben, { ...PITCH_PROFILE, fullName: 'Ben Sample' }, {});
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const NEW = 'Built the weekly merchant health report, saving 6 hours a week';
/** New words for the one line of the second job. */
async function reword(userId: number, text = NEW) {
  const source = await getResumeSource(userId);
  if (!source) throw new Error('no profile');
  const key = jobKeys(source.experience)[1];
  return {
    key,
    edit: linesEdit(key?.key as string, source.experience[1]?.highlights as string[], { 0: text }),
  };
}

describe('putting a change on the resume', () => {
  it('changes the profile as the person’s own words, and undo puts it back', async () => {
    const before = await getResumeSource(asha);
    const { edit, key } = await reword(asha);
    await saveResumeSettings(asha, { ...DEFAULT_SETTINGS, hiddenLines: [key?.lines[0]] });

    const result = await applyReviewEdits(asha, [edit]);
    const profile = await getConfirmedProfile(asha);
    expect(profile?.experience[1]?.highlights[0]).toMatchObject({ text: NEW, origin: 'candidate' });
    expect(result.source).toEqual(await getResumeSource(asha));
    // It was left out of the resume, and still is.
    const renamed = jobKeys(result.source.experience)[1]?.lines[0];
    expect((await getResumeSettings(asha)).hiddenLines).toEqual([renamed]);

    await applyReviewEdits(asha, result.undo);
    expect(await getResumeSource(asha)).toEqual(before);
    expect((await getResumeSettings(asha)).hiddenLines).toEqual([key?.lines[0]]);
  });

  it('touches only the caller’s own profile', async () => {
    const other = await getResumeSource(ben);
    const { edit } = await reword(asha);
    await applyReviewEdits(asha, [edit]);
    expect(await getResumeSource(ben)).toEqual(other);
    const nobody = await createTestUser('chitra');
    await expect(applyReviewEdits(nobody, [edit])).rejects.toMatchObject({ code: 'not_found' });
  });

  it('changes nothing when the line was changed somewhere else', async () => {
    const { edit } = await reword(asha);
    const other = await reword(asha, 'Words from another window');
    await applyReviewEdits(asha, [other.edit]);
    await expect(applyReviewEdits(asha, [edit])).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringContaining('has changed since you opened the page') as string,
    });
    expect((await getResumeSource(asha))?.experience[1]?.highlights).toEqual([
      'Words from another window',
    ]);
  });

  it('never saves over a profile that changed a moment ago', async () => {
    const profile = await getConfirmedProfile(asha);
    if (!profile) throw new Error('no profile');
    const { input } = profileToForm(profile);
    await saveProfile(asha, { ...input, headline: 'First' }, { onlyOver: profile.updatedAt });
    await expect(
      saveProfile(asha, { ...input, headline: 'Second' }, { onlyOver: profile.updatedAt }),
    ).rejects.toMatchObject({ code: 'conflict' });
    expect((await getConfirmedProfile(asha))?.headline).toBe('First');
  });

  it('saves a contact line that is right, and says what is wrong with one that is not', async () => {
    await applyReviewEdits(asha, [{ kind: 'contact', phone: '+91 98765 43210' }]);
    expect((await getResumeSettings(asha)).contact.phone).toBe('+91 98765 43210');
    await expect(
      applyReviewEdits(asha, [{ kind: 'contact', email: 'nope' }]),
    ).rejects.toMatchObject({ message: 'Check the email address.' });
  });

  it('remembers what was left as it is, and what it aims at', async () => {
    await applyReviewEdits(asha, [
      { kind: 'aside', ids: ['tense/abc:def'], isAside: true },
      { kind: 'aim', target: { kind: 'family', family: 'sales' } },
    ]);
    expect((await getResumeSettings(asha)).review).toEqual({
      target: { kind: 'family', family: 'sales' },
      setAside: ['tense/abc:def'],
    });
  });

  it('refuses what it cannot read, and a design there is not', async () => {
    for (const input of [null, [], [{ kind: 'drop table' }], [{ kind: 'format', to: 'neon' }]]) {
      await expect(applyReviewEdits(asha, input)).rejects.toMatchObject({ code: 'validation' });
    }
  });

  it('keeps settings from before there was a review', async () => {
    const { review: _, ...old } = { ...DEFAULT_SETTINGS, accent: 'wine' as const };
    await getPool().query('INSERT INTO resume_settings (user_id, settings) VALUES ($1, $2)', [
      asha,
      old,
    ]);
    expect(await getResumeSettings(asha)).toMatchObject({
      review: DEFAULT_SETTINGS.review,
      accent: 'wine',
    });
  });

  it('writes down that something changed, and never the words', async () => {
    const { edit } = await reword(asha);
    await applyReviewEdits(asha, [edit]);
    const { rows } = await getPool().query(
      `SELECT detail FROM audit_logs WHERE action = 'resume.review_applied'`,
    );
    expect(rows).toEqual([{ detail: { kinds: 'lines' } }]);
  });
});
