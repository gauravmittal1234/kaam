import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { loadContext, recordNames, trackedUnits } from './context';
import {
  clearApprovedSlots,
  currentVersions,
  insertClaims,
  insertVersion,
  isAppliedWith,
  inTransaction,
  loadClaims,
  loadVersions,
  lockOwnPitch,
  updatePitch,
  type PitchRow,
  type VersionRow,
} from './queries';
import { guardResumeText } from './resume';
import { isPlainAsk } from './screen';
import { DOC_KINDS, type DocKind } from './schema';
import { savedStudy } from './study';
import { DOC_LIMITS } from './types';

/**
 * The candidate's own edits. Every save is a new version; nothing is overwritten.
 * A sentence that was not in the checked text before is "not checked" until the candidate
 * asks for a re-check. Any change to an approved pitch voids the approval.
 */

const NOT_FOUND = 'That pitch was not found.';
export const SELF_SENT_LOCKED =
  'You marked this pitch as sent by you, so it is kept as it was. Undo that first.';
export const APPLIED_LOCKED =
  'You applied with this pitch through Rolish, so it is kept as it was.';

/** An approved pitch that changes is no longer approved. Call inside the change's transaction. */
export async function voidApproval(tx: DbOrTx, pitch: PitchRow, now: Date): Promise<void> {
  if (pitch.status !== 'approved') return;
  // What has gone out was approved, and stays so: there is nothing left to approve again.
  if (pitch.sentAt || pitch.selfSentOn) return;
  // Its email is with the mailbox right now: what was approved is what is going.
  if (pitch.sendLockedAt) return;
  await updatePitch(tx, pitch.id, {
    status: 'needs_review',
    approvedAt: null,
    approvedHash: null,
    approvedCandidateName: null,
    approvedVoiceIntroId: null,
    approvedContact: null,
    approvalVoidedAt: now,
  });
  await clearApprovedSlots(tx, pitch.id, now);
  await recordAudit(
    {
      actorUserId: pitch.userId,
      action: 'pitch.approval_voided',
      subjectType: 'pitch',
      subjectId: pitch.id,
    },
    tx,
  );
}

/** The pitch, locked, if it is the caller's and can be changed now. */
export async function lockEditablePitch(
  tx: DbOrTx,
  userId: number,
  pitchId: number,
): Promise<PitchRow> {
  const pitch = await lockOwnPitch(tx, userId, pitchId);
  if (!pitch) throw errors.notFound(NOT_FOUND);
  if (pitch.sentAt) {
    throw errors.conflict('This pitch has been sent, so it can no longer be changed.');
  }
  if (pitch.sendLockedAt) {
    throw errors.conflict('This pitch is being sent right now, so it cannot be changed.');
  }
  if (pitch.selfSentOn) throw errors.conflict(SELF_SENT_LOCKED);
  if (await isAppliedWith(pitchId, tx)) throw errors.conflict(APPLIED_LOCKED);
  if (pitch.status !== 'needs_review' && pitch.status !== 'approved') {
    throw errors.conflict('This pitch is not ready to be changed yet.');
  }
  if (pitch.checkStatus === 'running') {
    throw errors.conflict('A re-check is running. Wait for it to finish, then make your change.');
  }
  return pitch;
}

const normalise = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    // Control characters other than the line break have no place in a document.
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const documentInput = (kind: DocKind) =>
  z.object({
    /** The version on the screen when the edit was begun. */
    fromVersion: z.number().int().positive().optional(),
    title:
      kind === 'resume'
        ? z
            .null()
            .optional()
            .transform(() => null)
        : z
            .string()
            .transform((value) => value.replace(/\s+/g, ' ').trim())
            .pipe(
              z
                .string()
                .min(
                  1,
                  kind === 'email' ? 'The email needs a subject.' : 'The case study needs a title.',
                )
                .max(DOC_LIMITS.title, `Keep it under ${DOC_LIMITS.title} characters.`),
            ),
    body: z
      .string()
      .transform(normalise)
      .pipe(
        z
          .string()
          .min(1, 'This cannot be empty.')
          .max(DOC_LIMITS[kind], `This is too long (at most ${DOC_LIMITS[kind]} characters).`),
      ),
  });

async function addVersion(
  tx: DbOrTx,
  pitch: PitchRow,
  kind: DocKind,
  previous: VersionRow,
  next: { title: string | null; body: string; restoredFromVersion: number | null },
  /** The version whose check results carry over to unchanged sentences. */
  basis: VersionRow,
  now: Date,
): Promise<boolean> {
  const context = await loadContext(pitch);
  if (!context) throw errors.conflict('This role or your profile is no longer available.');
  const basisClaims = await loadClaims([basis.id], tx);
  const isStudy = kind === 'case_study' && next.restoredFromVersion === null;
  const body = isStudy ? savedStudy(next.body, context.role, basisClaims) : next.body;
  if (body === previous.body && next.title === previous.title) return false;
  if (kind === 'resume') {
    const [problem] = guardResumeText(next.body, context.profile);
    if (problem) {
      throw errors.validation(
        `${problem.reason} The line is: “${problem.line.slice(0, 120)}”. A tailored resume can re-order and re-word your profile, not add to it. To add something, edit your profile first.`,
      );
    }
  }
  const before = trackedUnits(kind, basis, context.profile);
  const checked = new Set(before.filter((unit) => !basis.uncheckedSentences.includes(unit)));
  const after = trackedUnits(kind, { title: next.title, body }, context.profile);
  const names = recordNames(context.profile);
  // "Could we speak?" states nothing, so there is nothing in it to check.
  const isOpen = (unit: string) =>
    !checked.has(unit) && !(kind !== 'resume' && isPlainAsk(unit, names));
  const versionId = await insertVersion(tx, {
    pitchId: pitch.id,
    kind,
    versionNo: previous.versionNo + 1,
    author: 'candidate',
    restoredFromVersion: next.restoredFromVersion,
    title: next.title,
    body,
    uncheckedSentences: [...new Set(after.filter(isOpen))],
    checkedAt: basis.checkedAt,
    createdAt: now,
  });
  const kept = basisClaims.filter(
    (claim) => checked.has(claim.sentence) && after.includes(claim.sentence),
  );
  await insertClaims(tx, pitch.id, versionId, kept, now);
  await voidApproval(tx, pitch, now);
  await updatePitch(tx, pitch.id, { failure: null });
  return true;
}

/** Save the candidate's edit of one document as a new version. */
export async function saveDocument(
  userId: number,
  pitchId: number,
  kind: unknown,
  input: unknown,
  options: { now?: Date } = {},
): Promise<{
  changed: boolean;
  /** Nothing was saved: there is a newer version than the one these words were begun from. */
  isBehind?: boolean;
}> {
  const parsedKind = z.enum(DOC_KINDS).safeParse(kind);
  if (!parsedKind.success)
    throw errors.validation('Choose the email, the case study or the resume.');
  const parsed = documentInput(parsedKind.data).safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check what you entered.');
  }
  const now = options.now ?? new Date();
  return inTransaction(async (tx) => {
    const pitch = await lockEditablePitch(tx, userId, pitchId);
    const current = currentVersions(await loadVersions(pitchId, tx))[parsedKind.data];
    if (!current) throw errors.conflict('This pitch is not ready to be changed yet.');
    if (current.title === parsed.data.title && current.body === parsed.data.body) {
      return { changed: false };
    }
    const { fromVersion, ...words } = parsed.data;
    if (fromVersion !== undefined && fromVersion !== current.versionNo) {
      return { changed: false, isBehind: true };
    }
    const changed = await addVersion(
      tx,
      pitch,
      parsedKind.data,
      current,
      { ...words, restoredFromVersion: null },
      current,
      now,
    );
    return { changed };
  });
}

/** Bring back an earlier version of a document, as a new version. Its check results come with it. */
export async function restoreDocumentVersion(
  userId: number,
  pitchId: number,
  kind: unknown,
  versionNo: unknown,
  options: { now?: Date } = {},
): Promise<{ changed: boolean }> {
  const parsedKind = z.enum(DOC_KINDS).safeParse(kind);
  const parsedNo = z.number().int().min(1).max(32_000).safeParse(versionNo);
  if (!parsedKind.success || !parsedNo.success)
    throw errors.notFound('That version was not found.');
  const now = options.now ?? new Date();
  return inTransaction(async (tx) => {
    const pitch = await lockEditablePitch(tx, userId, pitchId);
    const versions = (await loadVersions(pitchId, tx)).filter(
      (version) => version.kind === parsedKind.data,
    );
    const current = versions.at(-1);
    const wanted = versions.find((version) => version.versionNo === parsedNo.data);
    if (!current || !wanted) throw errors.notFound('That version was not found.');
    if (wanted.id === current.id) return { changed: false };
    await addVersion(
      tx,
      pitch,
      parsedKind.data,
      current,
      { title: wanted.title, body: wanted.body, restoredFromVersion: wanted.versionNo },
      wanted,
      now,
    );
    return { changed: true };
  });
}
