import { errors } from '@/lib/errors';
import { listPitches, type PitchSummary } from '@/modules/pitch';
import { channelMessage } from './page';
import {
  countDraftsToApprove,
  countUnreadReplies,
  eventSummaries,
  isUnseen,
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
import { openReplyDraft } from './drafts';
import { messageHash } from './hash';
import { pageUrl } from './send';
import {
  evidenceSchema,
  DELETED_REPLY,
  isInDoubt,
  isRealReply,
  PENDING_STATUSES,
  TRACKER_STAGES,
  type Attention,
  type Conversation,
  type ConversationEntry,
  type ConversationSummary,
  type Funnel,
  type MessageView,
  type ReplyView,
  type TrackerItem,
  type TrackerList,
  type TrackerPitch,
  type TrackerStage,
  UNREADABLE_REPLY,
} from './types';

/** What the tracker, the funnel and the messages screens read. Everything is the caller's own. */

function stageOf(pitch: PitchSummary, outreach: OutreachRow | undefined): TrackerStage {
  if (pitch.sentAt && outreach) return outreach.stage;
  return pitch.status === 'approved' ? 'approved' : 'drafted';
}

function messageView(row: MessageRow, now = new Date()): MessageView {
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
    isEdited: row.isEdited,
    draftFailure: row.draftFailure,
    approvedAt: row.approvedAt,
    sentAt: row.sentAt,
    hasBounced: row.bouncedAt !== null,
    failure: row.failure,
    isInDoubt: isInDoubt(row, now),
    isSettled: row.settledAt !== null && row.providerThreadId === null,
    cancelReason: row.cancelReason,
    attachments: row.kind === 'first' ? ['case-study.md', 'resume.txt'] : [],
  };
}

/** What the candidate is shown as the text of a reply. */
const readable = (row: ReplyRow) =>
  row.bodyDeletedAt ? DELETED_REPLY : row.body.trim() === '' ? UNREADABLE_REPLY : row.body;

const replyView = (row: ReplyRow): ReplyView => ({
  id: row.id,
  fromAddress: row.fromAddress,
  fromName: row.fromName,
  receivedAt: row.receivedAt,
  body: readable(row),
  category: row.category,
  categorySource: row.categorySource,
  isUnread: row.seenAt === null && isRealReply(row.category),
  isDeleted: row.bodyDeletedAt !== null,
});

function groupBy<T extends { pitchId: number }>(rows: T[]): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const row of rows) map.set(row.pitchId, [...(map.get(row.pitchId) ?? []), row]);
  return map;
}

const latest = (...dates: (Date | null | undefined)[]) =>
  new Date(Math.max(...dates.map((date) => date?.getTime() ?? 0)));

async function loadAll(userId: number) {
  const [pitches, outreach, messages, replies, events] = await Promise.all([
    listPitches(userId),
    listOwnOutreach(userId),
    listOwnMessages(userId),
    listOwnReplies(userId),
    eventSummaries(userId),
  ]);
  return {
    pitches,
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
    const stage = stageOf(pitch, all.outreach.get(pitch.id));
    funnel[stage] += 1;
    companies.set(pitch.companyId, pitch.companyName);
    if (filters.stage && filters.stage !== stage) continue;
    if (filters.companyId && filters.companyId !== pitch.companyId) continue;
    const messages = all.messages.get(pitch.id) ?? [];
    const followUps = messages.filter((row) => row.kind === 'follow_up');
    const events = all.events.get(pitch.id);
    items.push({
      pitchId: pitch.id,
      roleTitle: pitch.roleTitle,
      companyId: pitch.companyId,
      companyName: pitch.companyName,
      stage,
      lastAt: latest(pitch.updatedAt, events?.lastAt),
      sentAt: pitch.sentAt,
      replyCount: (all.replies.get(pitch.id) ?? []).filter((row) => isRealReply(row.category))
        .length,
      viewCount: events?.views ?? 0,
      openFollowUps: followUps.filter((row) => PENDING_STATUSES.includes(row.status)).length,
      draftsToApprove: followUps.filter((row) => row.status === 'needs_approval').length,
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
  const sent = pitch.sentAt && outreach ? outreach : null;
  // The first email's own row is read even before it has gone, so the Send card can say
  // "sending" or why it failed. Everything else exists only once the pitch is sent.
  const messages = await listMessages(pitchId);
  const [replies, events, summaries] = sent
    ? await Promise.all([listReplies(pitchId), listEvents(pitchId), eventSummaries(userId)])
    : [[], [], null];
  // Counted in the database: the timeline holds only the newest events.
  const views = summaries?.get(pitchId);
  const url = sent ? pageUrl(sent.pageToken) : null;
  const first = messages.find((row) => row.kind === 'first');
  return {
    pitchId,
    roleTitle: pitch.roleTitle,
    companyId: pitch.companyId,
    companyName: pitch.companyName,
    stage: stageOf(pitch, outreach),
    sentAt: pitch.sentAt,
    timeline: events.map((event) => ({
      id: event.id,
      kind: event.kind,
      detail: event.detail,
      occurredAt: event.occurredAt,
    })),
    first: first ? messageView(first, options.now) : null,
    followUps: messages
      .filter((row) => row.kind === 'follow_up')
      .map((row) => messageView(row, options.now)),
    areRepliesUnseen: messages.some(isUnseen),
    replyCount: replies.filter((row) => isRealReply(row.category)).length,
    page:
      sent && url
        ? {
            url,
            isEnabled: sent.isPageEnabled,
            viewCount: views?.views ?? 0,
            lastViewedAt: views?.lastViewedAt ?? null,
          }
        : null,
    channelText: sent && url ? channelMessage(sent, url) : null,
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
    list.push({
      pitchId: pitch.id,
      roleTitle: pitch.roleTitle,
      companyId: pitch.companyId,
      companyName: pitch.companyName,
      stage: outreach.stage,
      lastAt: latest(pitch.sentAt, last?.receivedAt, sent.at(-1)?.sentAt),
      lastReplyPreview: last ? clean(readable(last)).replace(/\s+/g, ' ').slice(0, 140) : null,
      unreadCount: real.filter((row) => row.seenAt === null).length,
      replyCount: real.length,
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
  const [messages, replies] = await Promise.all([listMessages(pitchId), listReplies(pitchId)]);
  const entries: ConversationEntry[] = [
    ...messages
      .filter((row) => row.status === 'sent' && row.sentAt)
      .map((row) => ({ type: 'sent' as const, at: row.sentAt as Date, message: messageView(row) })),
    ...replies.map((row) => ({
      type: 'reply' as const,
      at: row.receivedAt,
      reply: replyView(row),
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
  const target = replies.filter((row) => isRealReply(row.category)).at(-1);
  return {
    pitchId,
    roleTitle: pitch.roleTitle,
    companyId: pitch.companyId,
    companyName: pitch.companyName,
    stage: outreach.stage,
    entries,
    draft: draft ? messageView(draft) : null,
    // The address of a deleted reply is gone too, so there is nobody to write to.
    replyTo:
      target && !target.bodyDeletedAt
        ? { replyId: target.id, address: target.fromAddress, name: target.fromName }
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

/** What is waiting for the caller: for the marks in the top bar. */
export async function getAttention(userId: number): Promise<Attention> {
  const [unreadReplies, draftsToApprove] = await Promise.all([
    countUnreadReplies(userId),
    countDraftsToApprove(userId),
  ]);
  return { unreadReplies, draftsToApprove };
}
