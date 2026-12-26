import { recordAudit } from '@/lib/audit';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { getPitchDocuments, listRecentlySentPitches, type PitchDocuments } from '@/modules/pitch';
import {
  insertApplication,
  loadOwnApplications,
  pitchesWithApplication,
} from './application-queries';
import { countVerifiedUsers, hadVerifiedUserAt, inTransaction } from './queries';
import { loadApplyMethod } from './role-queries';
import type { ApplicationSource } from './schema';

/**
 * How an application reaches a company on Kaam. Both ways run for the candidate, on the
 * candidate's own pitch, and copy only what the candidate chose to send: their name, the
 * email text, the case study, the tailored resume and (if they included it) the voice
 * intro. Nothing about their preferences, pay, other pitches, matches or groups is read.
 */

const NOT_FOUND = 'That pitch was not found.';
const CHANGED =
  'This pitch has changed since you last looked at it. Read it again, then apply with what it says now.';

function valuesFrom(docs: PitchDocuments, userId: number, source: ApplicationSource) {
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
  };
}

/**
 * After the first email of a pitch has gone: if the company had, when it went, someone
 * whose work email is checked, the pitch also appears for them on Kaam. People who join
 * later do not get pitches sent before them. Safe to run again. Returns the
 * application's id, or null when there is nothing to create.
 */
export async function createApplicationForSentPitch(
  userId: number,
  pitchId: number,
  options: { now?: Date } = {},
): Promise<number | null> {
  const docs = await getPitchDocuments(userId, pitchId);
  if (!docs?.sentAt) return null;
  if (!(await hadVerifiedUserAt(docs.companyId, docs.sentAt))) return null;
  const { id, created } = await inTransaction((tx) =>
    insertApplication(tx, valuesFrom(docs, userId, 'pitch_email'), options.now ?? new Date()),
  );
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
  const sent = await listRecentlySentPitches(new Date(now.getTime() - INTAKE_WINDOW_MS));
  const done = await pitchesWithApplication(sent.map((pitch) => pitch.pitchId));
  let made = 0;
  for (const pitch of sent) {
    if (done.has(pitch.pitchId)) continue;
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
  candidateName: string;
  subject: string;
  body: string;
  caseStudyTitle: string | null;
  caseStudyBody: string;
  resumeBody: string;
  includesVoiceIntro: boolean;
  /** Stands for exactly the content above. Applying needs it back unchanged. */
  fingerprint: string;
  /** Why applying is not possible right now, in plain words. */
  blockers: string[];
  canApply: boolean;
  /** Set when this pitch has already reached the company on Kaam. */
  applicationId: number | null;
}

async function gatherPreview(userId: number, pitchId: number): Promise<ApplyPreview | null> {
  const docs = await getPitchDocuments(userId, pitchId);
  if (!docs) return null;
  const [existing] = await loadOwnApplications(userId, { pitchId });
  const posted = await loadApplyMethod(docs.roleId);
  const blockers = [...docs.blockers];
  if (posted?.applyMethod !== 'kaam' || posted.companyId !== docs.companyId) {
    blockers.unshift('This role does not take applications through Kaam.');
  } else {
    if (!docs.isRoleOpen) blockers.unshift('This role is closed.');
    if ((await countVerifiedUsers(docs.companyId)) === 0) {
      blockers.unshift('Nobody at this company can receive applications on Kaam right now.');
    }
  }
  return {
    pitchId,
    roleId: docs.roleId,
    roleTitle: docs.roleTitle,
    companyName: docs.companyName,
    candidateName: docs.candidateName,
    subject: docs.subject,
    body: docs.body,
    caseStudyTitle: docs.caseStudyTitle,
    caseStudyBody: docs.caseStudyBody,
    resumeBody: docs.resumeBody,
    includesVoiceIntro: docs.voiceIntroId !== null,
    fingerprint: docs.fingerprint,
    blockers,
    canApply: blockers.length === 0 && !existing,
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

/**
 * "Apply through Kaam": the candidate approves the exact content they were shown, named
 * by its fingerprint, and it goes to the company's verified hiring users. No email is
 * sent. If the content differs from what was shown, nothing happens.
 */
export async function applyThroughKaam(
  userId: number,
  pitchId: number,
  fingerprint: string,
  options: { now?: Date } = {},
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
  const { id, created } = await inTransaction((tx) =>
    insertApplication(tx, valuesFrom(docs, userId, 'kaam_apply'), options.now ?? new Date()),
  );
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
