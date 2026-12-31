/**
 * Pitches: an email, a case study and a tailored resume for one role, in which
 * every factual statement is tied to quoted evidence; the people it would go to; and the
 * candidate's approval of the exact content. Nothing here sends anything.
 * Other modules import from here only.
 */
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { enqueue } from '@/lib/jobs/queue';
import { NOTHING_SHARED, type SharedFacts } from '@/lib/shared-facts';
import { lockCompanyStanding } from '@/modules/companies';
import { getMatchOrScore } from '@/modules/matching';
import { getAllowance, takeOne, wasCounted } from '@/modules/plans';
import { getConfirmedProfile, getVoiceIntro } from '@/modules/profile';
import { getRole } from '@/modules/roles';
import { storedTopicsSchema } from '@/modules/study';
import { approvalHash, type ApprovalContent } from './approval';
import { loadContext } from './context';
import { APPLIED_LOCKED, lockEditablePitch, SELF_SENT_LOCKED, voidApproval } from './documents';
import { regreet } from './greeting';
import { findWorkEmail, foundRecipient, recipientInputSchema } from './people';
import { storedChoices } from './company-people';
import {
  countNamedWithoutAddress,
  countRunsSince,
  currentVersions,
  findDoNotContact,
  findPitchForRole,
  insertPitch,
  insertRun,
  inTransaction,
  isAppliedWith,
  loadPitchesTo,
  listOwnPitches,
  listOwnSentPitches,
  loadClaims,
  loadOwnPitch,
  loadAppliedByRole,
  loadOwnPitchIdsByRole,
  loadPitchedJobs,
  loadRecipients,
  loadVersions,
  lockKey,
  lockOwnPitch,
  mayPitchTo,
  replaceRecipient,
  putFirst,
  retireRecipient,
  setApprovedSlots,
  updatePitch,
  type AppliedElsewhere,
  type PitchRow,
} from './queries';
import { countsAgainstPlan, getWriterChoice, ownAiAtLimit } from './own/writer';
import { dropHeldDraft, loadHeldDraft } from './own/store';
import { lookBackFrom, mailboxOf, notYet, notYetText } from './limits';
import {
  DOC_KINDS,
  SIZE_TIERS,
  type ApprovedSlot,
  type CheckStatus,
  type PitchStage,
  type PitchStatus,
  type SizeTier,
  type Writer,
} from './schema';
import {
  PITCH_GENERATIONS_PER_DAY,
  PITCH_NAME_LOOKUPS_PER_DAY,
  PITCH_CHANGED,
  PITCH_ON_HOLD,
  PITCH_RECHECKS_PER_DAY,
  type OtherPerson,
  type PitchSummary,
  type PitchView,
} from './types';
import type { FoundType } from './finder-rules';
import { tierForSizeBand } from './recipients';
import { approvalState, buildPitchView, buildPlan, plannedFollowUps, type Loaded } from './view';

export { approvalHash, type ApprovalContent, type ApprovalRecipient } from './approval';
export { greetingLine, withGreeting } from './context';
export { getPitchDocuments, type PitchDocuments } from './application';
export {
  APPLIED_LOCKED,
  restoreDocumentVersion,
  saveDocument,
  SELF_SENT_LOCKED,
} from './documents';
export { isAppliedWith } from './queries';
export {
  clearApplied,
  clearSelfSent,
  lockSelfSentStage,
  recordApplied,
  recordSelfSent,
  retirePitch,
  setSelfSentStage,
} from './self-sent';
export { isDoNotContact, isSendableAddress } from './people';
export {
  freeDay,
  isSharedInbox,
  lookBackFrom,
  mailboxOf,
  notYet,
  notYetText,
  SHARED_INBOX_PITCHES_PER_DAY,
  type NotYet,
  type PitchToAddress,
} from './limits';
export { addDoNotContact, forgetPerson } from './removal';
export { findPeopleForRole, isFinderOn, runCompanyPeopleUpkeep } from './company-people';
export { knownRecipients, type KnownRecipient, type RoleToReach } from './known-recipients';
export { preferredTitleIn, typesToFind, type FoundType } from './finder-rules';
export { contactHelpText, contactOptionLabel } from './format';
export {
  fixOwnDraft,
  getOwnBrief,
  getOwnProblems,
  keepTheRest,
  OWN_SAVES_PER_DAY,
  pasteOwnDraft,
  saveOwnDraft,
  type SaveResult,
} from './own/save';
export { whatToFixText } from './own/fix';
export { messageBrief } from './own/message-brief';
export { runPitchPrepare } from './own/prepare';
export { MAX_OWN_CHARS, type OwnProblem } from './own/shape';
export {
  countsAgainstPlan,
  getWriterChoice,
  mayOwnAiStart,
  ownAiAtLimit,
  ownAiNote,
  rolishWritesFor,
  setWriterChoice,
} from './own/writer';
export { writeCheckedParagraphs, type CheckedParagraphs } from './message';
export {
  PitchFailure,
  publicMessage as draftFailureMessage,
  runPitchGeneration,
  runPitchRecheck,
} from './pipeline';
export {
  FOLLOW_UP_GAP_DAYS,
  LARGE_COMPANY_MIN_PEOPLE,
  RECIPIENT_LABELS,
  RECIPIENT_ORDER,
  RECIPIENT_WEEKLY_CAP_DAYS,
  SIZE_TIER_LABELS,
  SMALL_COMPANY_MAX_PEOPLE,
  planRecipients,
  tierForSizeBand,
} from './recipients';
export { guardResumeText, profileSourceText } from './resume';
export { containsQuote } from './text';
export {
  DOC_KINDS,
  PITCH_STATUSES,
  RECIPIENT_TYPES,
  SELF_SENT_WAYS,
  SIZE_TIERS,
  WRITERS,
  type ClaimStatus,
  type DocKind,
  type PitchStage,
  type PitchStatus,
  type RecipientType,
  type SizeTier,
  type Writer,
} from './schema';
export {
  DOC_LABELS,
  DOC_LIMITS,
  PITCH_GENERATIONS_PER_DAY,
  PITCH_NAME_LOOKUPS_PER_DAY,
  PITCH_CHANGED,
  PITCH_ON_HOLD,
  PITCH_RECHECKS_PER_DAY,
  SELF_SENT_LABEL,
  SELF_SENT_NAME,
  SELF_SENT_TEXT,
  type ClaimView,
  type ContactHelp,
  type ContactOption,
  type DocumentView,
  type OtherPerson,
  type PitchSummary,
  type PitchView,
  type PlanView,
  type RecipientView,
  type Applied,
  type SelfSent,
  type SelfSentStage,
  type SelfSentWay,
  type UnitView,
} from './types';

export { isDirectPitch, mayPitchTo } from './queries';

/** Job kinds. The handlers are registered in ./jobs.ts. */
export const PITCH_GENERATE_JOB = 'pitch.generate';
export const PITCH_RECHECK_JOB = 'pitch.recheck';
/** Reads about the company for a candidate whose own AI writes. No AI call. */
export const PITCH_PREPARE_JOB = 'pitch.prepare';
/** Deletes found people who are no longer needed. The worker books it on a timer. */
export const PEOPLE_UPKEEP_JOB = 'pitch.people_upkeep';

const NOT_FOUND = 'That pitch was not found.';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Drafting needs the AI. When it is switched off the screens say so instead of failing. */
export function isPitchDraftingOn(): boolean {
  return getConfig().adapters.llm !== 'off';
}

async function assertUnderDailyLimit(
  tx: Parameters<typeof countRunsSince>[0],
  userId: number,
  kind: 'generate' | 'recheck',
  now: Date,
): Promise<void> {
  // One at a time per person, so two requests at once cannot both slip under the limit.
  await lockKey(tx, `pitch-runs:${userId}`);
  const limit = kind === 'generate' ? PITCH_GENERATIONS_PER_DAY : PITCH_RECHECKS_PER_DAY;
  const used = await countRunsSince(
    tx,
    userId,
    kind === 'generate' ? ['generate', 'prepare'] : [kind],
    new Date(now.getTime() - DAY_MS),
  );
  if (used >= limit) {
    throw errors.rateLimited(
      kind === 'generate'
        ? `You have drafted ${limit} pitches in the last 24 hours, which is the limit. Try again tomorrow.`
        : `You have asked for ${limit} re-checks in the last 24 hours, which is the limit. Try again tomorrow.`,
    );
  }
}

function assertCanWrite(writer: Writer): void {
  if (writer === 'rolish' && !isPitchDraftingOn()) {
    throw errors.conflict('Drafting pitches is switched off right now. Your own AI can write one.');
  }
}

/** What a pitch is called where uses are counted. */
const planReference = (pitchId: number): string => `pitch:${pitchId}`;

/** Can Rolish write a pitch that waits for the person's own AI, by the plan they have? */
export async function mayRolishTakeOver(userId: number, pitchId: number): Promise<boolean> {
  if (!isPitchDraftingOn()) return false;
  const owner = { userId };
  return (
    (await getAllowance(owner, 'pitch')).isAllowed ||
    (await wasCounted(owner, 'pitch', planReference(pitchId)))
  );
}

/** The draft counts against the plan, once for each pitch. By their own AI: `countsAgainstPlan`. */
async function countDraft(
  tx: DbOrTx,
  { id, userId, writer }: Pick<PitchRow, 'id' | 'userId' | 'writer'>,
  now: Date,
): Promise<void> {
  await takeOne(tx, { userId }, 'pitch', planReference(id), {
    now,
    isCounted: (allowance) => countsAgainstPlan(writer, allowance),
    also: ownAiAtLimit,
  });
}

/** Note the work and return how to hand it to the worker once this is all saved. */
async function addWritingRun(
  tx: DbOrTx,
  { id: pitchId, userId, writer }: Pick<PitchRow, 'id' | 'userId' | 'writer'>,
  now: Date,
): Promise<() => Promise<void>> {
  const isOwn = writer === 'own_ai';
  const runId = await insertRun(tx, {
    pitchId,
    userId,
    kind: isOwn ? 'prepare' : 'generate',
    createdAt: now,
  });
  return async () =>
    void (await enqueue(
      isOwn ? PITCH_PREPARE_JOB : PITCH_GENERATE_JOB,
      { pitchId, runId },
      { maxAttempts: 2 },
    ));
}

/**
 * Start a pitch for a role in the caller's matches, or return the one they already have.
 * Drafting happens in the background. The one role that needs no match is the caller's own
 * 'direct' one: the work they would do at a company that has posted nothing.
 */
export async function startPitch(
  userId: number,
  roleId: number,
  options: {
    now?: Date;
    sizeTier?: SizeTier | null;
    /** Left out: what the person chose in their settings. */
    writer?: Writer;
  } = {},
): Promise<{ pitchId: number; created: boolean }> {
  const existing = await findPitchForRole(userId, roleId);
  if (existing && existing.status !== 'applied') return { pitchId: existing.id, created: false };
  const role = await getRole(roleId, userId);
  if (!role || !(role.isDirect || (await getMatchOrScore(userId, roleId))))
    throw errors.notFound('That role is not in your matches.');
  if (!role.isOpen)
    throw errors.conflict('This role is no longer listed, so a pitch cannot be started.');
  if (!(await getConfirmedProfile(userId))) {
    throw errors.validation(
      'Confirm your profile first. A pitch is written only from what you confirmed.',
    );
  }
  const writer = options.writer ?? (await getWriterChoice(userId));
  assertCanWrite(writer);

  const now = options.now ?? new Date();
  const started = await inTransaction(async (tx) => {
    if (!(await lockCompanyStanding(tx, role.companyId))?.mayBeWrittenTo) {
      throw errors.conflict(PITCH_ON_HOLD);
    }
    await assertUnderDailyLimit(tx, userId, 'generate', now);
    const again = await findPitchForRole(userId, roleId, tx);
    if (again && again.status !== 'applied') return { pitchId: again.id, run: null };
    if (again && again.selfSentStage !== 'sent') {
      throw errors.conflict(
        'This application has moved on, so there is no first email to write. Prepare for the interview instead.',
      );
    }
    const pitch = again
      ? await writeAfterApplying(tx, again, writer, options.sizeTier ?? null)
      : await insertPitch(tx, {
          userId,
          roleId,
          companyId: role.companyId,
          isDirect: role.isDirect,
          writer,
          ...(options.sizeTier ? { sizeTier: options.sizeTier, sizeTierSource: 'candidate' } : {}),
        });
    await countDraft(tx, pitch, now);
    const run = await addWritingRun(tx, pitch, now);
    await recordAudit(
      { actorUserId: userId, action: 'pitch.started', subjectType: 'pitch', subjectId: pitch.id },
      tx,
    );
    return { pitchId: pitch.id, run };
  });
  if (started.run === null) return { pitchId: started.pitchId, created: false };
  await started.run();
  return { pitchId: started.pitchId, created: true };
}

/** They applied on another site first. That stays known, and the pitch starts like any other. */
async function writeAfterApplying(
  tx: DbOrTx,
  pitch: PitchRow,
  writer: Writer,
  sizeTier: SizeTier | null,
): Promise<PitchRow> {
  const start = {
    status: 'drafting',
    stage: 'queued',
    writer,
    selfSentOn: null,
    selfSentVia: null,
    selfSentStage: null,
    ...(sizeTier ? { sizeTier, sizeTierSource: 'candidate' as const } : {}),
  } as const;
  await updatePitch(tx, pitch.id, start);
  return { ...pitch, ...start };
}

/**
 * Try drafting again after a failure, or when a document of a finished draft is missing on our
 * side: there is nothing to lose then. Counts towards the daily limit. The candidate may change
 * who writes at the same time.
 */
export async function retryPitch(
  userId: number,
  pitchId: number,
  options: { now?: Date; writer?: Writer } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const run = await inTransaction(async (tx) => {
    const pitch = await lockOwnPitch(tx, userId, pitchId);
    if (!pitch) throw errors.notFound(NOT_FOUND);
    const writer = options.writer ?? pitch.writer;
    assertCanWrite(writer);
    const isMissing =
      pitch.status === 'needs_review' &&
      Object.keys(currentVersions(await loadVersions(pitchId, tx))).length < DOC_KINDS.length;
    if (pitch.status !== 'failed' && !isMissing)
      throw errors.conflict('This pitch does not need another try.');
    if (!(await mayPitchTo(tx, pitchId))) throw errors.conflict(PITCH_ON_HOLD);
    await assertUnderDailyLimit(tx, userId, 'generate', now);
    if (writer !== pitch.writer) await countDraft(tx, { ...pitch, writer }, now);
    await updatePitch(tx, pitchId, {
      status: 'drafting',
      stage: 'queued',
      failure: null,
      writer,
    });
    return addWritingRun(tx, { ...pitch, writer }, now);
  });
  await run();
}

/** The candidate no longer wants to wait for their own AI: Rolish writes this one, as usual. */
export async function letRolishWrite(
  userId: number,
  pitchId: number,
  options: { now?: Date } = {},
): Promise<void> {
  assertCanWrite('rolish');
  const now = options.now ?? new Date();
  const run = await inTransaction(async (tx) => {
    const pitch = await lockOwnPitch(tx, userId, pitchId);
    if (!pitch) throw errors.notFound(NOT_FOUND);
    if (pitch.status !== 'drafting' || pitch.stage !== 'waiting' || pitch.writer !== 'own_ai')
      throw errors.conflict('This pitch is not waiting for your AI.');
    if (!(await mayPitchTo(tx, pitchId))) throw errors.conflict(PITCH_ON_HOLD);
    await assertUnderDailyLimit(tx, userId, 'generate', now);
    const next = { ...pitch, writer: 'rolish' as const };
    await countDraft(tx, next, now);
    await dropHeldDraft(tx, pitchId);
    await updatePitch(tx, pitchId, { writer: 'rolish', stage: 'queued' });
    return addWritingRun(tx, next, now);
  });
  await run();
}

/**
 * Write the pitch again about another of the topics that were weighed. One normal draft: it
 * counts towards the same daily limit. The old words stay as earlier versions. When their own
 * AI writes, the pitch waits for it again.
 */
export async function rewriteAboutTopic(
  userId: number,
  pitchId: number,
  title: unknown,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const run = await inTransaction(async (tx) => {
    const pitch = await lockEditablePitch(tx, userId, pitchId);
    assertCanWrite(pitch.writer);
    const topics = storedTopicsSchema.parse(pitch.studyTopics);
    const at = topics?.weighed.findIndex((topic) => topic.title === title) ?? -1;
    if (!topics || at < 0) throw errors.notFound('That topic was not found.');
    if (at === topics.picked) throw errors.conflict('The case study is already about this topic.');
    if (!(await mayPitchTo(tx, pitchId))) throw errors.conflict(PITCH_ON_HOLD);
    await assertUnderDailyLimit(tx, userId, 'generate', now);
    await voidApproval(tx, pitch, now);
    await updatePitch(tx, pitchId, {
      status: 'drafting',
      stage: 'queued',
      failure: null,
      wantedTopic: topics.weighed[at]?.title ?? null,
    });
    return addWritingRun(tx, pitch, now);
  });
  await run();
}

/** Stop waiting for a second draft and go back to the one that was there. */
export async function keepEarlierDraft(userId: number, pitchId: number): Promise<void> {
  await inTransaction(async (tx) => {
    const pitch = await lockOwnPitch(tx, userId, pitchId);
    if (!pitch) throw errors.notFound(NOT_FOUND);
    const held = currentVersions(await loadVersions(pitchId, tx));
    if (
      pitch.status !== 'drafting' ||
      pitch.stage !== 'waiting' ||
      Object.keys(held).length < DOC_KINDS.length
    ) {
      throw errors.conflict('There is no earlier draft to go back to.');
    }
    await dropHeldDraft(tx, pitchId);
    await updatePitch(tx, pitchId, { status: 'needs_review', stage: 'done', wantedTopic: null });
  });
}

/** Ask for the claims check to be run again on the current text. Counts towards its own daily limit. */
export async function requestRecheck(
  userId: number,
  pitchId: number,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const runId = await inTransaction(async (tx) => {
    const pitch = await lockEditablePitch(tx, userId, pitchId);
    // A pitch by their own AI is checked by rule, with no AI call.
    if (pitch.writer === 'rolish' && !isPitchDraftingOn())
      throw errors.conflict('Checking is switched off right now.');
    await assertUnderDailyLimit(tx, userId, 'recheck', now);
    await updatePitch(tx, pitchId, { checkStatus: 'running' });
    return insertRun(tx, { pitchId, userId, kind: 'recheck', createdAt: now });
  });
  await enqueue(PITCH_RECHECK_JOB, { pitchId, runId }, { maxAttempts: 2 });
}

async function load(pitch: PitchRow): Promise<Loaded> {
  const versions = await loadVersions(pitch.id);
  const held = currentVersions(versions);
  const ids = Object.values(held).map((version) => version.id);
  const [claims, recipients] = await Promise.all([loadClaims(ids), loadRecipients(pitch.id)]);
  return { pitch, versions, claims, recipients };
}

/** One of the caller's own pitches, as the review screen shows it. Null for anyone else's. */
export async function getPitch(userId: number, pitchId: number): Promise<PitchView | null> {
  const pitch = await loadOwnPitch(userId, pitchId);
  if (!pitch) return null;
  const context = await loadContext(pitch);
  if (!context) return null;
  return buildPitchView(await load(pitch), context);
}

/** What the progress display polls: where one of the caller's own pitches has got to. */
export async function getPitchStatus(
  userId: number,
  pitchId: number,
): Promise<{
  status: PitchStatus;
  stage: PitchStage;
  checkStatus: CheckStatus;
  /** When the last refused draft of their own AI came in. */
  heldAt: number | null;
} | null> {
  const pitch = await loadOwnPitch(userId, pitchId);
  if (!pitch) return null;
  const held = pitch.stage === 'waiting' ? await loadHeldDraft(pitchId) : null;
  return {
    status: pitch.status,
    stage: pitch.stage,
    checkStatus: pitch.checkStatus,
    heldAt: held?.updatedAt.getTime() ?? null,
  };
}

export async function listPitches(userId: number): Promise<PitchSummary[]> {
  return listOwnPitches(userId);
}

/** Every pitch of the caller that went out, however many, and any of `alsoIds` that are theirs. */
export async function listSentPitches(
  userId: number,
  alsoIds: number[] = [],
): Promise<PitchSummary[]> {
  return listOwnSentPitches(userId, alsoIds);
}

/** The caller's pitch id for each of these roles, where they have one. */
export async function getPitchIdsForRoles(
  userId: number,
  roleIds: number[],
): Promise<Map<number, number>> {
  return loadOwnPitchIdsByRole(userId, roleIds);
}

/** Which of these jobs the caller applied for on another site, by role. */
export async function getAppliedForRoles(
  userId: number,
  roleIds: number[],
): Promise<Map<number, AppliedElsewhere>> {
  return loadAppliedByRole(userId, roleIds);
}

/** Every job this person has begun a pitch for, also one they discarded. */
export async function listPitchedJobs(
  userId: number,
): Promise<{ roleId: number; companyId: number; title: string }[]> {
  return loadPitchedJobs(userId);
}

/** The candidate says how big the company is. It is never asked: this is theirs to set. */
export async function setSizeTier(userId: number, pitchId: number, tier: unknown): Promise<void> {
  const parsed = z.enum(SIZE_TIERS).safeParse(tier);
  if (!parsed.success) throw errors.validation('Choose one of the three sizes.');
  const now = new Date();
  await inTransaction(async (tx) => {
    const pitch = await lockEditablePitch(tx, userId, pitchId);
    if (pitch.sizeTierSource === 'company') {
      throw errors.conflict('The company’s size is already on file for this pitch.');
    }
    if (pitch.sizeTier === parsed.data) return;
    await updatePitch(tx, pitchId, { sizeTier: parsed.data, sizeTierSource: 'candidate' });
    await regreet(tx, pitchId, { ...pitch, sizeTier: parsed.data }, now);
    await voidApproval(tx, pitch, now);
  });
}

/**
 * After anybody is added, changed or taken off: the size is taken from the company's facts if it
 * was not known when the pitch was written, the greeting follows, and an approval is off.
 */
async function peopleChanged(tx: DbOrTx, pitch: PitchRow, now: Date): Promise<void> {
  let { sizeTier } = pitch;
  if (!sizeTier) {
    sizeTier = tierForSizeBand((await loadContext(pitch))?.company?.facts.sizeBand.value ?? null);
    if (sizeTier) await updatePitch(tx, pitch.id, { sizeTier, sizeTierSource: 'company' });
  }
  await regreet(tx, pitch.id, { ...pitch, sizeTier }, now);
  await voidApproval(tx, pitch, now);
  await updatePitch(tx, pitch.id, {});
}

/** The candidate wants the first email to go to this person; whoever was first gets the copy. */
export async function putRecipientFirst(
  userId: number,
  pitchId: number,
  recipientId: unknown,
): Promise<void> {
  const id = z.number().int().positive().max(2_147_483_647).safeParse(recipientId);
  if (!id.success) throw errors.notFound('That recipient was not found.');
  const now = new Date();
  await inTransaction(async (tx) => {
    const pitch = await lockEditablePitch(tx, userId, pitchId);
    const { to, cc, followUps } = buildPlan(pitch, await loadRecipients(pitchId, tx));
    if (to?.id === id.data) return;
    if (![cc, ...followUps.map((item) => item.recipient)].some((one) => one?.id === id.data)) {
      throw errors.notFound('That recipient was not found.');
    }
    await putFirst(tx, pitchId, id.data, now);
    await peopleChanged(tx, pitch, now);
  });
}

/**
 * The candidate names a person. With no address given, the email finder is asked; what it
 * returns is labelled as found and not verified. Returns whether an address is now held.
 */
export async function addRecipient(
  userId: number,
  pitchId: number,
  input: unknown,
): Promise<{ hasEmail: boolean }> {
  const parsed = recipientInputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw errors.validation(
      issue?.path[0] === 'email'
        ? 'Enter a full email address, or leave it empty.'
        : issue?.path[0] === 'type'
          ? 'Choose hiring manager, recruiter or founder.'
          : (issue?.message ?? 'Check what you entered.'),
    );
  }
  const own = await loadOwnPitch(userId, pitchId);
  if (!own) throw errors.notFound(NOT_FOUND);
  const { type, fullName } = parsed.data;
  let found: Awaited<ReturnType<typeof findWorkEmail>> = null;
  if (parsed.data.email) {
    found = {
      email: parsed.data.email,
      emailSource: 'candidate',
      emailConfidence: null,
      isEmailVerified: false,
    };
  } else {
    // Each name may cost a paid search from the credits everybody shares.
    const asked = await countNamedWithoutAddress(userId, new Date(Date.now() - DAY_MS));
    const context = asked < PITCH_NAME_LOOKUPS_PER_DAY ? await loadContext(own) : null;
    found = await findWorkEmail(fullName, context?.company ?? null);
  }
  if (found?.email && (await findDoNotContact(found.email))) {
    throw errors.conflict(
      'That address is on the do-not-contact list, so Rolish will not write to it. Choose someone else.',
    );
  }
  const now = new Date();
  await inTransaction(async (tx) => {
    const pitch = await lockEditablePitch(tx, userId, pitchId);
    await replaceRecipient(
      tx,
      pitchId,
      {
        type,
        fullName,
        nameSource: 'candidate',
        email: found?.email ?? null,
        emailSource: found?.emailSource ?? null,
        emailConfidence: found?.emailConfidence ?? null,
        isEmailVerified: found?.isEmailVerified ?? false,
        emailProvenance: found?.emailProvenance ?? null,
        foundSourceUrl: found?.foundSourceUrl ?? null,
      },
      now,
    );
    await peopleChanged(tx, pitch, now);
  });
  return { hasEmail: Boolean(found?.email) };
}

export const FOUND_TYPES = ['hiring_manager', 'recruiter', 'founder'] as const;

async function otherChoices(pitch: PitchRow, type: FoundType) {
  const context = await loadContext(pitch);
  if (!context?.company) return [];
  const recipients = await loadRecipients(pitch.id);
  return storedChoices({
    type,
    role: context.role,
    company: context.company,
    tier: pitch.sizeTier,
    taken: recipients.flatMap((recipient) => recipient.email ?? []),
  });
}

/**
 * Up to two other people for one place on the caller's own pitch, for "someone else". Only
 * from what was found already, so asking costs nothing.
 */
export async function listOtherPeople(
  userId: number,
  pitchId: number,
  type: FoundType,
): Promise<OtherPerson[]> {
  const pitch = await loadOwnPitch(userId, pitchId);
  if (!pitch) throw errors.notFound(NOT_FOUND);
  return (await otherChoices(pitch, type)).map(({ person, reason }) => ({
    personId: person.id,
    fullName: person.fullName,
    position: person.position,
    reason,
  }));
}

/** Put one of the people from `listOtherPeople` in that place. Cancels the approval. */
export async function chooseOtherPerson(
  userId: number,
  pitchId: number,
  input: unknown,
): Promise<void> {
  const parsed = z
    .object({ type: z.enum(FOUND_TYPES), personId: z.number().int().positive() })
    .safeParse(input);
  if (!parsed.success) throw errors.validation('Choose one of the people shown.');
  const { type, personId } = parsed.data;
  const own = await loadOwnPitch(userId, pitchId);
  if (!own) throw errors.notFound(NOT_FOUND);
  const choice = (await otherChoices(own, type)).find(({ person }) => person.id === personId);
  if (!choice) throw errors.notFound('That person can no longer be chosen.');
  const now = new Date();
  await inTransaction(async (tx) => {
    const pitch = await lockEditablePitch(tx, userId, pitchId);
    await replaceRecipient(tx, pitchId, foundRecipient(type, choice), now);
    await peopleChanged(tx, pitch, now);
  });
}

export async function removeRecipient(
  userId: number,
  pitchId: number,
  recipientId: unknown,
): Promise<void> {
  const id = z.number().int().positive().max(2_147_483_647).safeParse(recipientId);
  if (!id.success) throw errors.notFound('That recipient was not found.');
  const now = new Date();
  await inTransaction(async (tx) => {
    const pitch = await lockEditablePitch(tx, userId, pitchId);
    if (!(await retireRecipient(tx, pitchId, id.data, now))) {
      throw errors.notFound('That recipient was not found.');
    }
    await peopleChanged(tx, pitch, now);
  });
}

/** Include or leave out the candidate's saved voice intro. It is only referenced, never published here. */
export async function setVoiceIntroIncluded(
  userId: number,
  pitchId: number,
  include: unknown,
): Promise<void> {
  const parsed = z.boolean().safeParse(include);
  if (!parsed.success)
    throw errors.validation('Choose to include the voice intro or leave it out.');
  if (parsed.data && !(await getVoiceIntro(userId))) {
    throw errors.validation(
      'You have not saved a voice intro yet. Record one on your profile first.',
    );
  }
  const now = new Date();
  await inTransaction(async (tx) => {
    const pitch = await lockEditablePitch(tx, userId, pitchId);
    if (pitch.isVoiceIntroIncluded === parsed.data) return;
    await updatePitch(tx, pitchId, { isVoiceIntroIncluded: parsed.data });
    await voidApproval(tx, pitch, now);
  });
}

/**
 * Approve exactly what the pitch holds now: subject, body, attachments, recipients. The
 * fingerprint of that content is stored; any later change voids the approval. Checked
 * here, before anything is recorded: the do-not-contact list, and that neither the main
 * recipient nor the copy has had as many new pitches through Rolish as one address may (`notYet`).
 */
export async function approvePitch(
  userId: number,
  pitchId: number,
  options: {
    now?: Date;
    /** The fingerprint of what was on the screen. Anything else is not approved. */
    seen?: string;
  } = {},
): Promise<{ approvedAt: Date; hash: string }> {
  const now = options.now ?? new Date();
  const assertSeen = (hash: string) => {
    if (options.seen !== undefined && options.seen !== hash) throw errors.conflict(PITCH_CHANGED);
  };
  return inTransaction(async (tx) => {
    const pitch = await lockOwnPitch(tx, userId, pitchId);
    if (!pitch) throw errors.notFound(NOT_FOUND);
    if (pitch.selfSentOn) throw errors.conflict(SELF_SENT_LOCKED);
    if (await isAppliedWith(pitchId, tx)) throw errors.conflict(APPLIED_LOCKED);
    if (pitch.status === 'approved' && pitch.approvedAt && pitch.approvedHash) {
      assertSeen(pitch.approvedHash);
      return { approvedAt: pitch.approvedAt, hash: pitch.approvedHash };
    }
    if (pitch.status !== 'needs_review')
      throw errors.conflict('This pitch is not ready to approve.');
    if (!(await mayPitchTo(tx, pitchId))) throw errors.conflict(PITCH_ON_HOLD);
    const context = await loadContext(pitch);
    if (!context) throw errors.conflict('This role or your profile is no longer available.');
    const versions = await loadVersions(pitchId, tx);
    const recipients = await loadRecipients(pitchId, tx);
    const state = await approvalState({ pitch, versions, claims: [], recipients }, context);
    if (state.blockers.length > 0 || !state.content || !state.plan?.to) {
      throw errors.conflict(state.blockers[0] ?? 'This pitch is not ready to approve.');
    }
    const hash = approvalHash(state.content);
    assertSeen(hash);

    const first = [state.plan.to, state.plan.cc].filter((item) => item !== null);
    // Locks are taken in a fixed order so two approvals cannot wait on each other.
    for (const mailbox of [
      ...new Set(first.map((item) => mailboxOf(item.email as string))),
    ].sort()) {
      await lockKey(tx, `pitch-recipient:${mailbox}`);
      const lately = await loadPitchesTo(tx, mailbox, lookBackFrom(now), pitchId);
      const wait = notYet(mailbox, lately, userId, now);
      if (wait) throw errors.conflict(notYetText(wait));
    }

    const slots: { recipientId: number; slot: ApprovedSlot }[] = [
      { recipientId: state.plan.to.id, slot: 'to' },
      ...(state.plan.cc ? [{ recipientId: state.plan.cc.id, slot: 'cc' as const }] : []),
      ...state.plan.followUps.map((item) => ({
        recipientId: item.recipient.id,
        slot: 'follow_up' as const,
      })),
    ];
    await setApprovedSlots(tx, pitchId, slots, now);
    await updatePitch(tx, pitchId, {
      status: 'approved',
      approvedAt: now,
      approvedHash: hash,
      // What the hash stands for can change afterwards; these three say what it was.
      approvedCandidateName: context.profile.fullName.slice(0, 120),
      approvedVoiceIntroId: state.content.voiceIntroId,
      approvedContact: state.content.resumeContact,
      approvalVoidedAt: null,
    });
    await recordAudit(
      {
        actorUserId: userId,
        action: 'pitch.approved',
        subjectType: 'pitch',
        subjectId: pitchId,
        detail: { fingerprint: hash.slice(0, 12), recipients: slots.length },
      },
      tx,
    );
    return { approvedAt: now, hash };
  });
}

/**
 * The candidate presses Send. Keeps whether the screen said the pitch would also appear
 * for the company's hiring team on Rolish: without that, it never does. With it goes what they
 * ticked to share with that team. Must run in the sender's transaction.
 */
export async function recordRolishNotice(
  userId: number,
  pitchId: number,
  isShown: boolean,
  tx: DbOrTx,
  shared: SharedFacts = NOTHING_SHARED,
): Promise<void> {
  const pitch = await lockOwnPitch(tx, userId, pitchId);
  if (!pitch || pitch.sentAt || pitch.sendLockedAt) return;
  const { noticeDays, city, isOpenToMove } = isShown ? shared : NOTHING_SHARED;
  await updatePitch(tx, pitchId, {
    isRolishNoticeShown: isShown,
    sharedNoticeDays: noticeDays,
    sharedCity: city,
    isOpenToMove,
  });
}

/**
 * Hold one of the caller's approved pitches still while its first email is handed to the
 * mailbox: from here until the send ends, the pitch cannot be edited and its approval
 * cannot be cancelled. Must run in the sender's transaction, which commits before the
 * mailbox is called.
 */
export async function lockPitchForSend(
  userId: number,
  pitchId: number,
  at: Date,
  tx: DbOrTx,
): Promise<void> {
  const pitch = await lockOwnPitch(tx, userId, pitchId);
  if (!pitch) throw errors.notFound(NOT_FOUND);
  if (pitch.sentAt || pitch.sendLockedAt) return;
  if (pitch.selfSentOn) throw errors.conflict(SELF_SENT_LOCKED);
  if (await isAppliedWith(pitchId, tx)) throw errors.conflict(APPLIED_LOCKED);
  if (pitch.status !== 'approved') throw errors.conflict('Only an approved pitch can be sent.');
  await updatePitch(tx, pitchId, { sendLockedAt: at });
}

/**
 * Who the follow-ups of a pitch go to, in order, once its first email is with the mailbox
 * or has gone. Empty for a pitch that is neither: its recipients may still change.
 */
export async function getApprovedFollowUps(
  userId: number,
  pitchId: number,
  tx: DbOrTx,
): Promise<ApprovalContent['followUps']> {
  const pitch = await lockOwnPitch(tx, userId, pitchId);
  if (!pitch || (!pitch.sentAt && !pitch.sendLockedAt)) return [];
  return plannedFollowUps(pitch, await loadRecipients(pitchId, tx));
}

/** The mailbox did not take the email: the pitch can be changed again. */
export async function releasePitchSendLock(
  userId: number,
  pitchId: number,
  tx: DbOrTx,
): Promise<void> {
  const pitch = await lockOwnPitch(tx, userId, pitchId);
  if (pitch?.sendLockedAt) await updatePitch(tx, pitchId, { sendLockedAt: null });
}

/**
 * Record that the first email of one of the caller's approved pitches has gone out. From
 * then on the pitch cannot be edited and its approval stands. Safe to call again: the
 * first time is kept. Pass `tx` to do it inside the sender's transaction.
 */
export async function markPitchSent(
  userId: number,
  pitchId: number,
  at: Date,
  tx?: DbOrTx,
): Promise<void> {
  const work = async (inner: DbOrTx) => {
    const pitch = await lockOwnPitch(inner, userId, pitchId);
    if (!pitch) throw errors.notFound(NOT_FOUND);
    if (pitch.sentAt) return;
    if (pitch.status !== 'approved') {
      throw errors.conflict('Only an approved pitch can be sent.');
    }
    await updatePitch(inner, pitchId, { sentAt: at, sendLockedAt: null });
    await recordAudit(
      { actorUserId: userId, action: 'pitch.sent', subjectType: 'pitch', subjectId: pitchId },
      inner,
    );
  };
  return tx ? work(tx) : inTransaction(work);
}

export interface ApprovedPitch {
  pitchId: number;
  approvedAt: Date;
  hash: string;
  /** The name it was approved with. */
  candidateName: string;
  content: ApprovalContent;
}

/**
 * The approved content of one of the caller's pitches, for sending (Phase 4). Returns it
 * only if what is stored now still has the approved fingerprint. If anything differs
 * (a re-recorded voice intro, a changed recipient), the approval is voided and null comes back.
 */
export async function getApprovedPitch(
  userId: number,
  pitchId: number,
  tx?: DbOrTx,
): Promise<ApprovedPitch | null> {
  const work = async (inner: DbOrTx) => {
    const pitch = await lockOwnPitch(inner, userId, pitchId);
    if (!pitch || pitch.status !== 'approved' || !pitch.approvedAt || !pitch.approvedHash)
      return null;
    const context = await loadContext(pitch);
    const state = context
      ? await approvalState(
          {
            pitch,
            versions: await loadVersions(pitchId, inner),
            claims: [],
            recipients: await loadRecipients(pitchId, inner),
          },
          context,
        )
      : null;
    if (
      !context ||
      !state?.content ||
      state.blockers.length > 0 ||
      approvalHash(state.content) !== pitch.approvedHash
    ) {
      await voidApproval(inner, pitch, new Date());
      return null;
    }
    return {
      pitchId,
      approvedAt: pitch.approvedAt,
      hash: pitch.approvedHash,
      candidateName: pitch.approvedCandidateName ?? context.profile.fullName,
      content: state.content,
    };
  };
  // Inside the sender's transaction the pitch stays locked until that transaction ends.
  return tx ? work(tx) : inTransaction(work);
}
