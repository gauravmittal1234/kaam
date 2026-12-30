import { errors } from '@/lib/errors';
import { knownName } from './names';
import { brokenRules, getEmailRules } from '@/modules/email-rules';
import {
  getOwnApplicationForPitch,
  listOwnApplications,
  type OwnApplication,
} from '@/modules/hiring';
import { getWriterChoice, listPitches, type PitchSummary } from '@/modules/pitch';
import type { ApplicationChoice } from './application-choice';
import { channelMessage } from './page';
import {
  countDraftsToApprove,
  countUnreadReplies,
  eventSummaries,
  isUnseen,
  dismissAnswers,
  listEvents,
  listMessages,
  listOwnMessages,
  listOwnOutreach,
  listOwnReplies,
  listReplies,
  loadOwnOutreach,
  markRepliesSeen,
  type MessageRow,
  type OutreachRow,
  type ReplyRow,
} from './queries';
import { withoutSlips } from './slips';
import { staleName } from './bounce';
import { openReplyDraft } from './drafts';
import { messageHash } from './hash';
import { inThread, isSecondEmail } from './second-email';
import { pageUrl } from './send';
import { stageToGoBackTo } from './stage-back';
import {
  evidenceSchema,
  DELETED_REPLY,
  isInDoubt,
  isEnded,
  isRealReply,
  PENDING_STATUSES,
  TRACKER_STAGES,
  type Attention,
  type Conversation,
  type ConversationEntry,
  type ConversationSummary,
  type HeardBy,
  type Funnel,
  type MessageView,
  type ReplyView,
  type TeamSide,
  type TrackerItem,
  type TrackerList,
  type TrackerPitch,
  type TrackerStage,
  stageName,
  UNREADABLE_REPLY,
  STAGE_LABEL,
} from './types';
import { splitQuoted } from './quoted';

/** What the tracker, the funnel and the messages screens read. Everything is the caller's own. */

/** Where the hiring team has moved an application, in the tracker's own stages. */
const STAGE_OF_APPLICATION: Record<NonNullable<OwnApplication['stage']>, TrackerStage> = {
  // Their answer, as much as a reply is.
  shortlisted: 'replied',
  interview: 'interview',
  offer: 'offer',
  hired: 'offer',
  not_moving_forward: 'not_a_fit',
};

/** Where the hiring team on Rolish has it. Null: they have said nothing yet. */
export function teamStageOf(team: OwnApplication | null | undefined): TrackerStage | null {
  if (!team) return null;
  if (team.stage) return STAGE_OF_APPLICATION[team.stage];
  // Only a message of theirs opens the thread, so any message means that they wrote.
  return team.messageCount > 0 ? 'replied' : null;
}

/** For an email that went and is also with a hiring team: one stage out of the two. */
function furtherOf(own: TrackerStage, theirs: TrackerStage | null): TrackerStage {
  // How the candidate ended it stands, and so does the team's no.
  if (theirs === null || isEnded(own)) return own;
  if (isEnded(theirs)) return theirs;
  return TRACKER_STAGES.indexOf(theirs) > TRACKER_STAGES.indexOf(own) ? theirs : own;
}

function stageOf(
  pitch: PitchSummary,
  outreach: OutreachRow | undefined,
  team: OwnApplication | null | undefined,
): TrackerStage {
  if (pitch.sentAt && outreach) return furtherOf(outreach.stage, teamStageOf(team));
  // Applied through Rolish: the hiring team has it, though no email went out.
  if (team) return teamStageOf(team) ?? 'sent';
  // Sent by the candidate, who also says how it went on.
  if (pitch.selfSent) return pitch.selfSent.stage;
  return pitch.status === 'approved' ? 'approved' : 'drafted';
}

const teamSide = (team: OwnApplication | null | undefined): TeamSide | null =>
  team
    ? {
        applicationId: team.applicationId,
        stage: team.stage,
        reached: teamStageOf(team),
        shortlistedAt: team.shortlistedAt,
        hasWritten: team.messageCount > 0,
      }
    : null;

/** When they applied through Rolish itself, with no email. */
const appliedAtOf = (team: OwnApplication | null | undefined): Date | null =>
  team?.source === 'kaam_apply' ? team.receivedAt : null;

function messageView(
  row: MessageRow,
  now = new Date(),
  rules: string[] = [],
  others: MessageRow[] = [],
): MessageView {
  const first = others.find((other) => other.kind === 'first');
  const lost = others.find((other) => other.id === row.replacesMessageId);
  return {
    id: row.id,
    kind: row.kind,
    step: row.step,
    // "Waiting to be sent" and "with the mailbox" are one thing to the candidate: sending.
    status: row.status === 'sending' ? 'queued' : row.status,
    dueAt: row.dueAt,
    recipientType: row.recipientType,
    toName: row.toName,
    toEmail: row.toEmail,
    ccEmail: row.ccEmail,
    subject: row.subject,
    body: row.body,
    fingerprint: messageHash(row),
    evidence: evidenceSchema.parse(row.evidence),
    brokenRules:
      row.kind !== 'first' && PENDING_STATUSES.includes(row.status)
        ? brokenRules(`${row.subject ?? ''}\n${row.body ?? ''}`, rules)
        : [],
    isEdited: row.isEdited,
    ...(lost
      ? {
          replaces: {
            name: lost.toName ?? lost.toEmail,
            staleName: staleName(row.body, lost.toName, row.toName),
            carriesFiles: row.carriesFiles,
          },
        }
      : {}),
    ...(isSecondEmail(row, first) ? { again: { subject: inThread(first?.subject ?? null) } } : {}),
    draftFailure: row.draftFailure,
    approvedAt: row.approvedAt,
    sentAt: row.sentAt,
    hasBounced: row.bouncedAt !== null,
    failure: row.failure,
    isInDoubt: isInDoubt(row, now),
    isSettled: row.settledAt !== null && row.providerThreadId === null,
    cancelReason: row.cancelReason,
    attachments: row.kind === 'first' || row.carriesFiles ? ['Case study', 'Resume'] : [],
  };
}

/** What the candidate is shown as the text of a reply. */
const readable = (row: ReplyRow) =>
  row.bodyDeletedAt
    ? DELETED_REPLY
    : row.body.trim() === ''
      ? UNREADABLE_REPLY
      : splitQuoted(row.body).own;

const replyView = (row: ReplyRow, emails: MessageRow[]): ReplyView => ({
  id: row.id,
  fromAddress: row.fromAddress,
  fromName: knownName(row.fromAddress, row.fromName, emails),
  receivedAt: row.receivedAt,
  body: readable(row),
  quoted: row.bodyDeletedAt ? null : splitQuoted(row.body).quoted,
  category: row.category,
  categorySource: row.categorySource,
  isUnread: row.seenAt === null && isRealReply(row.category),
  isDeleted: row.bodyDeletedAt !== null,
});

/** Who says it was answered, when no reply to the email does. */
function heardBy(
  stage: TrackerStage,
  replyCount: number,
  team: OwnApplication | null | undefined,
): HeardBy {
  if (replyCount > 0 || !['replied', 'interview', 'offer'].includes(stage)) return null;
  return teamStageOf(team) === stage ? 'team' : 'outside';
}

/** Who wrote last on a pitch somebody replied to, and whether that waits for the candidate. */
function turnOf(
  stage: TrackerStage,
  messages: MessageRow[],
  replies: ReplyRow[],
): { lastWriter: 'them' | 'you' | null; needsAnswer: boolean } {
  const last = replies.filter((row) => isRealReply(row.category)).at(-1);
  if (!last) return { lastWriter: null, needsAnswer: false };
  const isAfter = (at: Date | null) => at !== null && at > last.receivedAt;
  // A follow-up to somebody else is not an answer to the person who wrote.
  const answers = messages.filter((row) => row.kind === 'reply');
  const isAnswered = answers.some((row) => row.status === 'sent' && isAfter(row.sentAt));
  const isOnItsWay = answers.some((row) => row.status === 'queued' || row.status === 'sending');
  return {
    lastWriter: isAnswered ? 'you' : 'them',
    needsAnswer:
      !isAnswered &&
      !isOnItsWay &&
      last.answerDismissedAt === null &&
      // Its text and address are gone: it can only be answered from their own mailbox.
      last.bodyDeletedAt === null &&
      !isEnded(stage),
  };
}

function groupBy<T extends { pitchId: number }>(rows: T[]): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const row of rows) map.set(row.pitchId, [...(map.get(row.pitchId) ?? []), row]);
  return map;
}

const latest = (...dates: (Date | null | undefined)[]) =>
  new Date(Math.max(...dates.map((date) => date?.getTime() ?? 0)));

async function loadAll(userId: number) {
  const [pitches, outreach, messages, replies, events, teams] = await Promise.all([
    listPitches(userId),
    listOwnOutreach(userId),
    listOwnMessages(userId),
    listOwnReplies(userId),
    eventSummaries(userId),
    listOwnApplications(userId),
  ]);
  return {
    pitches,
    teams: new Map(teams.map((team) => [team.pitchId, team])),
    outreach: new Map(outreach.map((row) => [row.pitchId, row])),
    messages: groupBy(messages),
    replies: groupBy(replies),
    events,
  };
}

export interface TrackerFilters {
  stage?: TrackerStage | null;
  companyId?: number | null;
}

/** Every pitch of the caller with its stage, and the funnel counts over all of them. */
export async function listTracker(
  userId: number,
  filters: TrackerFilters = {},
): Promise<TrackerList> {
  const all = await loadAll(userId);
  const funnel = Object.fromEntries(TRACKER_STAGES.map((stage) => [stage, 0])) as Funnel;
  const companies = new Map<number, string>();
  const items: TrackerItem[] = [];
  for (const pitch of all.pitches) {
    const team = all.teams.get(pitch.id);
    const stage = stageOf(pitch, all.outreach.get(pitch.id), team);
    funnel[stage] += 1;
    companies.set(pitch.companyId, pitch.companyName);
    if (filters.stage && filters.stage !== stage) continue;
    if (filters.companyId && filters.companyId !== pitch.companyId) continue;
    const messages = all.messages.get(pitch.id) ?? [];
    const followUps = messages.filter((row) => row.kind === 'follow_up');
    const events = all.events.get(pitch.id);
    items.push({
      pitchId: pitch.id,
      roleId: pitch.roleId,
      roleTitle: pitch.roleTitle,
      isDirect: pitch.isDirect,
      companyId: pitch.companyId,
      companyName: pitch.companyName,
      stage,
      lastAt: latest(
        pitch.updatedAt,
        events?.lastAt,
        team?.timeline.at(-1)?.occurredAt,
        team?.lastMessageAt,
      ),
      sentAt: pitch.sentAt,
      appliedAt: appliedAtOf(team),
      team: teamSide(team),
      selfSent: pitch.selfSent,
      applied: pitch.applied,
      hasPitch: pitch.status !== 'applied',
      replyCount: (all.replies.get(pitch.id) ?? []).filter((row) => isRealReply(row.category))
        .length,
      viewCount: events?.views ?? 0,
      openFollowUps: followUps.filter((row) => PENDING_STATUSES.includes(row.status)).length,
      draftsToApprove: followUps.filter((row) => row.status === 'needs_approval').length,
      hasNextPerson: followUps.some(
        (row) => row.status === 'needs_approval' && row.replacesMessageId !== null,
      ),
      nextFollowUpAt:
        followUps
          .filter((row) => row.status === 'planned')
          .flatMap((row) => row.dueAt ?? [])
          .sort((a, b) => a.getTime() - b.getTime())[0] ?? null,
    });
  }
  items.sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime() || b.pitchId - a.pitchId);
  return {
    items,
    funnel,
    total: all.pitches.length,
    companies: [...companies]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    filters: { stage: filters.stage ?? null, companyId: filters.companyId ?? null },
  };
}

/** The caller's applications that have not ended: what an interview or an offer can belong to. */
export async function listCurrentApplications(userId: number): Promise<ApplicationChoice[]> {
  return (await listTracker(userId)).items
    .filter((item) => !isEnded(item.stage))
    .map(({ pitchId, roleTitle, companyName, stage }) => ({
      pitchId,
      roleTitle,
      companyName,
      stage,
    }));
}

/** Counts per stage for the caller. Counts only: no rates. */
export async function getFunnel(userId: number): Promise<{ funnel: Funnel; total: number }> {
  const { funnel, total } = await listTracker(userId);
  return { funnel, total };
}

/** One pitch on the tracker: its timeline, messages and page. Null when it is not the caller's. */
export async function getTrackerPitch(
  userId: number,
  pitchId: number,
  options: { now?: Date } = {},
): Promise<TrackerPitch | null> {
  const pitch = (await listPitches(userId)).find((item) => item.id === pitchId);
  if (!pitch) return null;
  const outreach = (await loadOwnOutreach(userId, pitchId)) ?? undefined;
  const team = await getOwnApplicationForPitch(userId, pitchId);
  const sent = pitch.sentAt && outreach ? outreach : null;
  // The first email's own row is read even before it has gone, so the Send card can say
  // "sending" or why it failed. Everything else exists only once the pitch is sent.
  const [messages, rules] = await Promise.all([listMessages(pitchId), getEmailRules(userId)]);
  const [replies, events, summaries] = sent
    ? await Promise.all([listReplies(pitchId), listEvents(pitchId), eventSummaries(userId)])
    : [[], pitch.selfSent ? await listEvents(pitchId) : [], null];
  // Counted in the database: the timeline holds only the newest events.
  const views = summaries?.get(pitchId);
  const url = sent ? pageUrl(sent.pageToken) : null;
  const first = messages.find((row) => row.kind === 'first');
  const stage = stageOf(pitch, outreach, team);
  return {
    pitchId,
    roleId: pitch.roleId,
    roleTitle: pitch.roleTitle,
    isDirect: pitch.isDirect,
    companyId: pitch.companyId,
    companyName: pitch.companyName,
    stage,
    backTo: sent ? await stageToGoBackTo(pitchId, sent.stage, teamStageOf(team)) : null,
    sentAt: pitch.sentAt,
    appliedAt: appliedAtOf(team),
    team: teamSide(team),
    selfSent: pitch.selfSent,
    applied: pitch.applied,
    hasPitch: pitch.status !== 'applied',
    timeline: withoutSlips(
      events.map((event) => ({
        id: event.id,
        kind: event.kind,
        detail: event.detail === 'Replied' ? STAGE_LABEL.replied : event.detail,
        occurredAt: event.occurredAt,
      })),
    ),
    first: first ? messageView(first, options.now) : null,
    followUps: messages
      .filter((row) => row.kind === 'follow_up')
      .map((row) => messageView(row, options.now, rules, messages)),
    areRepliesUnseen: messages.some(isUnseen),
    replyCount: replies.filter((row) => isRealReply(row.category)).length,
    ...turnOf(stage, messages, replies),
    page:
      sent && url
        ? {
            url,
            isEnabled: sent.isPageEnabled,
            viewCount: views?.views ?? 0,
            lastViewedAt: views?.lastViewedAt ?? null,
            areSourcesShown: sent.areSourcesShown,
          }
        : null,
    channelText: sent && url ? channelMessage(sent, url, pitch.isDirect) : null,
    writer: await getWriterChoice(userId),
  };
}

/**
 * The caller's conversations: every sent pitch, newest activity first. `clean` changes the
 * text of a reply before its preview is cut, so that a cut cannot hide part of a match.
 */
export async function listConversations(
  userId: number,
  { clean = (text) => text }: { clean?: (text: string) => string } = {},
): Promise<ConversationSummary[]> {
  const all = await loadAll(userId);
  const list: ConversationSummary[] = [];
  for (const pitch of all.pitches) {
    const outreach = all.outreach.get(pitch.id);
    if (!pitch.sentAt || !outreach) continue;
    const real = (all.replies.get(pitch.id) ?? []).filter((row) => isRealReply(row.category));
    const sent = (all.messages.get(pitch.id) ?? []).filter((row) => row.status === 'sent');
    const last = real.at(-1);
    const answer = sent.findLast((row) => row.kind === 'reply');
    const isMine = Boolean(last && answer?.sentAt && answer.sentAt > last.receivedAt);
    const team = all.teams.get(pitch.id);
    const stage = stageOf(pitch, outreach, team);
    list.push({
      pitchId: pitch.id,
      roleTitle: pitch.roleTitle,
      companyId: pitch.companyId,
      companyName: pitch.companyName,
      stage,
      stageName: stageName({ stage, replyCount: real.length, team: teamSide(team) }),
      lastAt: latest(pitch.sentAt, last?.receivedAt, sent.at(-1)?.sentAt),
      heard: heardBy(stage, real.length, team),
      lastReplyPreview: last ? clean(readable(last)).replace(/\s+/g, ' ').slice(0, 140) : null,
      ownLastPreview: isMine ? (answer?.body ?? '').replace(/\s+/g, ' ').slice(0, 140) : null,
      unreadCount: real.filter((row) => row.seenAt === null).length,
      replyCount: real.length,
      needsAnswer: turnOf(stage, all.messages.get(pitch.id) ?? [], real).needsAnswer,
    });
  }
  return list.sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime() || b.pitchId - a.pitchId);
}

/** One pitch's conversation: what was sent and what came back, in order. */
export async function getConversation(
  userId: number,
  pitchId: number,
): Promise<Conversation | null> {
  const outreach = await loadOwnOutreach(userId, pitchId);
  if (!outreach?.pagePublishedAt) return null;
  const pitch = (await listPitches(userId)).find((item) => item.id === pitchId);
  if (!pitch) return null;
  const [messages, replies, rules, team] = await Promise.all([
    listMessages(pitchId),
    listReplies(pitchId),
    getEmailRules(userId),
    getOwnApplicationForPitch(userId, pitchId),
  ]);
  const real = replies.filter((row) => isRealReply(row.category));
  const stage = stageOf(pitch, outreach, team);
  const entries: ConversationEntry[] = [
    ...messages
      .filter((row) => row.status === 'sent' && row.sentAt)
      .map((row) => ({
        type: 'sent' as const,
        at: row.sentAt as Date,
        message: { ...messageView(row), toName: knownName(row.toEmail, row.toName, messages) },
      })),
    ...replies.map((row) => ({
      type: 'reply' as const,
      at: row.receivedAt,
      reply: replyView(row, messages),
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  // The reply being written; or, once Send is pressed, the one on its way or that failed.
  const draft =
    openReplyDraft(messages) ??
    messages.findLast(
      (row) =>
        row.kind === 'reply' &&
        (row.status === 'queued' || row.status === 'sending' || row.status === 'failed'),
    ) ??
    null;
  const target = real.at(-1);
  return {
    pitchId,
    roleTitle: pitch.roleTitle,
    companyId: pitch.companyId,
    companyName: pitch.companyName,
    stage,
    stageName: stageName({ stage, replyCount: real.length, team: teamSide(team) }),
    heard: heardBy(stage, real.length, team),
    entries,
    draft: draft
      ? {
          ...messageView(draft, undefined, rules),
          toName: knownName(draft.toEmail, draft.toName, messages),
        }
      : null,
    needsAnswer: turnOf(stage, messages, replies).needsAnswer,
    // The address of a deleted reply is gone too, so there is nobody to write to.
    replyTo:
      target && !target.bodyDeletedAt
        ? {
            replyId: target.id,
            address: target.fromAddress,
            name: knownName(target.fromAddress, target.fromName, messages),
          }
        : null,
  };
}

/** The caller has opened a conversation: its replies are no longer new. */
export async function markConversationSeen(userId: number, pitchId: number): Promise<void> {
  if (!(await loadOwnOutreach(userId, pitchId))) {
    throw errors.notFound('That conversation was not found.');
  }
  await markRepliesSeen(userId, pitchId, new Date());
}

/** The candidate says the last reply needs no answer. It asks again if somebody writes again. */
export async function dismissAnswer(userId: number, pitchId: number): Promise<void> {
  if (!(await loadOwnOutreach(userId, pitchId))) {
    throw errors.notFound('That conversation was not found.');
  }
  await dismissAnswers(userId, pitchId, new Date());
}

/** What is waiting for the caller: for the marks in the top bar. */
export async function getAttention(userId: number): Promise<Attention> {
  const [unreadReplies, draftsToApprove] = await Promise.all([
    countUnreadReplies(userId),
    countDraftsToApprove(userId),
  ]);
  return { unreadReplies, draftsToApprove };
}
