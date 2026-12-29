import { createHash } from 'node:crypto';
import type { SharedFacts } from '@/lib/shared-facts';
import { getVoiceIntro } from '@/modules/profile';
import type { ContactItem } from '@/modules/resumes';
import { resumeContactOf } from './contact';
import { loadContext } from './context';
import { currentVersions, loadOwnPitch, loadVersions } from './queries';
import { guardResumeText } from './resume';

/**
 * The documents of one of the caller's pitches as they stand now, without the people it
 * would be emailed to. Once a pitch has been sent, its name and voice intro are the ones
 * that were approved, whatever the candidate has changed since. Used when a pitch goes to a company inside Rolish (Phase 5), where
 * there is no recipient to approve. Reads only; changes nothing.
 */

export interface PitchDocuments {
  pitchId: number;
  roleId: number;
  companyId: number;
  roleTitle: string;
  companyName: string;
  isRoleOpen: boolean;
  candidateName: string;
  /** Set once the first email of the pitch has gone. */
  sentAt: Date | null;
  /**
   * The pitch has been sent, what was approved is known, and the candidate had been told
   * it would also appear for the company's hiring team on Rolish. Only then may it.
   */
  isRolishCopyAgreed: boolean;
  /** What they ticked to share when they pressed Send. Nothing before that. */
  shared: SharedFacts;
  /** For a job the candidate added, or for none: never an application on Rolish. */
  isPrivateRole: boolean;
  subject: string;
  body: string;
  caseStudyTitle: string | null;
  caseStudyBody: string;
  resumeBody: string;
  /** For the candidate's own files and email. A hiring team on Rolish is not given it. */
  resumeContact: ContactItem[];
  /** The saved voice intro, when the candidate chose to include it. */
  voiceIntroId: number | null;
  /** SHA-256 over exactly the content above. Any change to it changes this. */
  fingerprint: string;
  /** Why this content is not ready to go anywhere, in plain words. Empty: it is. */
  blockers: string[];
}

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

/** Null when the pitch is not the caller's, is not drafted yet, or its role or profile is gone. */
export async function getPitchDocuments(
  userId: number,
  pitchId: number,
): Promise<PitchDocuments | null> {
  const pitch = await loadOwnPitch(userId, pitchId);
  if (!pitch) return null;
  const context = await loadContext(pitch, null);
  if (!context) return null;
  const held = currentVersions(await loadVersions(pitchId));
  if (!held.email || !held.case_study || !held.resume) return null;
  const saved = pitch.isVoiceIntroIncluded ? await getVoiceIntro(userId) : null;
  // A recording made after the approval was never approved for this pitch.
  const voice = pitch.sentAt && saved?.id !== pitch.approvedVoiceIntroId ? null : saved;
  const candidateName =
    (pitch.sentAt ? pitch.approvedCandidateName : null) ?? context.profile.fullName;

  const blockers: string[] = [];
  if (pitch.checkStatus === 'running')
    blockers.push('A re-check is running. Wait for it to finish.');
  if (pitch.isVoiceIntroIncluded && !voice && !pitch.sentAt) {
    blockers.push('Your voice intro is no longer saved. Record one again or leave it out.');
  }
  if (guardResumeText(held.resume.body, context.profile).length > 0) {
    blockers.push(
      'Your profile changed since this resume was written, and it no longer matches. Edit the tailored resume.',
    );
  }
  const content = {
    subject: held.email.title ?? '',
    body: held.email.body,
    caseStudyTitle: held.case_study.title,
    caseStudyBody: held.case_study.body,
    resumeBody: held.resume.body,
    voiceIntroId: voice?.id ?? null,
  };
  return {
    pitchId,
    roleId: pitch.roleId,
    companyId: pitch.companyId,
    roleTitle: context.role.title,
    companyName: context.role.companyName,
    isRoleOpen: context.role.isOpen,
    isPrivateRole: context.role.isPrivate,
    candidateName,
    sentAt: pitch.sentAt,
    isRolishCopyAgreed:
      pitch.sentAt !== null && pitch.isRolishNoticeShown && pitch.approvedCandidateName !== null,
    shared: {
      noticeDays: pitch.sharedNoticeDays,
      city: pitch.sharedCity,
      isOpenToMove: pitch.isOpenToMove,
    },
    ...content,
    resumeContact: await resumeContactOf(pitch),
    fingerprint: sha256(
      JSON.stringify([
        'v1',
        candidateName,
        content.subject,
        sha256(content.body),
        content.caseStudyTitle,
        sha256(content.caseStudyBody),
        sha256(content.resumeBody),
        content.voiceIntroId,
      ]),
    ),
    blockers,
  };
}
