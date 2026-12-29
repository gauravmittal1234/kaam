import { recordAudit } from '@/lib/audit';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import type { DbOrTx } from '@/lib/db';
import { NOTHING_SHARED, type SharedFacts } from '@/lib/shared-facts';
import { lockCompanyStanding } from '@/modules/companies';
import { getPitchDocuments, type PitchDocuments } from '@/modules/pitch';
import { lockCompanyRoles } from '@/modules/roles';
import {
  insertApplication,
  loadOwnApplications,
  loadOwnSentContent,
  loadPitchesToTakeIn,
} from './application-queries';
import {
  countVerifiedUsers,
  hadVerifiedUserAt,
  inTransaction,
  loadCompanyIdentity,
} from './queries';
import { checkAnswers, insertAnswers, type GivenAnswer } from './questions';
import { isPostedRoleOpen, loadApplyMethod } from './role-queries';
import type { ApplicationSource } from './schema';

/**
 * How an application reaches a company on Rolish. Both ways run for the candidate, on the
 * candidate's own pitch, and copy only what the candidate chose to send: their name, the
 * email text, the case study, the tailored resume and (if they included it) the voice
 * intro, with the few facts they ticked to share. A company nobody at Rolish has reviewed is given nothing. Nothing about their preferences, pay, other pitches, matches or groups is read.
 */

const NOT_FOUND = 'That pitch was not found.';
const CHANGED =
  'This pitch has changed since you last looked at it. Read it again, then apply with what it says now.';

function valuesFrom(
  docs: PitchDocuments,
  userId: number,
  source: ApplicationSource,
  shared: SharedFacts,
) {
  return {
    roleId: docs.roleId,
    companyId: docs.companyId,
    candidateUserId: userId,
    pitchId: docs.pitchId,
    source,
    candidateName: docs.candidateName.slice(0, 120),
    emailSubject: docs.subject.slice(0, 300),
    emailBody: docs.body,
    caseStudyTitle: docs.caseStudyTitle?.slice(0, 200) ?? null,
    caseStudyBody: docs.caseStudyBody,
    resumeBody: docs.resumeBody,
    voiceIntroId: docs.voiceIntroId,
    contentHash: docs.fingerprint,
    sharedNoticeDays: shared.noticeDays,
    sharedCity: shared.city,
    isOpenToMove: shared.isOpenToMove,
  };
}

/**
 * After the first email of a pitch has gone: if the candidate had been told it would, the
 * company is reviewed, and it had, when the pitch went, someone whose work email is
 * checked, the pitch also appears for them on Rolish, with the name and voice intro that
 * were approved. When any of that is not known, nothing is copied. People who join
 * later do not get pitches sent before them. Safe to run again. Returns the
 * application's id, or null when there is nothing to create.
 */
export async function createApplicationForSentPitch(
  userId: number,
  pitchId: number,
  options: { now?: Date } = {},
): Promise<number | null> {
  const docs = await getPitchDocuments(userId, pitchId);
  if (!docs?.sentAt || !docs.isRolishCopyAgreed || docs.isPrivateRole) return null;
  if (!(await hadVerifiedUserAt(docs.companyId, docs.sentAt))) return null;
  const made = await inTransaction(async (tx) => {
    if (!(await lockCompanyStanding(tx, docs.companyId))?.isReviewed) return null;
    return insertApplication(
      tx,
      valuesFrom(docs, userId, 'pitch_email', docs.shared),
      options.now ?? new Date(),
    );
  });
  if (!made) return null;
  const { id, created } = made;
  if (created) {
    await recordAudit({
      actorUserId: userId,
      action: 'application.received',
      subjectType: 'application',
      subjectId: id,
      detail: { source: 'pitch_email' },
    });
  }
  return id;
}

export const HIRING_INTAKE_JOB = 'hiring.intake';
/** How far back the recurring look reads. A pitch older than this is no longer taken in. */
export const INTAKE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * The recurring look: every recently sent pitch that is not yet an application becomes
 * one, where the rule above allows. It reads the sent mark the outreach module leaves
 * and nothing else of it, so sending does not depend on this. Returns how many it made.
 */
export async function runIntakeSweep(options: { now?: Date } = {}): Promise<number> {
  const now = options.now ?? new Date();
  let made = 0;
  for (const pitch of await loadPitchesToTakeIn(new Date(now.getTime() - INTAKE_WINDOW_MS))) {
    try {
      const id = await createApplicationForSentPitch(pitch.userId, pitch.pitchId, { now });
      if (id !== null) made += 1;
    } catch (error) {
      getLogger().warn('hiring.intake_failed', { err: error, pitchId: pitch.pitchId });
    }
  }
  return made;
}

export interface ApplyPreview {
  pitchId: number;
  roleId: number;
  roleTitle: string;
  companyName: string;
  /** The domain its hiring users' work email is checked against. */
  companyDomain: string | null;
  isCompanyReviewed: boolean;
  candidateName: string;
  subject: string;
  body: string;
  caseStudyTitle: string | null;
  caseStudyBody: string;
  resumeBody: string;
  includesVoiceIntro: boolean;
  /** What they ticked to share, once it has gone. Nothing before. */
  shared: SharedFacts;
  /** Stands for exactly the content above, until it has gone. Applying needs it back unchanged. */
  fingerprint: string;
  /** Why applying is not possible right now, in plain words. */
  blockers: string[];
  canApply: boolean;
  /** This role takes applications here right now, whatever is still in the way in the pitch itself. */
  isRouteOpen: boolean;
  /** Set when this pitch has already reached the company on Rolish. */
  applicationId: number | null;
}

const NOT_HERE = 'This role does not take applications through Rolish.';
const CLOSED = 'This role is closed.';
const NOT_REVIEWED =
  'Rolish has not reviewed this company yet, so it cannot take applications through Rolish.';
const ON_HOLD =
  'Applications to this company are on hold while Rolish checks the company’s details.';
const NOBODY = 'Nobody at this company can receive applications on Rolish right now.';

async function gatherPreview(userId: number, pitchId: number): Promise<ApplyPreview | null> {
  const docs = await getPitchDocuments(userId, pitchId);
  if (!docs) return null;
  const [existing] = await loadOwnApplications(userId, { pitchId });
  // Once it has gone, what went is shown, whatever the pitch says now.
  const content = (existing && (await loadOwnSentContent(userId, existing.applicationId))) ?? {
    ...docs,
    shared: NOTHING_SHARED,
  };
  const [posted, company] = await Promise.all([
    loadApplyMethod(docs.roleId),
    loadCompanyIdentity(docs.companyId),
  ]);
  const closed: string[] = [];
  if (posted?.applyMethod !== 'kaam' || posted.companyId !== docs.companyId) {
    closed.unshift(NOT_HERE);
  } else {
    if (!docs.isRoleOpen) closed.unshift(CLOSED);
    if (!company?.isReviewed) closed.unshift(company?.isOnHold ? ON_HOLD : NOT_REVIEWED);
    else if ((await countVerifiedUsers(docs.companyId)) === 0) closed.unshift(NOBODY);
  }
  const blockers = [...closed, ...docs.blockers];
  return {
    pitchId,
    roleId: docs.roleId,
    roleTitle: docs.roleTitle,
    companyName: docs.companyName,
    companyDomain: company?.domain ?? null,
    isCompanyReviewed: company?.isReviewed ?? false,
    candidateName: content.candidateName,
    subject: content.subject,
    body: content.body,
    caseStudyTitle: content.caseStudyTitle,
    caseStudyBody: content.caseStudyBody,
    resumeBody: content.resumeBody,
    includesVoiceIntro: content.voiceIntroId !== null,
    shared: content.shared,
    fingerprint: docs.fingerprint,
    blockers,
    canApply: blockers.length === 0 && !existing,
    isRouteOpen: closed.length === 0 && !existing,
    applicationId: existing?.applicationId ?? null,
  };
}

/** Exactly what the hiring team would receive for one of the caller's pitches. Null: not theirs, or not drafted. */
export async function getApplyPreview(
  userId: number,
  pitchId: number,
): Promise<ApplyPreview | null> {
  return gatherPreview(userId, pitchId);
}

/** The company's side of it, asked again under the lock that closing a role and leaving take. */
async function assertStillTaking(tx: DbOrTx, docs: PitchDocuments): Promise<void> {
  await lockCompanyRoles(tx, docs.companyId);
  if (!(await isPostedRoleOpen(tx, docs.companyId, docs.roleId))) throw errors.conflict(CLOSED);
  const standing = await lockCompanyStanding(tx, docs.companyId);
  if (!standing?.isReviewed) throw errors.conflict(standing?.isOnHold ? ON_HOLD : NOT_REVIEWED);
  if ((await countVerifiedUsers(docs.companyId, tx)) === 0) throw errors.conflict(NOBODY);
}

/**
 * "Apply through Rolish": the candidate approves the exact content they were shown, named
 * by its fingerprint, and it goes to the company's verified hiring users. No email is
 * sent. If the content differs from what was shown, nothing happens.
 */
export async function applyThroughRolish(
  userId: number,
  pitchId: number,
  fingerprint: string,
  options: {
    now?: Date;
    /** What they ticked, on the same screen. */
    shared?: SharedFacts;
    /** What they answered there. */
    answers?: GivenAnswer[];
  } = {},
): Promise<{ applicationId: number; created: boolean }> {
  const docs = await getPitchDocuments(userId, pitchId);
  const preview = docs ? await gatherPreview(userId, pitchId) : null;
  if (!docs || !preview) throw errors.notFound(NOT_FOUND);
  if (preview.applicationId !== null)
    return { applicationId: preview.applicationId, created: false };
  if (preview.blockers.length > 0) throw errors.conflict(preview.blockers[0] as string);
  // Both reads must agree with what the candidate saw.
  if (docs.fingerprint !== fingerprint || preview.fingerprint !== fingerprint) {
    throw errors.conflict(CHANGED);
  }
  const { id, created } = await inTransaction(async (tx) => {
    await assertStillTaking(tx, docs);
    const answers = await checkAnswers(tx, docs.roleId, options.answers ?? []);
    const now = options.now ?? new Date();
    const made = await insertApplication(
      tx,
      valuesFrom(docs, userId, 'kaam_apply', options.shared ?? NOTHING_SHARED),
      now,
    );
    if (made.created) await insertAnswers(tx, made.id, answers, now);
    return made;
  });
  if (created) {
    await recordAudit({
      actorUserId: userId,
      action: 'application.submitted',
      subjectType: 'application',
      subjectId: id,
      detail: { source: 'kaam_apply', fingerprint: fingerprint.slice(0, 12) },
    });
  }
  return { applicationId: id, created };
}
