import { getConfig } from '@/lib/config';
import { loadCompanyStanding } from '@/modules/companies';
import { brokenRules, getEmailRules } from '@/modules/email-rules';
import { creditsLeft } from '@/modules/finder-credits';
import { getVoiceIntro } from '@/modules/profile';
import { approvalHash, type ApprovalContent, type ApprovalRecipient } from './approval';
import { resumeContactOf } from './contact';
import { NO_POSTING_BLOCKER, saysNoPosting } from './direct';
import type { PitchContext } from './context';
import { isExemptUnit } from './context';
import {
  currentVersions,
  findDoNotContact,
  lastDraftAskedAt,
  type ClaimRow,
  type PitchRow,
  type RecipientRow,
  type VersionRow,
} from './queries';
import {
  findCareersInbox,
  findContactsInPosting,
  planRecipients,
  sizeThatDoesNotMatter,
  RECIPIENT_LABELS,
  SIZE_BLOCKER,
  type RecipientPlan,
} from './recipients';
import { guardResumeText, resumeCheckLines } from './resume';
import { DOC_KINDS, type DocKind, type SizeTier } from './schema';
import { selfSentOf } from './self-sent';
import { paragraphsOf, resumeLines, sentencesOf } from './text';
import {
  PITCH_ON_HOLD,
  type ClaimView,
  type ContactHelp,
  type ContactOption,
  type DocumentView,
  type PitchView,
  type PlanView,
  type RecipientView,
  type UnitState,
  type UnitView,
} from './types';

/** Turning stored rows into what the review screen shows and what an approval covers. */

export function toRecipientView(row: RecipientRow): RecipientView {
  return {
    id: row.id,
    type: row.type,
    fullName: row.fullName,
    email: row.email,
    nameSource: row.nameSource,
    emailSource: row.emailSource,
    emailConfidence: row.emailConfidence,
    isEmailVerified: row.isEmailVerified,
    foundReason: row.foundReason,
    emailProvenance: row.emailProvenance,
    foundSourceUrl: row.foundSourceUrl,
  };
}

/** The size on file or as answered, or any size when it changes nothing. Null: ask. */
const tierToPlanWith = (pitch: PitchRow, recipients: RecipientRow[]): SizeTier | null =>
  pitch.sizeTier ?? sizeThatDoesNotMatter(recipients, pitch.isDirect);

export function buildPlan(pitch: PitchRow, recipients: RecipientRow[]): PlanView | null {
  const tier = tierToPlanWith(pitch, recipients);
  if (!tier) return null;
  const plan: RecipientPlan<RecipientView> = planRecipients(
    tier,
    recipients.map(toRecipientView),
    pitch.isDirect,
  );
  return plan;
}

export interface Loaded {
  pitch: PitchRow;
  versions: VersionRow[];
  claims: ClaimRow[];
  recipients: RecipientRow[];
}

function documentView(
  kind: DocKind,
  loaded: Loaded,
  context: PitchContext,
  numbers: Map<number, number>,
): DocumentView | null {
  const version = currentVersions(loaded.versions)[kind];
  if (!version) return null;
  const unchecked = new Set(version.uncheckedSentences);
  const claims = loaded.claims.filter((claim) => claim.documentVersionId === version.id);
  const tracked = kind === 'resume' ? new Set(resumeCheckLines(version.body)) : null;
  const unit = (text: string): UnitView => {
    const isTracked = tracked ? tracked.has(text) : !isExemptUnit(text, context.profile);
    const own = isTracked ? claims.filter((claim) => claim.sentence === text) : [];
    let state: UnitState = 'plain';
    if (isTracked && unchecked.has(text)) state = 'not_checked';
    else if (own.some((claim) => claim.status !== 'supported')) state = 'flagged';
    else if (own.length > 0) state = 'supported';
    return {
      text,
      state,
      claimNumbers: state === 'not_checked' ? [] : own.map((claim) => numbers.get(claim.id) ?? 0),
    };
  };
  const blocks =
    kind === 'resume'
      ? resumeLines(version.body).map((line) => [unit(line)])
      : paragraphsOf(version.body).map((paragraph) => sentencesOf(paragraph).map(unit));
  const titleUnit = version.title ? unit(version.title) : null;
  return {
    kind,
    title: version.title,
    titleState: titleUnit?.state ?? 'plain',
    titleClaimNumbers: titleUnit?.claimNumbers ?? [],
    body: version.body,
    versionNo: version.versionNo,
    author: version.author,
    blocks,
    notCheckedCount:
      blocks.flat().filter((item) => item.state === 'not_checked').length +
      (titleUnit?.state === 'not_checked' ? 1 : 0),
    versions: loaded.versions
      .filter((item) => item.kind === kind)
      .map((item) => ({
        versionNo: item.versionNo,
        author: item.author,
        createdAt: item.createdAt,
        restoredFromVersion: item.restoredFromVersion,
      }))
      .reverse(),
  };
}

const asApprovalRecipient = (recipient: RecipientView): ApprovalRecipient => ({
  type: recipient.type,
  fullName: recipient.fullName,
  email: recipient.email as string,
});

export interface ApprovalState {
  /** Why the pitch cannot be approved, in plain words. Empty: it can. */
  blockers: string[];
  content: ApprovalContent | null;
  plan: PlanView | null;
  voiceIntroId: number | null;
}

/**
 * Exactly what an approval of this pitch would cover right now, and anything that stands
 * in its way. The review screen, the approve action and the later send all use this.
 */
export async function approvalState(loaded: Loaded, context: PitchContext): Promise<ApprovalState> {
  const { pitch } = loaded;
  const blockers: string[] = [];
  const held = currentVersions(loaded.versions);
  const plan = buildPlan(pitch, loaded.recipients);
  const voice = pitch.isVoiceIntroIncluded ? await getVoiceIntro(pitch.userId) : null;

  if (pitch.checkStatus === 'running')
    blockers.push('A re-check is running. Wait for it to finish.');
  if (!context.role.isOpen)
    blockers.push(
      context.role.isPrivate
        ? 'You removed this job from your list. Add it again to go on.'
        : 'This role is no longer listed by the company.',
    );
  if (!held.email || !held.case_study || !held.resume)
    blockers.push('The pitch is not drafted yet.');
  if (pitch.isDirect && held.email && !saysNoPosting(held.email.body))
    blockers.push(NO_POSTING_BLOCKER);
  const tier = tierToPlanWith(pitch, loaded.recipients);
  // With nobody to write to, the first thing is a person, not the company's size.
  if (!tier && loaded.recipients.some((recipient) => recipient.email)) blockers.push(SIZE_BLOCKER);
  else if (!plan?.to) blockers.push('Add someone to send this to, with an address.');
  if (pitch.isVoiceIntroIncluded && !voice) {
    blockers.push('Your voice intro is no longer saved. Record one again or leave it out.');
  }
  if (held.resume && guardResumeText(held.resume.body, context.profile).length > 0) {
    blockers.push(
      'Your profile changed since this resume was written, and it no longer matches. Edit the tailored resume.',
    );
  }
  const planned = plan
    ? [plan.to, plan.cc, ...plan.followUps.map((item) => item.recipient)].filter(
        (item): item is RecipientView => item !== null,
      )
    : [];
  for (const recipient of planned) {
    if (recipient.email && (await findDoNotContact(recipient.email))) {
      blockers.push(
        `${recipient.fullName ?? RECIPIENT_LABELS[recipient.type]} is on the do-not-contact list. Remove them to go on.`,
      );
    }
  }

  const content: ApprovalContent | null =
    held.email && held.case_study && held.resume && tier && plan?.to
      ? {
          subject: held.email.title ?? '',
          body: held.email.body,
          attachments: [
            { kind: 'case_study', title: held.case_study.title, body: held.case_study.body },
            { kind: 'resume', title: null, body: held.resume.body },
          ],
          resumeContact: await resumeContactOf(pitch),
          voiceIntroId: voice?.id ?? null,
          sizeTier: tier,
          to: asApprovalRecipient(plan.to),
          cc: plan.cc ? asApprovalRecipient(plan.cc) : null,
          followUps: plan.followUps.map((item) => ({
            ...asApprovalRecipient(item.recipient),
            afterDays: item.afterDays,
          })),
        }
      : null;
  return { blockers, content, plan, voiceIntroId: voice?.id ?? null };
}

/**
 * The follow-up recipients of a pitch, in order, as they stand now. For a pitch that is
 * being sent or has been sent these are the ones approved with it: nothing about the pitch
 * can change from the moment its send is committed to.
 */
export function plannedFollowUps(
  pitch: PitchRow,
  recipients: RecipientRow[],
): ApprovalContent['followUps'] {
  return (buildPlan(pitch, recipients)?.followUps ?? []).map((item) => ({
    ...asApprovalRecipient(item.recipient),
    afterDays: item.afterDays,
  }));
}

export function currentHash(state: ApprovalState): string | null {
  return state.content ? approvalHash(state.content) : null;
}

/** What the candidate can do when there is no person to send this to. Null: there is one. */
async function contactHelp(loaded: Loaded, context: PitchContext): Promise<ContactHelp | null> {
  const isThere = loaded.recipients.some((item) => item.type !== 'careers_inbox' && item.email);
  if (
    isThere ||
    loaded.pitch.sentAt ||
    loaded.pitch.selfSentOn ||
    loaded.pitch.status === 'drafting'
  )
    return null;
  const { adapters, emailFinderCreditsPerMonth } = getConfig();
  // A named person is the best way, so it is offered first.
  const options: ContactOption[] = [{ kind: 'type_address' }];
  const domain = context.company?.websiteDomain ?? null;
  const printed =
    findContactsInPosting(context.role.descriptionText, domain).find(
      (contact) => contact.type === 'careers_inbox',
    )?.email ??
    findCareersInbox(context.research?.pages.flatMap((page) => page.emails) ?? [], domain);
  if (printed && !(await findDoNotContact(printed))) {
    options.push({ kind: 'careers_inbox', email: printed });
  }
  if (/^https?:\/\//.test(context.role.applyUrl)) {
    options.push({ kind: 'apply_link', url: context.role.applyUrl });
  }
  const email = currentVersions(loaded.versions).email;
  if (email) options.push({ kind: 'copy_text', subject: email.title ?? '', body: email.body });
  const reason =
    adapters.emailFinder === 'off'
      ? 'finder_off'
      : adapters.emailFinder === 'hunter' && (await creditsLeft(emailFinderCreditsPerMonth)) < 1
        ? 'limit_reached'
        : 'nobody_found';
  return { reason, options };
}

export async function buildPitchView(loaded: Loaded, context: PitchContext): Promise<PitchView> {
  const { pitch } = loaded;
  const held = currentVersions(loaded.versions);
  const order = new Map(DOC_KINDS.map((kind, index) => [held[kind]?.id, index]));
  const claims = [...loaded.claims].sort(
    (a, b) =>
      (order.get(a.documentVersionId) ?? 0) - (order.get(b.documentVersionId) ?? 0) || a.id - b.id,
  );
  const kindOf = new Map(DOC_KINDS.map((kind) => [held[kind]?.id, kind]));
  const numbers = new Map(claims.map((claim, index) => [claim.id, index + 1]));

  const email = documentView('email', loaded, context, numbers);
  const caseStudy = documentView('case_study', loaded, context, numbers);
  const resume = documentView('resume', loaded, context, numbers);
  const documents = email && caseStudy && resume ? { email, caseStudy, resume } : null;

  // A claim on a sentence the candidate has since changed is not shown: it no longer applies.
  const live = new Set(
    documents
      ? [email, caseStudy, resume].flatMap((doc) => [
          ...(doc?.title && doc.titleState !== 'not_checked' ? [`${doc.kind}|${doc.title}`] : []),
          ...(doc?.blocks.flat() ?? [])
            .filter((unit) => unit.state !== 'not_checked')
            .map((unit) => `${doc?.kind}|${unit.text}`),
        ])
      : [],
  );
  const claimViews: ClaimView[] = claims
    .filter((claim) => live.has(`${kindOf.get(claim.documentVersionId)}|${claim.sentence}`))
    .map((claim) => ({
      number: numbers.get(claim.id) ?? 0,
      doc: kindOf.get(claim.documentVersionId) ?? 'email',
      sentence: claim.sentence,
      claim: claim.claim,
      status: claim.status,
      sourceKind: claim.sourceKind,
      sourceLabel: claim.sourceLabel,
      sourceUrl: claim.sourceUrl,
      sourceFetchedAt: claim.sourceFetchedAt,
      quote: claim.quote,
    }));

  const voiceIntro = await getVoiceIntro(pitch.userId);
  const state = await approvalState(loaded, context);
  const isOnHold = !(await loadCompanyStanding(pitch.companyId))?.mayBeWrittenTo;
  return {
    id: pitch.id,
    status: pitch.status,
    stage: pitch.stage,
    failure: pitch.failure,
    checkStatus: pitch.checkStatus,
    createdAt: pitch.createdAt,
    draftingSince: (await lastDraftAskedAt(pitch.id)) ?? pitch.createdAt,
    sentAt: pitch.sentAt,
    selfSent: selfSentOf(pitch),
    role: {
      id: context.role.id,
      title: context.role.title,
      isOpen: context.role.isOpen,
      isPrivate: context.role.isPrivate,
      isDirect: context.role.isDirect,
    },
    company: {
      id: pitch.companyId,
      name: context.role.companyName,
      sizeBand: context.company?.facts.sizeBand.value ?? null,
      websiteDomain: context.company?.websiteDomain ?? null,
      isOnHold,
    },
    sizeTier: pitch.sizeTier,
    sizeTierSource: pitch.sizeTierSource,
    documents,
    partDocuments: documents ? undefined : [email, caseStudy, resume].filter((doc) => doc !== null),
    resumeContact: (await resumeContactOf(pitch)).map((item) => item.text),
    claims: claimViews,
    counts: {
      supported: claimViews.filter((claim) => claim.status === 'supported').length,
      flagged: claimViews.filter((claim) => claim.status !== 'supported').length,
      notChecked: documents
        ? email!.notCheckedCount + caseStudy!.notCheckedCount + resume!.notCheckedCount
        : 0,
    },
    brokenRules:
      email && !pitch.sentAt && !pitch.selfSentOn
        ? brokenRules(`${email.title ?? ''}\n${email.body}`, await getEmailRules(pitch.userId))
        : [],
    recipients: loaded.recipients.map(toRecipientView),
    plan: state.plan,
    contactHelp: await contactHelp(loaded, context),
    voice: {
      isAvailable: voiceIntro !== null,
      isIncluded: pitch.isVoiceIntroIncluded,
      durationSeconds: voiceIntro?.durationSeconds ?? null,
    },
    research: context.research
      ? {
          status: context.research.status,
          fetchedAt: context.research.fetchedAt,
          pages: context.research.pages.map((page) => ({ url: page.url, title: page.title })),
        }
      : null,
    approval: {
      approvedAt: pitch.approvedAt,
      voidedAt: pitch.approvalVoidedAt,
      // Not part of `approvalState`: a hold must not cancel an approval the candidate gave.
      blockers: isOnHold ? [PITCH_ON_HOLD, ...state.blockers] : state.blockers,
      fingerprint: currentHash(state),
    },
  };
}
