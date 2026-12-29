import { fakeFeedRole } from '@/adapters/fakes/fake-job-feed';
import { importManualRoles } from '@/modules/roles';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { saveProfile, saveVoiceIntro } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { fakeAudio } from '@/test/audio';
import {
  addCandidate,
  claimsFrom,
  draftedPitch,
  EVIDENCE,
  latestRunId,
  PITCH_PROFILE,
  S,
  setUpPitchWorld,
  verdictsFrom,
  type PitchWorld,
} from '@/test/pitch';
import {
  addDoNotContact,
  addRecipient,
  approvePitch,
  getApprovedPitch,
  getPitch,
  getPitchStatus,
  isDoNotContact,
  putRecipientFirst,
  PITCH_RECHECKS_PER_DAY,
  removeRecipient,
  requestRecheck,
  restoreDocumentVersion,
  runPitchRecheck,
  saveDocument,
  setSizeTier,
  setVoiceIntroIncluded,
} from './index';

let world: PitchWorld;
let pitchId: number;
afterEach(() => resetPorts());
afterAll(() => closeDb());

const view = async (id = pitchId, userId = world.asha) => (await getPitch(userId, id))!;
const emailBody = async () => (await view()).documents!.email.body;
const NEW = 'I also led a team of 40 engineers.';
const stateOf = async (text: string) =>
  (await view()).documents!.email.blocks.flat().find((unit) => unit.text === text)?.state;

async function recheck(evidence = EVIDENCE, reject: string[] = [], skip: string[] = []) {
  await requestRecheck(world.asha, pitchId);
  world.llm.script(claimsFrom(evidence, { skip }), verdictsFrom(reject));
  await runPitchRecheck(pitchId, await latestRunId(pitchId));
}

/** A pitch with a size and a hiring manager with an address: ready to approve. */
async function readyToApprove() {
  await setSizeTier(world.asha, pitchId, 'mid');
  await addRecipient(world.asha, pitchId, {
    type: 'hiring_manager',
    fullName: 'Priya Example',
    email: 'priya@tidewater.example',
  });
}

describe('the greeting', () => {
  beforeEach(async () => {
    world = await setUpPitchWorld();
    pitchId = await draftedPitch(world);
  });

  it('follows the person the first email goes to, and needs no new check', async () => {
    expect(await emailBody()).toMatch(/^Hello,\n/);
    await readyToApprove();
    expect(await emailBody()).toMatch(/^Hi Priya,\n/);
    expect((await view()).counts.notChecked).toBe(0);
    await removeRecipient(world.asha, pitchId, (await view()).plan!.to!.id);
    expect(await emailBody()).toMatch(/^Hello,\n/);
  });

  it('leaves an opening the candidate wrote', async () => {
    const own = (await emailBody()).replace('Hello,', 'Dear hiring team,');
    await saveDocument(world.asha, pitchId, 'email', { title: S.subject, body: own });
    await readyToApprove();
    expect(await emailBody()).toMatch(/^Dear hiring team,\n/);
  });
});

describe('editing a pitch', () => {
  beforeEach(async () => {
    world = await setUpPitchWorld();
    pitchId = await draftedPitch(world);
  });

  it('does not write over a version saved after the edit was begun', async () => {
    const body = await emailBody();
    const save = (text: string, fromVersion: number) =>
      saveDocument(world.asha, pitchId, 'email', { title: S.subject, body: text, fromVersion });
    expect(await save(`${body}\n\nFirst window.`, 1)).toEqual({ changed: true });
    expect(await save(`${body}\n\nSecond window.`, 1)).toEqual({ changed: false, isBehind: true });
    expect(await emailBody()).toContain('First window.');
    // Told about it, they may still choose their own: the other stays in the history.
    expect(await save(`${body}\n\nSecond window.`, 2)).toEqual({ changed: true });
    expect((await view()).documents!.email.versions).toHaveLength(3);
  });

  it('does not mark a plain question about talking as a claim that is not checked', async () => {
    const ask = 'Could we speak this week?';
    const claim = 'Did you know I led 40 engineers, and can we talk?';
    const body = (await emailBody()).replace(S.ask, `${ask} ${claim}`);
    await saveDocument(world.asha, pitchId, 'email', { title: S.subject, body });
    expect(await stateOf(ask)).toBe('plain');
    expect(await stateOf(claim)).toBe('not_checked');
    expect((await view()).counts.notChecked).toBe(1);
  });

  it('saves an edit as a new version and marks only the new sentence "not checked"', async () => {
    const body = (await emailBody()).replace(S.ask, `${NEW} ${S.ask}`);
    expect(await saveDocument(world.asha, pitchId, 'email', { title: S.subject, body })).toEqual({
      changed: true,
    });
    const pitch = await view();
    const { email } = pitch.documents!;
    expect(email).toMatchObject({ versionNo: 2, author: 'candidate', notCheckedCount: 1 });
    expect(await stateOf(NEW)).toBe('not_checked');
    // Sentences that did not change keep their evidence.
    expect(await stateOf(S.result)).toBe('supported');
    expect(pitch.claims.filter((claim) => claim.doc === 'email')).toHaveLength(3);
    expect(pitch.counts).toMatchObject({ notChecked: 1, flagged: 0 });
    expect(email.versions.map((item) => [item.versionNo, item.author])).toEqual([
      [2, 'candidate'],
      [1, 'ai'],
    ]);
    // The other documents are untouched.
    expect(pitch.documents!.caseStudy.versionNo).toBe(1);
  });

  it('marks a re-worded sentence "not checked" and stops showing the claim made for the old wording', async () => {
    const changed = S.result.replace('31% to 22%', '31% to 12%');
    await saveDocument(world.asha, pitchId, 'email', {
      title: S.subject,
      body: (await emailBody()).replace(S.result, changed),
    });
    expect(await stateOf(changed)).toBe('not_checked');
    const pitch = await view();
    expect(pitch.claims.some((claim) => claim.sentence === S.result)).toBe(false);
  });

  it('marks a changed subject "not checked"', async () => {
    await saveDocument(world.asha, pitchId, 'email', {
      title: 'I doubled revenue',
      body: await emailBody(),
    });
    const { email } = (await view()).documents!;
    expect(email).toMatchObject({
      title: 'I doubled revenue',
      titleState: 'not_checked',
      notCheckedCount: 1,
    });
  });

  it('does nothing when the text is unchanged', async () => {
    const result = await saveDocument(world.asha, pitchId, 'email', {
      title: S.subject,
      body: `${await emailBody()}\n\n`,
    });
    expect(result).toEqual({ changed: false });
    expect((await view()).documents!.email.versionNo).toBe(1);
  });

  it('re-check gives the edited sentence a verdict: flagged when nothing backs it', async () => {
    await saveDocument(world.asha, pitchId, 'email', {
      title: S.subject,
      body: (await emailBody()).replace(S.ask, `${NEW} ${S.ask}`),
    });
    await requestRecheck(world.asha, pitchId);
    expect(await getPitchStatus(world.asha, pitchId)).toMatchObject({ checkStatus: 'running' });
    // The model offers a quote that is not in the profile: code finds that out, not the model.
    world.llm.script(
      claimsFrom({ ...EVIDENCE, [NEW]: 'led a team of 40 engineers' }),
      verdictsFrom(),
    );
    await runPitchRecheck(pitchId, await latestRunId(pitchId));

    const pitch = await view();
    expect(pitch.checkStatus).toBe('idle');
    expect(await stateOf(NEW)).toBe('flagged');
    expect(pitch.claims.find((claim) => claim.sentence === NEW)).toMatchObject({
      status: 'no_evidence',
      quote: null,
      sourceKind: null,
    });
    expect(pitch.counts).toEqual({ supported: 7, flagged: 1, notChecked: 0 });
    // The candidate's words are never removed by a re-check.
    expect(await emailBody()).toContain(NEW);
    expect(pitch.documents!.email.versionNo).toBe(2);
  });

  it('re-check marks an edited sentence supported when the profile backs it', async () => {
    const added = 'I built the weekly merchant health report used by 40 account managers.';
    await saveDocument(world.asha, pitchId, 'email', {
      title: S.subject,
      body: (await emailBody()).replace(S.ask, `${added} ${S.ask}`),
    });
    await recheck({
      ...EVIDENCE,
      [added]: 'Built the weekly merchant health report used by 40 account managers.',
    });
    expect(await stateOf(added)).toBe('supported');
    expect((await view()).counts).toEqual({ supported: 8, flagged: 0, notChecked: 0 });
  });

  it('keeps a sentence "not checked" when the re-check did not report on it, and says so when it fails', async () => {
    await saveDocument(world.asha, pitchId, 'email', {
      title: S.subject,
      body: (await emailBody()).replace(S.ask, `${NEW} ${S.ask}`),
    });
    await recheck(EVIDENCE, [], [NEW]);
    expect(await stateOf(NEW)).toBe('not_checked');

    await requestRecheck(world.asha, pitchId);
    world.llm.scriptError(new Error('down'));
    await runPitchRecheck(pitchId, await latestRunId(pitchId));
    expect((await view()).checkStatus).toBe('failed');
    expect(await stateOf(NEW)).toBe('not_checked');
    expect(await stateOf(S.result)).toBe('supported');
  });

  it('refuses edits while a re-check is running', async () => {
    await requestRecheck(world.asha, pitchId);
    await expect(
      saveDocument(world.asha, pitchId, 'email', { title: 'x', body: 'y' }),
    ).rejects.toMatchObject({ code: 'conflict' });
    await expect(requestRecheck(world.asha, pitchId)).rejects.toMatchObject({ code: 'conflict' });
  });

  it(`allows ${PITCH_RECHECKS_PER_DAY} re-checks in 24 hours and no more`, async () => {
    await getPool().query(
      `INSERT INTO pitch_runs (pitch_id, user_id, kind, status)
       SELECT $1, $2, 'recheck', 'done' FROM generate_series(1, $3::int)`,
      [pitchId, world.asha, PITCH_RECHECKS_PER_DAY],
    );
    await expect(requestRecheck(world.asha, pitchId)).rejects.toMatchObject({
      code: 'rate_limited',
    });
    expect((await view()).checkStatus).toBe('idle');
  });

  it('restores an earlier version as a new one, with its check results', async () => {
    const original = await emailBody();
    await saveDocument(world.asha, pitchId, 'email', {
      title: 'New subject',
      body: `Hello,\n\n${NEW}`,
    });
    await restoreDocumentVersion(world.asha, pitchId, 'email', 1);
    const { email } = (await view()).documents!;
    expect(email).toMatchObject({
      versionNo: 3,
      title: S.subject,
      body: original,
      notCheckedCount: 0,
    });
    expect(email.versions[0]).toMatchObject({
      versionNo: 3,
      author: 'candidate',
      restoredFromVersion: 1,
    });
    expect(await stateOf(S.result)).toBe('supported');
    await expect(restoreDocumentVersion(world.asha, pitchId, 'email', 9)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('rejects empty and oversized text, and an unknown document', async () => {
    const save = (kind: string, input: unknown) => saveDocument(world.asha, pitchId, kind, input);
    await expect(save('email', { title: ' ', body: 'x' })).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(save('email', { title: 'x', body: '  ' })).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(save('email', { title: 'x', body: 'y'.repeat(4001) })).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(save('notes', { title: 'x', body: 'y' })).rejects.toMatchObject({
      code: 'validation',
    });
  });

  describe('the tailored resume', () => {
    const resume = async () => (await view()).documents!.resume.body;
    const save = (body: string) => saveDocument(world.asha, pitchId, 'resume', { body });

    it('accepts a re-worded highlight, as "not checked"', async () => {
      const line = '• Reduced checkout drop-off from 31% to 22%.';
      await save((await resume()).replace(`• ${S.highlight}`, line));
      const doc = (await view()).documents!.resume;
      expect(doc.blocks.flat().find((unit) => unit.text === line)?.state).toBe('not_checked');
    });

    it.each([
      ['a new employer', (text: string) => text.replace('Lantern Labs (fictional)', 'Globex')],
      [
        'a changed title',
        (text: string) => text.replace('Product Analyst —', 'Head of Analytics —'),
      ],
      ['a changed date', (text: string) => text.replace('Jan 2022', 'Jan 2019')],
      ['a new number', (text: string) => text.replace('31% to 22%', '31% to 9%')],
      ['a new skill', (text: string) => text.replace('Payments', 'Payments, Kubernetes')],
      [
        'a new job',
        (text: string) =>
          text.replace('\nSkills', '\nChief of Staff — Initech · Jan 2015 to Dec 2017\n\nSkills'),
      ],
    ])('refuses %s, and keeps the saved resume as it was', async (_label, change) => {
      const before = await resume();
      const edited = change(before);
      expect(edited).not.toBe(before);
      await expect(save(edited)).rejects.toMatchObject({
        code: 'validation',
        message: expect.stringMatching(/not add to it/),
      });
      expect(await resume()).toBe(before);
      expect((await view()).documents!.resume.versionNo).toBe(1);
    });
  });

  it('hides another user’s pitch from every read and every change', async () => {
    const ravi = await addCandidate('ravi');
    const notFound = { code: 'not_found' };
    expect(await getPitch(ravi, pitchId)).toBeNull();
    expect(await getPitchStatus(ravi, pitchId)).toBeNull();
    expect(await getApprovedPitch(ravi, pitchId)).toBeNull();
    await expect(
      saveDocument(ravi, pitchId, 'email', { title: 'x', body: 'y' }),
    ).rejects.toMatchObject(notFound);
    await expect(restoreDocumentVersion(ravi, pitchId, 'email', 1)).rejects.toMatchObject(notFound);
    await expect(requestRecheck(ravi, pitchId)).rejects.toMatchObject(notFound);
    await expect(setSizeTier(ravi, pitchId, 'small')).rejects.toMatchObject(notFound);
    await expect(
      addRecipient(ravi, pitchId, { type: 'founder', fullName: 'Kiran Placeholder' }),
    ).rejects.toMatchObject(notFound);
    await expect(removeRecipient(ravi, pitchId, 100)).rejects.toMatchObject(notFound);
    await expect(setVoiceIntroIncluded(ravi, pitchId, false)).rejects.toMatchObject(notFound);
    await expect(approvePitch(ravi, pitchId)).rejects.toMatchObject(notFound);
    expect((await view()).documents!.email.versionNo).toBe(1);
  });
});

describe('recipients', () => {
  const byType = async (type: string) =>
    (await view()).recipients.find((item) => item.type === type);

  it('takes people and the careers inbox only from the job post and the company’s own pages', async () => {
    world = await setUpPitchWorld({
      posting: `Own the checkout that small businesses use to take payments.\nHiring manager: Priya Example\nRecruiter: Dev Placeholder (dev.placeholder@tidewater.example)\nElsewhere: someone@other.example`,
    });
    world.finder.set(
      'tidewater.example',
      'Priya Example',
      'priya.example@tidewater.example',
      'medium',
    );
    pitchId = await draftedPitch(world);
    expect(await byType('hiring_manager')).toMatchObject({
      fullName: 'Priya Example',
      nameSource: 'job_post',
      email: 'priya.example@tidewater.example',
      emailSource: 'finder',
      emailConfidence: 'medium',
      isEmailVerified: false,
    });
    expect(await byType('recruiter')).toMatchObject({
      fullName: 'Dev Placeholder',
      email: 'dev.placeholder@tidewater.example',
      nameSource: 'job_post',
      emailSource: 'job_post',
    });
    expect(await byType('careers_inbox')).toMatchObject({
      fullName: null,
      email: 'careers@tidewater.example',
      emailSource: 'company_site',
    });
    expect(await byType('founder')).toBeUndefined();
    // Nobody was invented, and the greeting is for the one the email goes to.
    expect((await view()).recipients).toHaveLength(3);
    expect((await view()).plan.to?.fullName).toBe('Priya Example');
    expect(await emailBody()).toMatch(/^Hi Priya,/);
  });

  describe('for a drafted pitch', () => {
    beforeEach(async () => {
      world = await setUpPitchWorld();
      pitchId = await draftedPitch(world);
    });

    it('stays ready when somebody is added, whatever is known about the size', async () => {
      let pitch = await view();
      expect(pitch).toMatchObject({ sizeTier: null, plan: { to: { type: 'careers_inbox' } } });
      expect(pitch.approval.blockers).toEqual([]);
      await addRecipient(world.asha, pitchId, {
        type: 'hiring_manager',
        fullName: 'Priya Example',
        email: 'priya@tidewater.example',
      });
      pitch = await view();
      // A named person first, the inbox gets the copy, and nothing is asked.
      expect(pitch).toMatchObject({
        sizeTier: null,
        plan: { to: { type: 'hiring_manager' }, cc: { type: 'careers_inbox' } },
      });
      expect(pitch.approval.blockers).toEqual([]);
      expect(await emailBody()).toMatch(/^Hi Priya,/);
      await expect(setSizeTier(world.asha, pitchId, 'huge')).rejects.toMatchObject({
        code: 'validation',
      });
      await setSizeTier(world.asha, pitchId, 'small');
      pitch = await view();
      expect(pitch).toMatchObject({ sizeTier: 'small', sizeTierSource: 'candidate' });
      // Under 50 people: founder first, careers inbox copied, hiring manager later. No founder
      // is named, so the others move up.
      expect(pitch.plan).toMatchObject({
        to: { type: 'careers_inbox' },
        cc: { type: 'hiring_manager' },
        missing: ['founder'],
      });
    });

    it('builds the first send and the follow-ups from the size and who is known', async () => {
      await setSizeTier(world.asha, pitchId, 'small');
      await addRecipient(world.asha, pitchId, {
        type: 'founder',
        fullName: 'Kiran Placeholder',
        email: 'Kiran@Tidewater.example',
      });
      await addRecipient(world.asha, pitchId, {
        type: 'hiring_manager',
        fullName: 'Priya Example',
        email: 'priya@tidewater.example',
      });
      let plan = (await view()).plan!;
      expect(plan.to).toMatchObject({
        type: 'founder',
        email: 'kiran@tidewater.example',
        emailSource: 'candidate',
        nameSource: 'candidate',
      });
      expect(plan.cc).toMatchObject({ type: 'careers_inbox' });
      expect(plan.followUps.map((item) => [item.recipient.type, item.afterDays])).toEqual([
        ['hiring_manager', 4],
      ]);

      await setSizeTier(world.asha, pitchId, 'large');
      plan = (await view()).plan!;
      // Over 500 people: founders are skipped.
      expect(plan.to).toMatchObject({ type: 'hiring_manager' });
      expect(plan.cc).toMatchObject({ type: 'careers_inbox' });
      expect(plan.skipped).toEqual(['founder']);
    });

    it('labels an address from the finder as found, with its confidence, and not verified', async () => {
      world.finder.set('tidewater.example', 'Priya Example', 'p.example@tidewater.example', 'low');
      const result = await addRecipient(world.asha, pitchId, {
        type: 'hiring_manager',
        fullName: 'Priya Example',
      });
      expect(result).toEqual({ hasEmail: true });
      expect(await byType('hiring_manager')).toMatchObject({
        nameSource: 'candidate',
        emailSource: 'finder',
        emailConfidence: 'low',
        isEmailVerified: false,
      });
    });

    it('keeps a named person with no address rather than making one up', async () => {
      const result = await addRecipient(world.asha, pitchId, {
        type: 'recruiter',
        fullName: 'Dev Placeholder',
        email: '',
      });
      expect(result).toEqual({ hasEmail: false });
      expect(await byType('recruiter')).toMatchObject({
        fullName: 'Dev Placeholder',
        email: null,
        emailSource: null,
      });
      await setSizeTier(world.asha, pitchId, 'mid');
      expect((await view()).plan!.needAddress.map((item) => item.type)).toEqual(['recruiter']);
    });

    it('does not let the candidate type a careers inbox, a bad address or a non-name', async () => {
      const add = (input: unknown) => addRecipient(world.asha, pitchId, input);
      await expect(
        add({ type: 'careers_inbox', fullName: 'Careers', email: 'jobs@tidewater.example' }),
      ).rejects.toMatchObject({ code: 'validation' });
      await expect(
        add({ type: 'founder', fullName: 'Kiran Placeholder', email: 'kiran@' }),
      ).rejects.toMatchObject({ code: 'validation' });
      await expect(add({ type: 'founder', fullName: '<script>' })).rejects.toMatchObject({
        code: 'validation',
      });
      expect((await view()).recipients.map((item) => item.type)).toEqual(['careers_inbox']);
    });

    it('replaces the person of a type, and removes one', async () => {
      await addRecipient(world.asha, pitchId, { type: 'founder', fullName: 'Kiran Placeholder' });
      await addRecipient(world.asha, pitchId, { type: 'founder', fullName: 'Meera Standin' });
      const founder = (await byType('founder'))!;
      expect(founder.fullName).toBe('Meera Standin');
      await removeRecipient(world.asha, pitchId, founder.id);
      expect(await byType('founder')).toBeUndefined();
      await expect(removeRecipient(world.asha, pitchId, founder.id)).rejects.toMatchObject({
        code: 'not_found',
      });
    });

    it('refuses an address, or anyone at a domain, on the do-not-contact list', async () => {
      await addDoNotContact({
        kind: 'address',
        value: 'Priya@Tidewater.example',
        reason: 'Asked not to be written to',
      });
      await addDoNotContact({ kind: 'domain', value: 'blocked.example', reason: 'Company asked' });
      expect(await isDoNotContact('priya@tidewater.example')).toBe(true);
      expect(await isDoNotContact('anyone@mail.blocked.example')).toBe(true);
      expect(await isDoNotContact('kiran@tidewater.example')).toBe(false);
      const add = (email: string) =>
        addRecipient(world.asha, pitchId, {
          type: 'hiring_manager',
          fullName: 'Priya Example',
          email,
        });
      await expect(add('priya@tidewater.example')).rejects.toMatchObject({
        code: 'conflict',
        message: expect.stringContaining('do-not-contact'),
      });
      await expect(add('priya@blocked.example')).rejects.toMatchObject({ code: 'conflict' });
      expect(await byType('hiring_manager')).toBeUndefined();
      // An address the finder returns is checked the same way.
      world.finder.set('tidewater.example', 'Priya Example', 'priya@tidewater.example');
      await expect(
        addRecipient(world.asha, pitchId, { type: 'hiring_manager', fullName: 'Priya Example' }),
      ).rejects.toMatchObject({ code: 'conflict' });
    });
  });

  it('uses the stored company size when it settles the question, and then does not ask', async () => {
    world = await setUpPitchWorld({ sizeBand: '11-50' });
    pitchId = await draftedPitch(world);
    expect(await view()).toMatchObject({ sizeTier: 'small', sizeTierSource: 'company' });
    await expect(setSizeTier(world.asha, pitchId, 'large')).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('uses a stored size band that reaches over 500 too', async () => {
    world = await setUpPitchWorld({ sizeBand: '201-1,000' });
    pitchId = await draftedPitch(world);
    expect(await view()).toMatchObject({
      sizeTier: 'mid',
      sizeTierSource: 'company',
      company: { sizeBand: '201-1,000' },
    });
  });

  it('takes the size on file for a pitch written before it was known, when people change', async () => {
    world = await setUpPitchWorld({ sizeBand: '11-50' });
    pitchId = await draftedPitch(world);
    await getPool().query('UPDATE pitches SET size_tier = NULL, size_tier_source = NULL');
    await addRecipient(world.asha, pitchId, {
      type: 'founder',
      fullName: 'Farah Example',
      email: 'farah@tidewater.example',
    });
    expect(await view()).toMatchObject({
      sizeTier: 'small',
      sizeTierSource: 'company',
      plan: { to: { type: 'founder' }, cc: { type: 'careers_inbox' } },
    });
  });

  it('puts the person with the copy first when asked, and takes back an approval', async () => {
    world = await setUpPitchWorld({ sizeBand: '51-200' });
    pitchId = await draftedPitch(world);
    await addRecipient(world.asha, pitchId, {
      type: 'hiring_manager',
      fullName: 'Priya Example',
      email: 'priya@tidewater.example',
    });
    const before = await approvePitch(world.asha, pitchId);
    const copy = (await view()).plan.cc!;
    await putRecipientFirst(world.asha, pitchId, copy.id);
    const pitch = await view();
    expect(pitch.plan).toMatchObject({
      to: { id: copy.id, type: 'careers_inbox' },
      cc: { type: 'hiring_manager' },
    });
    expect(pitch).toMatchObject({ status: 'needs_review' });
    expect(pitch.approval.blockers).toEqual([]);
    expect(pitch.approval.fingerprint).not.toBe(before.hash);
    expect(await emailBody()).toMatch(/^Hello,/);
    // And back again, with one press.
    await putRecipientFirst(world.asha, pitchId, pitch.plan.cc!.id);
    expect((await view()).plan.to?.type).toBe('hiring_manager');
    await expect(putRecipientFirst(world.asha, pitchId, 999_999)).rejects.toMatchObject({
      code: 'not_found',
    });
    const other = await getPool().query<{ id: number }>('SELECT id FROM users WHERE id <> $1', [
      world.asha,
    ]);
    if (other.rows[0]) {
      await expect(putRecipientFirst(other.rows[0].id, pitchId, copy.id)).rejects.toMatchObject({
        code: 'not_found',
      });
    }
  });
});

describe('approval', () => {
  beforeEach(async () => {
    world = await setUpPitchWorld();
    pitchId = await draftedPitch(world);
  });

  const row = async () =>
    (
      await getPool().query<{
        status: string;
        approved_hash: string | null;
        approved_at: Date | null;
        approval_voided_at: Date | null;
      }>(
        'SELECT status, approved_hash, approved_at, approval_voided_at FROM pitches WHERE id = $1',
        [pitchId],
      )
    ).rows[0]!;

  it('cannot be approved before someone with an address is first in line', async () => {
    for (const { id } of (await view()).recipients) await removeRecipient(world.asha, pitchId, id);
    await addRecipient(world.asha, pitchId, { type: 'recruiter', fullName: 'Dev Placeholder' });
    // A name with no address is not someone we can write to.
    await expect(approvePitch(world.asha, pitchId)).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringContaining('Add someone'),
    });
    expect((await row()).status).toBe('needs_review');
  });

  it('stores a fingerprint of exactly what was approved, and hands that content to the sender', async () => {
    await readyToApprove();
    const { hash, approvedAt } = await approvePitch(world.asha, pitchId);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await row()).toMatchObject({
      status: 'approved',
      approved_hash: hash,
      approval_voided_at: null,
    });
    expect((await view()).approval).toMatchObject({ approvedAt, voidedAt: null });
    // Approving again changes nothing.
    expect(await approvePitch(world.asha, pitchId)).toEqual({ hash, approvedAt });

    const approved = (await getApprovedPitch(world.asha, pitchId))!;
    expect(approved.hash).toBe(hash);
    expect(approved.content).toMatchObject({
      subject: S.subject,
      body: await emailBody(),
      voiceIntroId: null,
      to: { type: 'hiring_manager', fullName: 'Priya Example', email: 'priya@tidewater.example' },
      // 50 to 500 people: hiring manager, recruiter, founder, careers inbox. With no recruiter
      // or founder known, the careers inbox is next in line for the copy.
      cc: { type: 'careers_inbox', fullName: null, email: 'careers@tidewater.example' },
      followUps: [],
    });
    expect(approved.content.attachments.map((file) => file.kind)).toEqual(['case_study', 'resume']);
    const { rows } = await getPool().query(
      `SELECT type, approved_slot FROM pitch_recipients WHERE pitch_id = $1 AND deleted_at IS NULL ORDER BY type`,
      [pitchId],
    );
    expect(rows).toEqual([
      { type: 'careers_inbox', approved_slot: 'cc' },
      { type: 'hiring_manager', approved_slot: 'to' },
    ]);
  });

  const voids: [string, () => Promise<unknown>][] = [
    [
      'one character of the email body',
      async () =>
        saveDocument(world.asha, pitchId, 'email', {
          title: S.subject,
          body: (await emailBody()).replace('20 minutes', '25 minutes'),
        }),
    ],
    [
      'the subject',
      async () =>
        saveDocument(world.asha, pitchId, 'email', {
          title: `${S.subject}!`,
          body: await emailBody(),
        }),
    ],
    [
      'the case study',
      async () =>
        saveDocument(world.asha, pitchId, 'case_study', {
          title: S.title,
          body: `${(await view()).documents!.caseStudy.body}\n\nOne more thought.`,
        }),
    ],
    [
      'the tailored resume',
      async () =>
        saveDocument(world.asha, pitchId, 'resume', {
          body: (await view()).documents!.resume.body.replace(
            `• ${S.highlight}`,
            '• Reduced checkout drop-off from 31% to 22%.',
          ),
        }),
    ],
    [
      'a restored version',
      async () => {
        // Version 2 is made before approval in this case's setup.
        await restoreDocumentVersion(world.asha, pitchId, 'email', 1);
      },
    ],
    [
      'a new recipient',
      () =>
        addRecipient(world.asha, pitchId, {
          type: 'recruiter',
          fullName: 'Dev Placeholder',
          email: 'dev@tidewater.example',
        }),
    ],
    [
      'a replaced recipient',
      () =>
        addRecipient(world.asha, pitchId, {
          type: 'hiring_manager',
          fullName: 'Priya Example',
          email: 'p.example@tidewater.example',
        }),
    ],
    [
      'a removed recipient',
      async () =>
        removeRecipient(
          world.asha,
          pitchId,
          (await view()).recipients.find((item) => item.type === 'careers_inbox')!.id,
        ),
    ],
    ['the company size', () => setSizeTier(world.asha, pitchId, 'large')],
  ];
  it.each(voids)('is voided by a change to %s', async (label, change) => {
    await readyToApprove();
    if (label === 'a restored version') {
      await saveDocument(world.asha, pitchId, 'email', { title: 'Other', body: await emailBody() });
    }
    const { hash } = await approvePitch(world.asha, pitchId);
    await change();
    const after = await row();
    expect(after).toMatchObject({ status: 'needs_review', approved_hash: null, approved_at: null });
    expect(after.approval_voided_at).toBeInstanceOf(Date);
    expect(await getApprovedPitch(world.asha, pitchId)).toBeNull();
    const { rows } = await getPool().query(
      `SELECT 1 FROM pitch_recipients WHERE pitch_id = $1 AND approved_slot IS NOT NULL`,
      [pitchId],
    );
    expect(rows).toHaveLength(0);
    // Approving the changed pitch gives a different fingerprint.
    const again = await approvePitch(world.asha, pitchId);
    expect(again.hash).not.toBe(hash);
    expect((await view()).approval.voidedAt).toBeNull();
  });

  it('is not voided by a change that changes nothing', async () => {
    await readyToApprove();
    const { hash } = await approvePitch(world.asha, pitchId);
    await saveDocument(world.asha, pitchId, 'email', { title: S.subject, body: await emailBody() });
    await setSizeTier(world.asha, pitchId, 'mid');
    await setVoiceIntroIncluded(world.asha, pitchId, false);
    expect(await row()).toMatchObject({ status: 'approved', approved_hash: hash });
  });

  it('is voided at hand-over if what is stored no longer matches what was approved', async () => {
    await readyToApprove();
    await approvePitch(world.asha, pitchId);
    // Changed behind the service's back: the fingerprint is what catches it.
    await getPool().query(
      `UPDATE pitch_document_versions SET body = body || ' PS.' WHERE pitch_id = $1 AND kind = 'email'`,
      [pitchId],
    );
    expect(await getApprovedPitch(world.asha, pitchId)).toBeNull();
    expect(await row()).toMatchObject({ status: 'needs_review', approved_hash: null });
  });

  it('is voided at hand-over if a profile change left the tailored resume out of step', async () => {
    await readyToApprove();
    await approvePitch(world.asha, pitchId);
    await saveProfile(
      world.asha,
      {
        ...PITCH_PROFILE,
        experience: [
          { ...PITCH_PROFILE.experience[0]!, title: 'Group Product Manager' },
          PITCH_PROFILE.experience[1]!,
        ],
      },
      {},
    );
    expect(await getApprovedPitch(world.asha, pitchId)).toBeNull();
    expect((await view()).approval.blockers.join(' ')).toMatch(/profile changed/);
  });

  it('does not let a recipient on the do-not-contact list be approved', async () => {
    await readyToApprove();
    await addDoNotContact({ kind: 'domain', value: 'tidewater.example', reason: 'Company asked' });
    await expect(approvePitch(world.asha, pitchId)).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringContaining('do-not-contact'),
    });
    expect((await row()).status).toBe('needs_review');
  });

  it('allows one new pitch per recipient address per week, across all candidates, counting pitches that went', async () => {
    await readyToApprove();
    const now = new Date('2026-12-28T06:00:00Z');
    await approvePitch(world.asha, pitchId, { now });
    // The first candidate's pitch goes out.
    await getPool().query('UPDATE pitches SET sent_at = $2 WHERE id = $1', [pitchId, now]);

    const ravi = await addCandidate('ravi');
    const other = await draftedPitch(world, ravi);
    await setSizeTier(ravi, other, 'mid');
    await addRecipient(ravi, other, {
      type: 'hiring_manager',
      fullName: 'Priya Example',
      email: 'PRIYA@tidewater.example',
    });
    const sixDays = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000);
    await expect(approvePitch(ravi, other, { now: sixDays })).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/one a week per person.*4 Jan/),
    });
    // The refusal says nothing about who the other pitch was from.
    await expect(approvePitch(ravi, other, { now: sixDays })).rejects.not.toMatchObject({
      message: expect.stringContaining('Asha'),
    });
    const eightDays = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    expect((await approvePitch(ravi, other, { now: eightDays })).hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('lets another candidate approve a pitch to the same careers inbox, and the same one only after a week', async () => {
    const now = new Date('2026-12-28T06:00:00Z');
    // Only the careers inbox is known, so nobody has to be chosen.
    await approvePitch(world.asha, pitchId, { now });
    await getPool().query('UPDATE pitches SET sent_at = $2 WHERE id = $1', [pitchId, now]);

    const ravi = await addCandidate('ravi');
    const other = await draftedPitch(world, ravi);
    const nextDay = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    expect((await approvePitch(ravi, other, { now: nextDay })).hash).toMatch(/^[0-9a-f]{64}$/);

    // The same candidate, with a pitch for another job there.
    await importManualRoles(world.companyId, [
      fakeFeedRole({ externalId: 'pricing', title: 'Product Lead, Pricing' }),
    ]);
    await getPool().query(
      'UPDATE pitches SET user_id = $1, role_id = (SELECT max(id) FROM roles) WHERE id = $2',
      [ravi, pitchId],
    );
    await setSizeTier(ravi, other, 'large');
    await expect(approvePitch(ravi, other, { now: nextDay })).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/You wrote to careers@.* from 4 Jan/),
    });
  });

  it('does not hold a recipient for a pitch that was approved and never sent', async () => {
    await readyToApprove();
    const now = new Date('2026-12-28T06:00:00Z');
    await approvePitch(world.asha, pitchId, { now });
    const ravi = await addCandidate('ravi');
    const other = await draftedPitch(world, ravi);
    await setSizeTier(ravi, other, 'mid');
    await addRecipient(ravi, other, {
      type: 'hiring_manager',
      fullName: 'Priya Example',
      email: 'priya@tidewater.example',
    });
    // Nothing has reached Priya: saying she "has already had a pitch" would be untrue.
    const later = new Date(now.getTime() + 60_000);
    expect((await approvePitch(ravi, other, { now: later })).hash).toMatch(/^[0-9a-f]{64}$/);
    // Approving again and again reserves nobody either.
    await setSizeTier(world.asha, pitchId, 'large');
    await setSizeTier(world.asha, pitchId, 'mid');
    await approvePitch(world.asha, pitchId, { now: later });
    // A pitch that is with the mailbox right now does count.
    await getPool().query('UPDATE pitches SET send_locked_at = $2 WHERE id = $1', [other, later]);
    await setSizeTier(world.asha, pitchId, 'large');
    await setSizeTier(world.asha, pitchId, 'mid');
    await expect(approvePitch(world.asha, pitchId, { now: later })).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('allows approval with a sentence that is not checked, and shows it as such', async () => {
    await readyToApprove();
    await saveDocument(world.asha, pitchId, 'email', {
      title: S.subject,
      body: (await emailBody()).replace(S.ask, `${NEW} ${S.ask}`),
    });
    await approvePitch(world.asha, pitchId);
    const pitch = await view();
    expect(pitch.status).toBe('approved');
    expect(pitch.counts.notChecked).toBe(1);
  });

  it('will not include a voice intro when none is saved', async () => {
    await expect(setVoiceIntroIncluded(world.asha, pitchId, true)).rejects.toMatchObject({
      code: 'validation',
    });
    expect((await view()).voice).toEqual({
      isAvailable: false,
      isIncluded: false,
      durationSeconds: null,
    });
  });

  const intro = (durationSeconds: number) =>
    saveVoiceIntro(world.asha, {
      bytes: fakeAudio('webm'),
      contentType: 'audio/webm',
      durationSeconds,
    });

  it('covers the voice intro in the approval, and is voided when it is switched on or off', async () => {
    const saved = await intro(30);
    await readyToApprove();
    const first = await approvePitch(world.asha, pitchId);
    await setVoiceIntroIncluded(world.asha, pitchId, true);
    expect((await row()).status).toBe('needs_review');
    expect((await view()).voice).toEqual({
      isAvailable: true,
      isIncluded: true,
      durationSeconds: 30,
    });
    const second = await approvePitch(world.asha, pitchId);
    expect(second.hash).not.toBe(first.hash);
    expect((await getApprovedPitch(world.asha, pitchId))!.content.voiceIntroId).toBe(saved.id);
  });

  it('is voided at hand-over if the voice intro it covered was recorded again', async () => {
    await intro(30);
    await readyToApprove();
    await setVoiceIntroIncluded(world.asha, pitchId, true);
    await approvePitch(world.asha, pitchId);
    await intro(20);
    expect(await getApprovedPitch(world.asha, pitchId)).toBeNull();
    expect((await row()).status).toBe('needs_review');
  });
});

describe('editing a structured case study', () => {
  const study = async () => (await view()).documents!.caseStudy;

  it('marks only the changed line, and drops its source when the fact changes', async () => {
    const before = (await study()).body;
    expect(before).toContain('Read at: tidewater.example');
    const step = 'I would start by listening to ten shop owners.';
    await saveDocument(world.asha, pitchId, 'case_study', {
      title: S.title,
      body: before.replace(S.plan1, step).replace('12,000', '13,000'),
    });
    const after = await study();
    expect(after.body).not.toContain('Read at:');
    expect(after.blocks.flat().filter((unit) => unit.state === 'not_checked')).toHaveLength(2);
    expect(after.notCheckedCount).toBe(2);
  });

  it('writes its own lines again whatever was typed over them', async () => {
    const before = (await study()).body;
    const { changed } = await saveDocument(world.asha, pitchId, 'case_study', {
      title: S.title,
      body: before
        .replace(/^For: .*$/m, 'For: Another Company · Chief of Everything')
        .replace(/^Read at: .*$/m, 'Read at: a-paper.example')
        .replace(/^Starting points and targets: .*$/m, 'Starting points and targets: Up by 40%.'),
    });
    expect(changed).toBe(false);
    expect((await study()).body).toBe(before);
  });
});
