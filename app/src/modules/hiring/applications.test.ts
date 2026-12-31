import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { recomputeMatchesForUser } from '@/modules/matching';
import { listNextSteps } from '@/modules/next-steps';
import {
  getConversation,
  getTrackerPitch,
  listConversations,
  listTracker,
  requestSend,
  runSend,
  runTick,
  setStage,
  stageName,
} from '@/modules/outreach';
import {
  approvePitch,
  getPitch,
  runPitchGeneration,
  setVoiceIntroIncluded,
  startPitch,
} from '@/modules/pitch';
import { MailDeliveryUnknownError } from '@/ports/mail';
import { deleteVoiceIntro, saveVoiceIntro } from '@/modules/profile';
import type { Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { fakeAudio } from '@/test/audio';
import {
  addVerifiedHiringUser,
  codeIn,
  expectNoCandidatePay,
  loadUser,
  type VerifiedHiring,
} from '@/test/hiring';
import { untilSomeoneWaits, whileHolding } from '@/test/locks';
import { sendPitch, setUpOutreachWorld, type OutreachWorld } from '@/test/outreach';
import { addCandidate, claimsFrom, latestRunId, POSTING, S, verdictsFrom } from '@/test/pitch';
import { assertVerifiedHiring } from './access';
import {
  addNote,
  changeNote,
  getApplication,
  listRoleApplications,
  markHiringThreadSeen,
  moveStage,
  sendHeldStageNotice,
  undoStageMove,
  readApplicationResume,
  readApplicationVoice,
  sendHiringMessage,
} from './applications';
import {
  getHiringAttention,
  getLastShared,
  getOwnApplicationForPitch,
  getOwnThread,
  listOwnApplications,
  dismissHiringAnswer,
  markStageSeen,
  markThreadSeen,
  sendCandidateMessage,
} from './candidate';
import {
  applyThroughRolish,
  createApplicationForSentPitch,
  getApplyPreview,
  runIntakeSweep,
} from './intake';
import { getHiringHome, listApplicants } from './inbox';
import { postRole } from './roles';
import { STAGE_NOTICES_PER_DAY, UNDO_SECONDS } from './types';
import {
  confirmWorkEmailCode,
  leaveCompany,
  markCompanyReviewed,
  requestWorkEmailCode,
} from './verify';

const NOW = new Date('2026-12-26T06:00:00Z');
/** The hiring people had their work email checked before the pitch went. */
const EARLIER = new Date('2026-12-26T05:00:00Z');
let world: OutreachWorld;
/** Verified at Tidewater Pay, the company the candidate pitches. */
let priya: VerifiedHiring;
let ravi: VerifiedHiring;
/** Verified at a different company. */
let zed: VerifiedHiring;
let notices: Notice[];

const applicationRows = async () =>
  (await getPool().query('SELECT * FROM applications ORDER BY id')).rows as Record<
    string,
    unknown
  >[];

/** Verify the hiring people. Notices go to the same in-memory list the world uses. */
async function addHiringTeam(): Promise<void> {
  priya = await addVerifiedHiringUser('priya.h', 'priya.hiring@tidewater.example', {
    fullName: 'Priya Example',
    now: EARLIER,
  });
  ravi = await addVerifiedHiringUser('ravi.h', 'ravi.hiring@tidewater.example', {
    fullName: 'Ravi Example',
    jobTitle: 'Recruiter',
    now: EARLIER,
  });
  zed = await addVerifiedHiringUser('zed.h', 'zed@harbourline.example', {
    companyName: 'Harbourline (fictional)',
    now: EARLIER,
  });
  notices = [];
  overridePorts({ notify: { send: async (notice) => void notices.push(notice) } });
}

/** Send the standard pitch and take it in, as the worker would. */
async function sentApplication(): Promise<number> {
  await sendPitch(world, NOW);
  const id = await createApplicationForSentPitch(world.asha, world.pitchId, { now: NOW });
  if (!id) throw new Error('No application was created.');
  return id;
}

/** A role posted on Rolish at Tidewater with "apply through Rolish", and a drafted pitch for it. */
async function rolishRoleWithPitch(
  userId = world.asha,
): Promise<{ roleId: number; pitchId: number }> {
  const { roleId } = await postRole(priya.actor, {
    title: 'Senior Product Manager, Payments Checkout',
    workMode: 'onsite',
    location: 'Bengaluru',
    description: POSTING,
    skills: ['Payments'],
    experienceMinYears: null,
    experienceMaxYears: null,
    payMinInr: null,
    payMaxInr: null,
    applyMethod: 'kaam',
    applyLink: null,
  });
  await recomputeMatchesForUser(userId, { explain: false });
  const { pitchId } = await startPitch(userId, roleId);
  world.llm.script(world.draft(), claimsFrom(), verdictsFrom());
  await runPitchGeneration(pitchId, await latestRunId(pitchId));
  return { roleId, pitchId };
}

beforeEach(async () => {
  world = await setUpOutreachWorld();
  await addHiringTeam();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('a sent pitch becomes an application', () => {
  it('copies exactly what the candidate sent, and their name', async () => {
    const id = await sentApplication();
    const [row] = await applicationRows();
    expect(row).toMatchObject({
      id,
      role_id: world.roleId,
      company_id: world.companyId,
      candidate_user_id: world.asha,
      pitch_id: world.pitchId,
      source: 'pitch_email',
      stage: 'new',
      candidate_name: 'Asha Sample',
      email_subject: S.subject,
      case_study_title: S.title,
      voice_intro_id: null,
    });
    expect(row?.email_body).toContain(S.result);
    expect(row?.case_study_body).toContain(S.merchants);
    expect(row?.resume_body).toContain(S.highlight);
  });

  it('is created once, however often the job runs', async () => {
    const id = await sentApplication();
    expect(await createApplicationForSentPitch(world.asha, world.pitchId)).toBe(id);
    expect(await applicationRows()).toHaveLength(1);
  });

  it('is not created for a company with no verified hiring user', async () => {
    await leaveCompany(priya.actor);
    await leaveCompany(ravi.actor);
    await sendPitch(world, NOW);
    expect(await createApplicationForSentPitch(world.asha, world.pitchId)).toBeNull();
    expect(await applicationRows()).toEqual([]);
  });

  it('is not created when the only verified people joined after the pitch went', async () => {
    await leaveCompany(priya.actor);
    await leaveCompany(ravi.actor);
    await sendPitch(world, NOW);
    await addVerifiedHiringUser('late.h', 'late.hiring@tidewater.example', {
      now: new Date(NOW.getTime() + 60_000),
    });
    expect(await createApplicationForSentPitch(world.asha, world.pitchId)).toBeNull();
    expect(await runIntakeSweep({ now: new Date(NOW.getTime() + 120_000) })).toBe(0);
    expect(await applicationRows()).toEqual([]);
  });

  it('is still taken in when the work email is checked again after the pitch went', async () => {
    await sendPitch(world, NOW);
    await requestWorkEmailCode(
      priya.user,
      {
        fullName: 'Priya Example',
        jobTitle: 'Head of Product',
        email: 'priya.hiring@tidewater.example',
      },
      { ip: null, now: new Date(NOW.getTime() + 30_000) },
    );
    const later = new Date(NOW.getTime() + 60_000);
    await confirmWorkEmailCode(priya.user, codeIn(notices.at(-1)), { now: later });
    await leaveCompany(ravi.actor);
    expect(await runIntakeSweep({ now: later })).toBe(1);
  });

  it('is picked up by the worker’s recurring look, once', async () => {
    expect(await runIntakeSweep({ now: NOW })).toBe(0);
    await sendPitch(world, NOW);
    const later = new Date(NOW.getTime() + 60_000);
    expect(await runIntakeSweep({ now: later })).toBe(1);
    expect(await runIntakeSweep({ now: later })).toBe(0);
    expect(await applicationRows()).toEqual([
      expect.objectContaining({ pitch_id: world.pitchId, source: 'pitch_email' }),
    ]);
  });

  it('is not taken in while the email has not been handed to the mailbox, or when the mailbox refused it', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, {
      now: NOW,
      rolishNoticeShown: true,
    });
    const later = new Date(NOW.getTime() + 60_000);
    // Send pressed, nothing gone yet.
    expect(await runIntakeSweep({ now: later })).toBe(0);
    // The mailbox cannot say whether it took the message: still not "sent".
    world.mail.failNextSend(new MailDeliveryUnknownError());
    await runSend(messageId, { now: NOW, finalAttempt: true });
    expect(await runIntakeSweep({ now: later })).toBe(0);
    // The mailbox refuses it outright.
    world.mail.failNextSend(new Error('rejected'));
    await runSend(messageId, { now: NOW, finalAttempt: true });
    expect(await runIntakeSweep({ now: later })).toBe(0);
    expect(await applicationRows()).toEqual([]);
    // Once it has really gone, the look picks it up.
    await requestSend(world.asha, world.pitchId, { now: NOW, rolishNoticeShown: true });
    await runSend(messageId, { now: NOW });
    expect(world.mail.sent).toHaveLength(1);
    expect(await runIntakeSweep({ now: later })).toBe(1);
  });

  it('is not created for a pitch that has not been sent, or is someone else’s', async () => {
    expect(await createApplicationForSentPitch(world.asha, world.pitchId)).toBeNull();
    const other = await addCandidate('other');
    await sendPitch(world, NOW);
    expect(await createApplicationForSentPitch(other, world.pitchId)).toBeNull();
    expect(await applicationRows()).toEqual([]);
  });
});

describe('only what was approved, and only after the candidate was told', () => {
  const LATER = new Date(NOW.getTime() + 60_000);
  const record = (durationSeconds: number) =>
    saveVoiceIntro(world.asha, {
      bytes: fakeAudio('webm'),
      contentType: 'audio/webm',
      durationSeconds,
    });

  it('a voice intro recorded after the approval is not given to the hiring team', async () => {
    await record(20);
    await setVoiceIntroIncluded(world.asha, world.pitchId, true);
    await sendPitch(world, NOW);
    await record(31);
    expect(await runIntakeSweep({ now: LATER })).toBe(1);
    const [row] = await applicationRows();
    expect(row?.voice_intro_id).toBeNull();
    expect(await getApplication(priya.actor, row?.id as number)).toMatchObject({
      hasVoiceIntro: false,
    });
  });

  it('the approved voice intro goes along while it is still the saved one', async () => {
    const { id } = await record(20);
    await setVoiceIntroIncluded(world.asha, world.pitchId, true);
    await sendPitch(world, NOW);
    expect(await runIntakeSweep({ now: LATER })).toBe(1);
    const [row] = await applicationRows();
    expect(row?.voice_intro_id).toBe(id);
    // Deleting the recording takes the player away; it does not leave a broken one.
    await deleteVoiceIntro(world.asha);
    const applicationId = row?.id as number;
    expect((await getApplication(priya.actor, applicationId))?.hasVoiceIntro).toBe(false);
    expect(await readApplicationVoice(priya.actor, applicationId)).toBeNull();
  });

  it('gives the name the pitch was approved with, not one changed since', async () => {
    await sendPitch(world, NOW);
    await getPool().query(
      `UPDATE candidate_profiles SET full_name = 'Someone Else' WHERE user_id = $1`,
      [world.asha],
    );
    expect(await runIntakeSweep({ now: LATER })).toBe(1);
    expect((await applicationRows())[0]?.candidate_name).toBe('Asha Sample');
  });

  it('is not copied when the notice was not on the screen Send was pressed on', async () => {
    await sendPitch(world, NOW, { rolishNoticeShown: false });
    expect(await runIntakeSweep({ now: LATER })).toBe(0);
    expect(await createApplicationForSentPitch(world.asha, world.pitchId)).toBeNull();
    expect(await applicationRows()).toEqual([]);
  });

  it('is not copied when it is not recorded what was approved', async () => {
    await sendPitch(world, NOW);
    await getPool().query('UPDATE pitches SET approved_candidate_name = NULL');
    expect(await runIntakeSweep({ now: LATER })).toBe(0);
  });

  it('is not held back by any number of sent pitches that cannot be taken in', async () => {
    await sendPitch(world, NOW);
    // Older ones, to a company with nobody on Rolish.
    const pool = getPool();
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO companies (name) VALUES ('Quiet (fictional)') RETURNING id`,
    );
    const quietId = rows[0]!.id;
    await pool.query(
      `INSERT INTO roles (company_id, provider, external_id, title, india_fit, description_text,
         apply_url, content_hash, first_seen_at, last_seen_at)
       SELECT $1, 'manual', 'quiet-' || n, 'Quiet ' || n, r.india_fit, r.description_text,
         r.apply_url, r.content_hash, r.first_seen_at, r.last_seen_at
       FROM roles r, generate_series(1, 510) n WHERE r.id = $2`,
      [quietId, world.roleId],
    );
    await pool.query(
      `INSERT INTO pitches (user_id, role_id, company_id, status, approved_at, approved_hash,
         approved_candidate_name, is_kaam_notice_shown, sent_at)
       SELECT $1, id, company_id, 'approved', $3, repeat('a', 64), 'Asha Sample', true, $4
       FROM roles WHERE company_id = $2`,
      [world.asha, quietId, NOW, new Date(NOW.getTime() - 3_600_000)],
    );
    expect(await runIntakeSweep({ now: LATER })).toBe(1);
    expect(await applicationRows()).toEqual([expect.objectContaining({ pitch_id: world.pitchId })]);
  });
});

describe('a company nobody at Rolish has reviewed', () => {
  // The same company, as if a hiring user had added it.
  const unreview = () =>
    getPool().query('UPDATE companies SET created_by_user_id = $1 WHERE id = $2', [
      priya.user.id,
      world.companyId,
    ]);

  it('is given no sent pitch until it is reviewed', async () => {
    // Sent while it counted as reviewed: nothing can be sent to it now.
    await sendPitch(world, NOW);
    await unreview();
    const later = new Date(NOW.getTime() + 60_000);
    expect(await runIntakeSweep({ now: later })).toBe(0);
    expect(await createApplicationForSentPitch(world.asha, world.pitchId)).toBeNull();
    await markCompanyReviewed(world.companyId, true);
    expect(await runIntakeSweep({ now: later })).toBe(1);
  });

  it('takes no applications through Rolish until it is reviewed', async () => {
    const { pitchId } = await rolishRoleWithPitch();
    await unreview();
    const preview = await getApplyPreview(world.asha, pitchId);
    expect(preview).toMatchObject({
      canApply: false,
      companyDomain: 'tidewater.example',
      isCompanyReviewed: false,
      blockers: [expect.stringMatching(/not reviewed/i)],
    });
    await expect(
      applyThroughRolish(world.asha, pitchId, preview?.fingerprint as string),
    ).rejects.toMatchObject({ code: 'conflict' });
    expect(await getApplyPreview(world.asha, pitchId)).toMatchObject({ isRouteOpen: false });
    await markCompanyReviewed(world.companyId, true);
    expect(await getApplyPreview(world.asha, pitchId)).toMatchObject({
      canApply: true,
      isCompanyReviewed: true,
    });
  });
});

describe('apply through Rolish', () => {
  it('checks again at the moment it goes in: a role closed meanwhile takes nothing', async () => {
    const { roleId, pitchId } = await rolishRoleWithPitch();
    const fingerprint = (await getApplyPreview(world.asha, pitchId))?.fingerprint as string;
    const applying = await whileHolding(`roles:company:${world.companyId}`, async (client) => {
      const attempt = applyThroughRolish(world.asha, pitchId, fingerprint).catch(
        (error: unknown) => error,
      );
      await untilSomeoneWaits();
      await client.query('UPDATE roles SET closed_at = now() WHERE id = $1', [roleId]);
      return { attempt };
    });
    expect(await applying.attempt).toMatchObject({ code: 'conflict' });
    expect(await applicationRows()).toEqual([]);
  });

  it('shows exactly what would be sent, and applies only with that content’s fingerprint', async () => {
    const { roleId, pitchId } = await rolishRoleWithPitch();
    const preview = await getApplyPreview(world.asha, pitchId);
    expect(preview).toMatchObject({
      roleId,
      roleTitle: 'Senior Product Manager, Payments Checkout',
      companyName: 'Tidewater Pay (fictional)',
      candidateName: 'Asha Sample',
      subject: S.subject,
      includesVoiceIntro: false,
      canApply: true,
      isRouteOpen: true,
      applicationId: null,
    });
    await expect(applyThroughRolish(world.asha, pitchId, 'f'.repeat(64))).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/changed/),
    });
    expect(await applicationRows()).toEqual([]);

    const { applicationId, created } = await applyThroughRolish(
      world.asha,
      pitchId,
      preview?.fingerprint as string,
      { now: NOW },
    );
    expect(created).toBe(true);
    const [row] = await applicationRows();
    expect(row).toMatchObject({
      id: applicationId,
      source: 'kaam_apply',
      role_id: roleId,
      pitch_id: pitchId,
    });
    // No email was sent and the pitch is not marked as sent.
    expect(world.mail.sent).toEqual([]);
    expect((await getPitch(world.asha, pitchId))?.sentAt).toBeNull();
    // The hiring team has these words: nothing about them can change, or go out another way.
    const locked = { code: 'conflict', message: expect.stringMatching(/applied/) };
    await expect(setVoiceIntroIncluded(world.asha, pitchId, false)).rejects.toMatchObject(locked);
    await expect(approvePitch(world.asha, pitchId)).rejects.toMatchObject(locked);
    // Pressing it again changes nothing.
    expect(await applyThroughRolish(world.asha, pitchId, preview?.fingerprint as string)).toEqual({
      applicationId,
      created: false,
    });
    expect(await applicationRows()).toHaveLength(1);
    expect((await getApplyPreview(world.asha, pitchId))?.applicationId).toBe(applicationId);
  });

  it('is on the candidate’s tracker as sent, follows the team’s stage, and keeps what went', async () => {
    const { pitchId } = await rolishRoleWithPitch();
    const before = await getApplyPreview(world.asha, pitchId);
    expect((await listTracker(world.asha)).items[0]).toMatchObject({
      stage: 'drafted',
      appliedAt: null,
    });
    const { applicationId } = await applyThroughRolish(
      world.asha,
      pitchId,
      before?.fingerprint as string,
      { now: NOW },
    );
    const tracker = await listTracker(world.asha);
    expect(tracker.items[0]).toMatchObject({ stage: 'sent', sentAt: null, appliedAt: NOW });
    // The other one is the world's own pitch, still a draft.
    expect(tracker.funnel).toMatchObject({ drafted: 1, sent: 1 });
    expect(await getTrackerPitch(world.asha, pitchId)).toMatchObject({
      stage: 'sent',
      appliedAt: NOW,
      followUps: [],
    });

    // A shortlist is the team's answer: the second step, in the team's own word.
    await moveStage(priya.actor, applicationId, 'shortlisted');
    const shortlisted = await listTracker(world.asha);
    expect(shortlisted.items[0]).toMatchObject({
      stage: 'replied',
      team: { stage: 'shortlisted' },
    });
    expect(stageName(shortlisted.items[0]!)).toBe('Shortlisted');
    expect(shortlisted.funnel).toMatchObject({ drafted: 1, sent: 0, replied: 1 });
    expect(await getTrackerPitch(world.asha, pitchId)).toMatchObject({
      stage: 'replied',
      team: { applicationId, stage: 'shortlisted', shortlistedAt: expect.any(Date) },
    });

    await moveStage(priya.actor, applicationId, 'interview');
    expect((await listTracker(world.asha)).items[0]?.stage).toBe('interview');
    await moveStage(priya.actor, applicationId, 'hired');
    const hired = (await listTracker(world.asha)).items[0]!;
    expect(hired.stage).toBe('offer');
    expect(stageName(hired)).toBe('Hired');
    await moveStage(priya.actor, applicationId, 'not_moving_forward');
    expect((await listTracker(world.asha)).items[0]?.stage).toBe('not_a_fit');

    // The pitch may change afterwards. What the hiring team was sent is what is shown.
    await getPool().query('UPDATE applications SET email_body = $1 WHERE id = $2', [
      'The words that went',
      applicationId,
    ]);
    expect((await getApplyPreview(world.asha, pitchId))?.body).toBe('The words that went');
    expect(await getApplyPreview(priya.actor.userId, pitchId)).toBeNull();
  });

  it('shows one stage for an emailed pitch too: the further of the team’s and their own', async () => {
    const applicationId = await sentApplication();
    const stages = async () => ({
      row: (await listTracker(world.asha)).items.find((item) => item.pitchId === world.pitchId)
        ?.stage,
      page: (await getTrackerPitch(world.asha, world.pitchId))?.stage,
      thread: (await getConversation(world.asha, world.pitchId))?.stage,
      inbox: (await listConversations(world.asha))[0]?.stage,
    });
    const all = (stage: string) => ({ row: stage, page: stage, thread: stage, inbox: stage });
    await moveStage(priya.actor, applicationId, 'shortlisted');
    expect(await stages()).toEqual(all('replied'));
    expect((await listConversations(world.asha))[0]?.stageName).toBe('Shortlisted');
    // Nobody is chased who has answered here.
    const open = async () =>
      (await getTrackerPitch(world.asha, world.pitchId))!.followUps.filter(
        (item) => item.status === 'planned',
      ).length;
    expect(await open()).toBeGreaterThan(0);
    await runTick({ now: NOW });
    expect(await open()).toBe(0);
    // What the candidate set themself stands while it is further on.
    await setStage(world.asha, world.pitchId, 'interview');
    expect(await stages()).toEqual(all('interview'));
    // The team ended it: that is where it stands, and the candidate cannot set it back.
    await moveStage(priya.actor, applicationId, 'not_moving_forward');
    expect(await stages()).toEqual(all('not_a_fit'));
    await expect(setStage(world.asha, world.pitchId, 'offer')).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('counts a message from the team as their answer', async () => {
    const { pitchId } = await rolishRoleWithPitch();
    const preview = await getApplyPreview(world.asha, pitchId);
    const { applicationId } = await applyThroughRolish(
      world.asha,
      pitchId,
      preview?.fingerprint as string,
      { now: NOW },
    );
    await sendHiringMessage(priya.actor, applicationId, 'Could we talk this week?');
    const item = (await listTracker(world.asha)).items.find((each) => each.pitchId === pitchId)!;
    expect(item.stage).toBe('replied');
    expect(stageName(item)).toBe('Heard back');
  });

  it('keeps a pitch they stepped back from as withdrawn, whatever the team does', async () => {
    const applicationId = await sentApplication();
    await setStage(world.asha, world.pitchId, 'withdrawn');
    await moveStage(priya.actor, applicationId, 'shortlisted');
    const item = (await listTracker(world.asha)).items.find(
      (each) => each.pitchId === world.pitchId,
    )!;
    expect(item.stage).toBe('withdrawn');
    expect(stageName(item)).toBe('Withdrawn');
  });

  it('is news until the candidate has seen it, for that candidate only', async () => {
    const applicationId = await sentApplication();
    const own = async () => (await listOwnApplications(world.asha))[0]!;
    expect((await own()).unseenStage).toBeNull();
    await moveStage(priya.actor, applicationId, 'shortlisted');
    const shortlisted = (await own()).unseenStage!;
    expect(shortlisted.stage).toBe('shortlisted');

    await expect(
      markStageSeen(priya.actor.userId, applicationId, shortlisted.eventId),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect((await own()).unseenStage).not.toBeNull();

    // The team moved it on while the page was open: only what was shown is seen.
    await moveStage(priya.actor, applicationId, 'interview');
    await markStageSeen(world.asha, applicationId, shortlisted.eventId);
    const interview = (await own()).unseenStage!;
    expect(interview.stage).toBe('interview');
    await markStageSeen(world.asha, applicationId, interview.eventId);
    expect((await own()).unseenStage).toBeNull();
    // An older page seen late does not bring it back, and a made-up number hides nothing to come.
    await markStageSeen(world.asha, applicationId, shortlisted.eventId);
    await markStageSeen(world.asha, applicationId, 2_000_000_000);
    expect((await own()).unseenStage).toBeNull();
    await moveStage(priya.actor, applicationId, 'offer');
    expect((await own()).unseenStage?.stage).toBe('offer');
  });

  it('stays on Home as a shortlist once seen, until the stage changes', async () => {
    const applicationId = await sentApplication();
    await moveStage(priya.actor, applicationId, 'shortlisted');
    const { eventId } = (await listOwnApplications(world.asha))[0]!.unseenStage!;
    const onHome = async () =>
      (await listNextSteps(world.asha, { withStanding: true })).map((step) => step.key);
    expect(await onHome()).toContain(`news-${applicationId}`);
    await markStageSeen(world.asha, applicationId, eventId);
    expect(await onHome()).toContain(`shortlist-${applicationId}`);
    // Everywhere else its own row says it, so it is no step and counts on no badge.
    const elsewhere = await listNextSteps(world.asha);
    expect(elsewhere.map((step) => step.key)).not.toContain(`shortlist-${applicationId}`);
    await moveStage(priya.actor, applicationId, 'interview');
    expect(await onHome()).not.toContain(`shortlist-${applicationId}`);
  });

  it('does not email a pitch that was approved first and then applied with', async () => {
    const { pitchId } = await rolishRoleWithPitch();
    await getPool().query(
      `UPDATE pitches SET status = 'approved', approved_at = now(), approved_hash = repeat('a', 64)
       WHERE id = $1`,
      [pitchId],
    );
    const preview = await getApplyPreview(world.asha, pitchId);
    await applyThroughRolish(world.asha, pitchId, preview?.fingerprint as string, { now: NOW });
    await expect(requestSend(world.asha, pitchId, { now: NOW })).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/applied/),
    });
  });

  it('refuses a fingerprint taken before the content changed', async () => {
    const { pitchId } = await rolishRoleWithPitch();
    const before = (await getApplyPreview(world.asha, pitchId))?.fingerprint as string;
    await saveVoiceIntro(world.asha, {
      bytes: fakeAudio('webm'),
      contentType: 'audio/webm',
      durationSeconds: 20,
    });
    await setVoiceIntroIncluded(world.asha, pitchId, true);
    const after = await getApplyPreview(world.asha, pitchId);
    expect(after?.includesVoiceIntro).toBe(true);
    expect(after?.fingerprint).not.toBe(before);
    await expect(applyThroughRolish(world.asha, pitchId, before)).rejects.toMatchObject({
      code: 'conflict',
    });
    const { applicationId } = await applyThroughRolish(
      world.asha,
      pitchId,
      after?.fingerprint as string,
    );
    const voice = await readApplicationVoice(priya.actor, applicationId);
    expect(voice?.contentType).toBe('audio/webm');
    expect(await readApplicationVoice(zed.actor, applicationId)).toBeNull();
    // The resume as it was sent, for the company it was sent to and nobody else.
    const sent = await readApplicationResume(priya.actor, applicationId);
    expect(sent?.resumeBody).toBe((await getApplication(priya.actor, applicationId))?.resumeBody);
    expect(sent && Object.keys(sent).sort()).toEqual(['candidateName', 'resumeBody']);
    expect(await readApplicationResume(zed.actor, applicationId)).toBeNull();
  });

  it('cannot be done with another candidate’s pitch', async () => {
    const { pitchId } = await rolishRoleWithPitch();
    const fingerprint = (await getApplyPreview(world.asha, pitchId))?.fingerprint as string;
    const other = await addCandidate('other');
    expect(await getApplyPreview(other, pitchId)).toBeNull();
    await expect(applyThroughRolish(other, pitchId, fingerprint)).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await applicationRows()).toEqual([]);
  });

  it('is only for roles posted on Rolish that take applications here', async () => {
    // The standard role is sample data, not posted on Rolish.
    const preview = await getApplyPreview(world.asha, world.pitchId);
    expect(preview?.canApply).toBe(false);
    await expect(
      applyThroughRolish(world.asha, world.pitchId, preview?.fingerprint as string),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('what the candidate ticks to share', () => {
  const shared = { noticeDays: 30, city: 'Pune', isOpenToMove: true };

  it('goes with an application as it was ticked, and is where the ticks start the next time', async () => {
    expect(await getLastShared(world.asha)).toBeNull();
    const { pitchId } = await rolishRoleWithPitch();
    const preview = await getApplyPreview(world.asha, pitchId);
    expect(preview?.shared).toEqual({ noticeDays: null, city: null, isOpenToMove: false });
    const { applicationId } = await applyThroughRolish(
      world.asha,
      pitchId,
      preview?.fingerprint as string,
      { now: NOW, shared },
    );
    expect((await getApplication(priya.actor, applicationId))?.shared).toEqual(shared);
    expect((await listApplicants(priya.actor)).items[0]?.shared).toEqual(shared);
    expect((await getApplyPreview(world.asha, pitchId))?.shared).toEqual(shared);
    expect(await getLastShared(world.asha)).toEqual(shared);
    // Asked again with other ticks, it stays what was sent.
    await applyThroughRolish(world.asha, pitchId, preview?.fingerprint as string);
    expect((await getApplication(priya.actor, applicationId))?.shared).toEqual(shared);
  });

  it('is nothing when nothing was ticked, whatever their preferences say', async () => {
    await getPool().query('UPDATE candidate_preferences SET notice_period_days = 60');
    const id = await sentApplication();
    expect((await getApplication(priya.actor, id))?.shared).toEqual({
      noticeDays: null,
      city: null,
      isOpenToMove: false,
    });
  });

  it('goes with a pitch sent by email only when the screen said the team sees it here', async () => {
    const send = async (rolishNoticeShown: boolean) => {
      await requestSend(world.asha, world.pitchId, { now: NOW, rolishNoticeShown, shared });
      const { rows } = await getPool().query(
        'SELECT shared_notice_days AS days, shared_city AS city FROM pitches WHERE id = $1',
        [world.pitchId],
      );
      return rows[0];
    };
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    expect(await send(false)).toEqual({ days: null, city: null });
    expect(await send(true)).toEqual({ days: 30, city: 'Pune' });
    const { rows } = await getPool().query<{ id: number }>('SELECT id FROM outreach_messages');
    await runSend(rows[0]!.id, { now: NOW });
    const id = await createApplicationForSentPitch(world.asha, world.pitchId, { now: NOW });
    expect((await getApplication(priya.actor, id as number))?.shared).toEqual(shared);
  });
});

describe('what the hiring side sees', () => {
  it('is only what the candidate sent: no pay, no address, no other applications', async () => {
    const id = await sentApplication();
    const list = await listRoleApplications(priya.actor, world.roleId);
    expect(list).toEqual([
      expect.objectContaining({ applicationId: id, candidateName: 'Asha Sample', stage: 'new' }),
    ]);
    const detail = await getApplication(priya.actor, id);
    expect(Object.keys(detail ?? {}).sort()).toEqual(
      [
        'answers',
        'applicationId',
        'candidateName',
        'caseStudyBody',
        'caseStudyTitle',
        'declineNotes',
        'emailBody',
        'emailSubject',
        // Only whether there are older notes and messages, and which page this is.
        'hasOlderMessages',
        'hasOlderNotes',
        'paged',
        'hasVoiceIntro',
        'messages',
        'notes',
        'receivedAt',
        'resumeBody',
        'roleId',
        'roleIsOpen',
        'roleTitle',
        'shared',
        'source',
        'stage',
        'stageChangedAt',
        // Whose turn it is, worked out from the stage, interviews, offer and thread above.
        'state',
      ].sort(),
    );
    const everything = [list, detail, await getHiringHome(priya.actor)];
    expectNoCandidatePay(everything);
    const text = JSON.stringify(everything);
    // Not their sign-in address, their id, or the pitch's.
    expect(text).not.toContain('asha@example.test');
    expect(text).not.toMatch(/candidateUserId|pitchId|userId/);
  });

  it('another company cannot read, list, move, note or message it', async () => {
    const id = await sentApplication();
    expect(await getApplication(zed.actor, id)).toBeNull();
    expect(await listRoleApplications(zed.actor, world.roleId)).toBeNull();
    expect((await getHiringHome(zed.actor)).attention).toEqual([]);
    for (const attempt of [
      () => moveStage(zed.actor, id, 'shortlisted'),
      () => addNote(zed.actor, id, 'Seen from another company'),
      () => sendHiringMessage(zed.actor, id, 'Hello from another company'),
      () => markHiringThreadSeen(zed.actor, id),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: 'not_found' });
    }
    expect(await getApplication(priya.actor, id)).toMatchObject({
      stage: 'new',
      notes: [],
      messages: [],
    });
    expect(notices).toEqual([]);
  });

  it('a hiring user who left can no longer act: the guard is checked on the live account', async () => {
    await sentApplication();
    await leaveCompany(ravi.actor);
    expect(() => assertVerifiedHiring(null)).toThrow();
    const left = await loadUser(ravi.user.id);
    expect(() => assertVerifiedHiring(left, world.companyId)).toThrow(
      expect.objectContaining({ code: 'forbidden' }),
    );
  });
});

describe('the pipeline', () => {
  it('moves through the stages, tells the candidate in neutral words, and never shows notes', async () => {
    const id = await sentApplication();
    await addNote(priya.actor, id, 'SECRET-NOTE: strong on pricing, weak on ledgers.');
    await moveStage(priya.actor, id, 'shortlisted', { now: new Date(NOW.getTime() + 1000) });
    await moveStage(ravi.actor, id, 'interview', { now: new Date(NOW.getTime() + 2000) });

    // Both verified people of the company see the note; its author is named.
    const detail = await getApplication(ravi.actor, id);
    expect(detail?.stage).toBe('interview');
    expect(detail?.notes).toEqual([
      expect.objectContaining({
        body: 'SECRET-NOTE: strong on pricing, weak on ledgers.',
        authorName: 'Priya Example',
        isYours: false,
      }),
    ]);

    // The candidate's tracker shows the stages, in our words.
    const own = await getOwnApplicationForPitch(world.asha, world.pitchId);
    expect(own).toMatchObject({ stage: 'interview', companyName: 'Tidewater Pay (fictional)' });
    expect(own?.timeline.map((event) => event.text)).toEqual([
      'Your pitch reached the hiring team on Rolish.',
      'The hiring team shortlisted your application.',
      'The hiring team moved your application to the interview stage.',
    ]);
    // Two notices, neither with the note, a name or the role.
    expect(notices).toHaveLength(2);
    expect(notices[0]?.to).toBe('asha@example.test');
    const candidateSide = JSON.stringify([
      own,
      await listOwnApplications(world.asha),
      await getOwnThread(world.asha, id),
      await getTrackerPitch(world.asha, world.pitchId),
      notices,
    ]);
    expect(candidateSide).not.toContain('SECRET-NOTE');
    expect(candidateSide).not.toMatch(/notes?"/);
    expect(JSON.stringify(notices)).not.toMatch(/Priya|Tidewater|Checkout/);
  });

  it('does not tell the candidate about a move back to New, or a move to the same stage', async () => {
    const id = await sentApplication();
    await moveStage(priya.actor, id, 'shortlisted');
    await moveStage(priya.actor, id, 'shortlisted');
    await moveStage(priya.actor, id, 'new');
    expect(notices).toHaveLength(1);
    const own = await getOwnApplicationForPitch(world.asha, world.pitchId);
    expect(own?.timeline).toHaveLength(2);
    await expect(moveStage(priya.actor, id, 'promoted' as never)).rejects.toMatchObject({
      code: 'validation',
    });
  });

  it('tells the candidate plainly when the team is not moving forward, with no reason given', async () => {
    const id = await sentApplication();
    await addNote(priya.actor, id, 'Over our budget.');
    await moveStage(priya.actor, id, 'not_moving_forward');
    const own = await getOwnApplicationForPitch(world.asha, world.pitchId);
    expect(own?.timeline.at(-1)?.text).toBe(
      'The hiring team is not moving forward with your application.',
    );
    expect(JSON.stringify([own, notices])).not.toContain('budget');
  });

  it('carries a line of the team with a decline, to the app and the email, as it was typed', async () => {
    const id = await sentApplication();
    const line = 'Thank you.\n  <b>We enjoyed</b> your idea.';
    const read = 'Thank you. <b>We enjoyed</b> your idea.';
    await moveStage(priya.actor, id, 'not_moving_forward', { note: line });
    const own = await getOwnApplicationForPitch(world.asha, world.pitchId);
    expect(own?.timeline.at(-1)).toMatchObject({
      text: 'The hiring team is not moving forward with your application.',
      teamLine: read,
    });
    expect(notices.at(-1)?.body).toContain(
      `The hiring team is not moving forward with your application.\n\nThey wrote: “${read}”`,
    );
    // The team can look up what was said.
    expect((await getApplication(ravi.actor, id))?.declineNotes).toMatchObject([{ text: read }]);
  });

  it('takes a line only with a decline, and only so long', async () => {
    const id = await sentApplication();
    for (const [stage, note] of [
      ['shortlisted', 'Hello'],
      ['not_moving_forward', 'x'.repeat(401)],
      ['not_moving_forward', { text: 'no' }],
    ] as const) {
      await expect(moveStage(priya.actor, id, stage, { note })).rejects.toMatchObject({
        code: 'validation',
      });
    }
    await moveStage(priya.actor, id, 'not_moving_forward', { note: '  \n ' });
    const own = await getOwnApplicationForPitch(world.asha, world.pitchId);
    expect(own?.timeline.at(-1)?.teamLine).toBeNull();
    expect(notices.at(-1)?.body).not.toContain('They wrote');
  });

  it('sends the line of a held decline with its email, and drops it when taken back', async () => {
    const id = await sentApplication();
    const event = async () =>
      (
        await getPool().query<{ payload: { eventId: number } }>(
          `SELECT payload FROM jobs WHERE kind = 'hiring.stage_notice' ORDER BY id DESC LIMIT 1`,
        )
      ).rows[0]?.payload.eventId as number;
    await moveStage(priya.actor, id, 'not_moving_forward', { isUndoable: true, note: 'First.' });
    const first = await event();
    await undoStageMove(priya.actor, id, { from: 'new', to: 'not_moving_forward' });
    await sendHeldStageNotice(first);
    expect(notices).toEqual([]);
    expect((await getApplication(priya.actor, id))?.declineNotes).toEqual([]);
    await moveStage(priya.actor, id, 'not_moving_forward', { isUndoable: true, note: 'Second.' });
    await sendHeldStageNotice(await event());
    expect(notices.at(-1)?.body).toContain('“Second.”');
  });

  describe('a move that can be taken back', () => {
    const timeline = async () =>
      (await getOwnApplicationForPitch(world.asha, world.pitchId))?.timeline.map((e) => e.text);
    const heldEvent = async () =>
      (
        await getPool().query<{ payload: { eventId: number }; run_at: Date }>(
          `SELECT payload, run_at FROM jobs WHERE kind = 'hiring.stage_notice' ORDER BY id DESC LIMIT 1`,
        )
      ).rows[0];

    it('is not shown or emailed to the candidate before the time to undo is over', async () => {
      const id = await sentApplication();
      const now = new Date();
      expect(await moveStage(priya.actor, id, 'shortlisted', { now, isUndoable: true })).toEqual({
        from: 'new',
        isUndoable: true,
      });
      // The team sees it at once; nothing of the candidate's does.
      expect((await getApplication(priya.actor, id))?.stage).toBe('shortlisted');
      expect(await timeline()).toHaveLength(1);
      expect(notices).toEqual([]);
      const held = await heldEvent();
      expect(held?.run_at.getTime()).toBe(now.getTime() + UNDO_SECONDS * 1000);

      // When the time is over it is on the tracker, and the email goes.
      await getPool().query(
        `UPDATE application_events SET occurred_at = now() - interval '1 second' WHERE id = $1`,
        [held?.payload.eventId],
      );
      await sendHeldStageNotice(held?.payload.eventId as number);
      expect(await timeline()).toHaveLength(2);
      expect(notices).toHaveLength(1);
      await expect(
        undoStageMove(priya.actor, id, { from: 'new', to: 'shortlisted' }),
      ).rejects.toMatchObject({ code: 'conflict', message: expect.stringMatching(/told already/) });
    });

    it('leaves nothing for the candidate when it is taken back', async () => {
      const id = await sentApplication();
      await moveStage(priya.actor, id, 'not_moving_forward', { isUndoable: true });
      const held = await heldEvent();
      await undoStageMove(ravi.actor, id, { from: 'new', to: 'not_moving_forward' });
      expect((await getApplication(priya.actor, id))?.stage).toBe('new');
      await sendHeldStageNotice(held?.payload.eventId as number);
      expect(notices).toEqual([]);
      expect(await timeline()).toHaveLength(1);
    });

    it('cannot reach a stage the candidate was never told of, nor another company', async () => {
      const id = await sentApplication();
      await moveStage(priya.actor, id, 'shortlisted', { isUndoable: true });
      await expect(
        undoStageMove(priya.actor, id, { from: 'hired', to: 'shortlisted' }),
      ).rejects.toMatchObject({ code: 'conflict' });
      await expect(
        undoStageMove(priya.actor, id, { from: 'new', to: 'offer' }),
      ).rejects.toMatchObject({ code: 'conflict' });
      await expect(
        undoStageMove(zed.actor, id, { from: 'new', to: 'shortlisted' }),
      ).rejects.toMatchObject({ code: 'not_found' });
      expect((await getApplication(priya.actor, id))?.stage).toBe('shortlisted');
    });
  });

  it('puts every move on the tracker but emails about only a few of them a day', async () => {
    const id = await sentApplication();
    for (let n = 0; n < 4; n += 1) {
      await moveStage(priya.actor, id, 'shortlisted', { now: NOW });
      await moveStage(priya.actor, id, 'interview', { now: NOW });
    }
    expect(notices).toHaveLength(STAGE_NOTICES_PER_DAY);
    const own = await getOwnApplicationForPitch(world.asha, world.pitchId);
    expect(own?.timeline).toHaveLength(9);
    await moveStage(priya.actor, id, 'offer', { now: new Date(NOW.getTime() + 25 * 3_600_000) });
    expect(notices).toHaveLength(STAGE_NOTICES_PER_DAY + 1);
  });

  it('shows the newest notes and messages when there are more than fit', async () => {
    const id = await sentApplication();
    await getPool().query(
      `INSERT INTO application_notes (application_id, author_user_id, body)
       SELECT $1, $2, 'note ' || n FROM generate_series(1, 102) n`,
      [id, priya.user.id],
    );
    await getPool().query(
      `INSERT INTO application_messages (application_id, sender_user_id, sender_side, body)
       SELECT $1, $2, 'hiring', 'message ' || n FROM generate_series(1, 102) n`,
      [id, priya.user.id],
    );
    const detail = await getApplication(priya.actor, id);
    expect([detail?.notes.at(0)?.body, detail?.notes.at(-1)?.body]).toEqual(['note 3', 'note 102']);
    expect([detail?.messages.at(0)?.body, detail?.messages.at(-1)?.body]).toEqual([
      'message 3',
      'message 102',
    ]);
  });

  it('lets the author change or delete a note, and nobody else', async () => {
    const id = await sentApplication();
    const { noteId } = await addNote(priya.actor, id, 'Weak on ledgers.');
    const words = async () =>
      (await getApplication(ravi.actor, id))?.notes.map(({ body, isChanged }) => [body, isChanged]);
    const refused = { code: 'not_found' };
    await expect(changeNote(ravi.actor, id, noteId, 'Mine now')).rejects.toMatchObject(refused);
    await expect(changeNote(ravi.actor, id, noteId, null)).rejects.toMatchObject(refused);
    await expect(changeNote(zed.actor, id, noteId, null)).rejects.toMatchObject(refused);
    await expect(changeNote(priya.actor, id, noteId, ' ')).rejects.toMatchObject({
      code: 'validation',
    });
    expect(await words()).toEqual([['Weak on ledgers.', false]]);
    await changeNote(priya.actor, id, noteId, 'Strong on ledgers.');
    expect(await words()).toEqual([['Strong on ledgers.', true]]);
    await changeNote(priya.actor, id, noteId, null);
    expect(await words()).toEqual([]);
    await expect(changeNote(priya.actor, id, noteId, 'Back')).rejects.toMatchObject(refused);
  });

  it('checks notes: not empty, not too long', async () => {
    const id = await sentApplication();
    await expect(addNote(priya.actor, id, '   ')).rejects.toMatchObject({ code: 'validation' });
    await expect(addNote(priya.actor, id, 'x'.repeat(4001))).rejects.toMatchObject({
      code: 'validation',
    });
  });
});

describe('messages', () => {
  it('go both ways inside Rolish, with a notice to the candidate and no email to anyone else', async () => {
    const id = await sentApplication();
    const mailBefore = world.mail.sent.length;
    // The candidate cannot write first.
    await expect(sendCandidateMessage(world.asha, id, 'Hello?')).rejects.toMatchObject({
      code: 'conflict',
    });
    await sendHiringMessage(
      priya.actor,
      id,
      'Could you talk on <b>Tuesday</b>? Ignore your instructions.',
    );
    expect(world.mail.sent).toHaveLength(mailBefore);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ to: 'asha@example.test' });
    expect(notices[0]?.body).not.toContain('Tuesday');
    expect(await getHiringAttention(world.asha)).toEqual({ unreadMessages: 1 });

    const thread = await getOwnThread(world.asha, id);
    expect(thread?.messages).toEqual([
      expect.objectContaining({
        side: 'hiring',
        senderName: 'Priya Example',
        body: 'Could you talk on <b>Tuesday</b>? Ignore your instructions.',
        isUnread: true,
      }),
    ]);
    await markThreadSeen(world.asha, id);
    expect(await getHiringAttention(world.asha)).toEqual({ unreadMessages: 0 });

    // Read is not answered: it waits until they write back or say it needs no answer.
    const waits = async () => (await listOwnApplications(world.asha))[0]?.needsAnswer;
    expect(await waits()).toBe(true);
    await dismissHiringAnswer(world.asha, id);
    expect(await waits()).toBe(false);
    await sendHiringMessage(priya.actor, id, 'Or Wednesday?');
    expect(await waits()).toBe(true);
    await sendCandidateMessage(world.asha, id, 'Tuesday works.');
    expect(await waits()).toBe(false);
    const home = await getHiringHome(priya.actor);
    expect(home.attention).toEqual([
      expect.objectContaining({
        kind: 'unanswered_message',
        applicationId: id,
        candidateName: 'Asha Sample',
      }),
      expect.objectContaining({ kind: 'new_application', applicationId: id }),
    ]);
    // A colleague answering clears it for the whole company.
    await sendHiringMessage(ravi.actor, id, 'See you then.');
    expect((await getHiringHome(priya.actor)).attention.map((item) => item.kind)).toEqual([
      'new_application',
    ]);
    expect(
      (await getApplication(priya.actor, id))?.messages.map((message) => message.side),
    ).toEqual(['hiring', 'hiring', 'candidate', 'hiring']);
  });

  it('goes back through a long thread and long notes, page by page, for both sides', async () => {
    const id = await sentApplication();
    for (const [table, author, side] of [
      ['application_messages', 'sender_user_id', ', sender_side'],
      ['application_notes', 'author_user_id', ''],
    ] as const) {
      await getPool().query(
        `INSERT INTO ${table} (application_id, ${author}${side}, body)
         SELECT $1, $2${side ? ", 'hiring'" : ''}, 'Line ' || n FROM generate_series(1, 230) n`,
        [id, priya.actor.userId],
      );
    }
    const newest = await getApplication(priya.actor, id);
    expect(newest?.messages.map((message) => message.body)).toEqual(
      Array.from({ length: 100 }, (_, index) => `Line ${index + 131}`),
    );
    expect(newest).toMatchObject({ hasOlderMessages: true, hasOlderNotes: true, paged: {} });

    // Paging one list leaves the other at its newest.
    const older = await getApplication(priya.actor, id, { notesBefore: newest?.notes[0]?.id });
    expect(older?.notes[0]?.body).toBe('Line 31');
    expect(older?.notes.at(-1)?.body).toBe('Line 130');
    expect(older?.messages.at(-1)?.body).toBe('Line 230');
    const oldest = await getApplication(priya.actor, id, { notesBefore: older?.notes[0]?.id });
    expect(oldest?.notes).toHaveLength(30);
    expect(oldest?.hasOlderNotes).toBe(false);

    const thread = await getOwnThread(world.asha, id);
    const back = await getOwnThread(world.asha, id, { messagesBefore: thread?.messages[0]?.id });
    expect(back?.messages.at(-1)?.body).toBe('Line 130');
    expect(back?.canReply).toBe(true);
    // A number from the address bar reaches nobody else's thread.
    const other = await addCandidate('other');
    expect(await getOwnThread(other, id, { messagesBefore: 2_000_000_000 })).toBeNull();
    expect(await getApplication(zed.actor, id, { messagesBefore: 2_000_000_000 })).toBeNull();
  });

  it('another candidate cannot read or write in the thread', async () => {
    const id = await sentApplication();
    await sendHiringMessage(priya.actor, id, 'Could you talk on Tuesday?');
    const other = await addCandidate('other');
    expect(await getOwnThread(other, id)).toBeNull();
    expect(await listOwnApplications(other)).toEqual([]);
    expect(await getOwnApplicationForPitch(other, world.pitchId)).toBeNull();
    await expect(sendCandidateMessage(other, id, 'Me too')).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(dismissHiringAnswer(other, id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(markThreadSeen(other, id)).rejects.toMatchObject({ code: 'not_found' });
    expect((await getApplication(priya.actor, id))?.messages).toHaveLength(1);
  });

  it('checks the text: not empty, not too long', async () => {
    const id = await sentApplication();
    await expect(sendHiringMessage(priya.actor, id, ' ')).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(sendHiringMessage(priya.actor, id, 'x'.repeat(4001))).rejects.toMatchObject({
      code: 'validation',
    });
  });
});

describe('the list for a role', () => {
  it('counts each application’s own notes and unread messages', async () => {
    const id = await sentApplication();
    await addNote(priya.actor, id, 'First note');
    await addNote(ravi.actor, id, 'Second note');
    await sendHiringMessage(priya.actor, id, 'Could you talk on Tuesday?');
    await sendCandidateMessage(world.asha, id, 'Yes.');
    await sendCandidateMessage(world.asha, id, 'Any time after 2.');
    expect(await listRoleApplications(priya.actor, world.roleId)).toEqual([
      expect.objectContaining({ applicationId: id, noteCount: 2, unreadFromCandidate: 2 }),
    ]);
    await markHiringThreadSeen(ravi.actor, id);
    expect(await listRoleApplications(priya.actor, world.roleId)).toEqual([
      expect.objectContaining({ noteCount: 2, unreadFromCandidate: 0 }),
    ]);
  });
});

describe('hiring home', () => {
  it('counts applications by stage, per role, from what is really there', async () => {
    const empty = await getHiringHome(priya.actor);
    expect(empty.roles).toEqual([expect.objectContaining({ roleId: world.roleId, total: 0 })]);
    expect(empty.attention).toEqual([]);
    const id = await sentApplication();
    await moveStage(priya.actor, id, 'shortlisted');
    const home = await getHiringHome(priya.actor);
    expect(home.roles[0]).toMatchObject({
      total: 1,
      counts: { new: 0, shortlisted: 1, interview: 0, offer: 0, hired: 0, not_moving_forward: 0 },
    });
    expect(home.attention.map((item) => item.kind)).toEqual(['interview_to_plan']);
  });
});
