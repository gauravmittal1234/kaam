import { recordAudit } from '@/lib/audit';
import { getDb, type DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import type { SharedFacts } from '@/lib/shared-facts';
import { shownName } from '@/lib/shown-name';
import {
  dismissHiringMessages,
  hasMessageFrom,
  insertMessage,
  loadLastShared,
  loadMessages,
  loadOwnApplications,
  loadOwnEvents,
  loadOwnMessageCounts,
  lockOwnApplication,
  markEventsSeen,
  markSeen,
} from './application-queries';
import { lockCompanyStanding } from '@/modules/companies';
import { assertUnderMessageLimit, parseText, threadFor, type ThreadMessage } from './applications';
import { inTransaction } from './queries';
import type { ApplicationSource, ApplicationStage } from './schema';
import { MESSAGE_LIMIT, STAGE_NOTICE, THREAD_ON_HOLD } from './types';

/**
 * What a candidate sees of their own applications: where each stands, in our words, and
 * the message thread. Every function is keyed by the candidate's own id; someone else's
 * application is "not found". Nothing here reads hiring notes, and there is no query in
 * this module that returns notes to a candidate.
 */

const NOT_FOUND = 'That conversation was not found.';

export interface OwnApplicationEvent {
  id: number;
  /** A sentence of ours. Never text written by the hiring team. */
  text: string;
  /** The same, short and with the company's name: a line in Messages. */
  line: string;
  /** What the team added in its own words when it declined. Untrusted: show as text only. */
  teamLine: string | null;
  occurredAt: Date;
}

/** Everything but "New", which nobody is told about. */
export type ToldStage = Exclude<ApplicationStage, 'new'>;

export interface OwnApplication {
  applicationId: number;
  pitchId: number;
  roleTitle: string;
  companyId: number;
  companyName: string;
  source: ApplicationSource;
  receivedAt: Date;
  /** What they ticked to share with it. */
  shared: SharedFacts;
  /** The latest stage the candidate has been told about. Null: none yet. */
  stage: ToldStage | null;
  /** That stage, while the candidate has not seen it. `eventId` names what they are shown. */
  unseenStage: { eventId: number; stage: ToldStage } | null;
  /** When they were first shortlisted, if they were. */
  shortlistedAt: Date | null;
  timeline: OwnApplicationEvent[];
  messageCount: number;
  unreadMessages: number;
  lastMessageAt: Date | null;
  /** The start of the last message, and who wrote it. */
  lastMessage: { side: 'hiring' | 'candidate'; text: string } | null;
  /** The team wrote last, and the candidate has not answered or said it needs no answer. */
  needsAnswer: boolean;
  /** The hiring team has written, or has proposed an interview or made an offer. */
  canReply: boolean;
  /** Rolish has the company on hold: neither side can write. */
  isOnHold: boolean;
}

const RECEIVED: Record<ApplicationSource, string> = {
  pitch_email: 'Your pitch reached the hiring team on Rolish.',
  kaam_apply: 'You applied through Rolish. The hiring team has your pitch.',
};

/** The company's own steps, as a line in Messages. As neutral as `STAGE_NOTICE`. */
const STAGE_LINE: Record<ToldStage, (company: string) => string> = {
  shortlisted: (company) => `${shownName(company)} shortlisted you`,
  interview: (company) => `${shownName(company)} moved you to the interview stage`,
  offer: (company) => `${shownName(company)} moved you to the offer stage`,
  hired: (company) => `${shownName(company)} marked you as hired`,
  not_moving_forward: (company) =>
    `${shownName(company)} is not moving forward with this application`,
};
const RECEIVED_LINE: Record<ApplicationSource, (company: string) => string> = {
  pitch_email: (company) => `Your pitch reached ${shownName(company)} on Rolish`,
  kaam_apply: (company) => `You applied to ${shownName(company)}`,
};

async function own(
  userId: number,
  filter: { pitchId?: number; applicationId?: number } = {},
): Promise<OwnApplication[]> {
  const rows = await loadOwnApplications(userId, filter);
  const [events, counts] = await Promise.all([
    loadOwnEvents(
      userId,
      rows.map((row) => row.applicationId),
    ),
    loadOwnMessageCounts(userId),
  ]);
  return rows.map(({ candidateName: _name, repliesOpenedAt, stageSeenEventId, ...row }) => {
    const mine = events.filter((event) => event.applicationId === row.applicationId);
    const told = mine.flatMap(({ id, kind, stage, occurredAt }) =>
      kind === 'stage_changed' && stage && stage !== 'new'
        ? [{ eventId: id, stage, at: occurredAt }]
        : [],
    );
    const last = told.at(-1);
    const messages = counts.find((count) => count.applicationId === row.applicationId);
    return {
      ...row,
      stage: last?.stage ?? null,
      unseenStage:
        last && last.eventId > (stageSeenEventId ?? 0)
          ? { eventId: last.eventId, stage: last.stage }
          : null,
      shortlistedAt: told.find((each) => each.stage === 'shortlisted')?.at ?? null,
      timeline: mine.map((event) => ({
        id: event.id,
        text:
          event.kind === 'stage_changed' && event.stage && event.stage !== 'new'
            ? STAGE_NOTICE[event.stage]
            : RECEIVED[row.source],
        line:
          event.kind === 'stage_changed' && event.stage && event.stage !== 'new'
            ? STAGE_LINE[event.stage](row.companyName)
            : RECEIVED_LINE[row.source](row.companyName),
        teamLine: event.note,
        occurredAt: event.occurredAt,
      })),
      messageCount: messages?.total ?? 0,
      unreadMessages: messages?.unread ?? 0,
      lastMessageAt: messages?.lastAt ? new Date(messages.lastAt) : null,
      lastMessage: messages ? { side: messages.lastSide, text: messages.lastBody } : null,
      needsAnswer:
        messages?.isTheirTurn === true && !row.isOnHold && last?.stage !== 'not_moving_forward',
      canReply: repliesOpenedAt !== null || (messages?.total ?? 0) > 0,
    };
  });
}

/** What the caller ticked the last time: where the ticks start the next time. Null: never asked. */
export async function getLastShared(userId: number): Promise<SharedFacts | null> {
  return loadLastShared(userId);
}

/** Every application of the caller, newest first. */
export async function listOwnApplications(userId: number): Promise<OwnApplication[]> {
  return own(userId);
}

/** One application in the candidate's Messages: what happened last, whoever did it. */
export interface OwnThreadItem extends OwnApplication {
  /** The last message or the last step of the team, whichever came later. */
  latest: { text: string; at: Date; isMine: boolean };
}

/**
 * The caller's applications that have a place in Messages, the last thing that happened first.
 * One made on Rolish always has one: no email stands for it. A pitch sent by email has its
 * conversation there already, so it gets a second place only once the team did something here.
 * `openId` is always kept: the one being read.
 */
export function threadsOf(applications: OwnApplication[], openId?: number): OwnThreadItem[] {
  return applications
    .filter(
      (item) =>
        item.source === 'kaam_apply' ||
        item.messageCount > 0 ||
        item.stage !== null ||
        item.canReply ||
        item.applicationId === openId,
    )
    .map((item) => {
      const event = item.timeline.at(-1);
      const step = {
        text: event?.line ?? RECEIVED_LINE[item.source](item.companyName),
        at: event?.occurredAt ?? item.receivedAt,
        isMine: false,
      };
      const { lastMessage, lastMessageAt } = item;
      const isMessageLast =
        lastMessage !== null && lastMessageAt !== null && lastMessageAt >= step.at;
      return {
        ...item,
        latest: isMessageLast
          ? { text: lastMessage.text, at: lastMessageAt, isMine: lastMessage.side === 'candidate' }
          : step,
      };
    })
    .sort((a, b) => b.latest.at.getTime() - a.latest.at.getTime());
}

/** A pitch the candidate applied with through Rolish. No email went out for it. */
export interface AppliedPitch {
  at: Date;
  /** As in `OwnApplication`: what the candidate has been told. */
  stage: OwnApplication['stage'];
}

/** The caller's applications made through Rolish itself, by pitch. */
export async function mapAppliedPitches(userId: number): Promise<Map<number, AppliedPitch>> {
  return new Map(
    (await own(userId))
      .filter((item) => item.source === 'kaam_apply')
      .map((item) => [item.pitchId, { at: item.receivedAt, stage: item.stage }]),
  );
}

/** How far the hiring team took one of the caller's applications. */
export interface OwnStages {
  pitchId: number;
  /** Every stage the candidate was told of, in order. */
  stages: ToldStage[];
  /** The team moved it, wrote, proposed an interview or made an offer. */
  hasActed: boolean;
}

/** For every application of the caller: what happened, not only where it stands. */
export async function listOwnStages(userId: number): Promise<OwnStages[]> {
  const rows = await loadOwnApplications(userId);
  const [events, counts] = await Promise.all([
    loadOwnEvents(
      userId,
      rows.map((row) => row.applicationId),
    ),
    loadOwnMessageCounts(userId),
  ]);
  const written = new Set(counts.map((count) => count.applicationId));
  return rows.map((row) => {
    const stages = events.flatMap((event) =>
      event.applicationId === row.applicationId &&
      event.kind === 'stage_changed' &&
      event.stage &&
      event.stage !== 'new'
        ? [event.stage]
        : [],
    );
    return {
      pitchId: row.pitchId,
      stages,
      // A candidate can write only after the team has, so any message means the team wrote.
      hasActed: stages.length > 0 || row.repliesOpenedAt !== null || written.has(row.applicationId),
    };
  });
}

/** The application that came from one of the caller's pitches, if there is one. */
export async function getOwnApplicationForPitch(
  userId: number,
  pitchId: number,
): Promise<OwnApplication | null> {
  return (await own(userId, { pitchId }))[0] ?? null;
}

export interface OwnThread {
  applicationId: number;
  pitchId: number;
  roleTitle: string;
  companyName: string;
  messages: ThreadMessage[];
  hasOlder: boolean;
  /** Set when older messages than the newest are shown. */
  messagesBefore?: number;
  /** A candidate can write once the hiring team has written, proposed an interview or made an offer. */
  canReply: boolean;
  /** Rolish has the company on hold: neither side can write. */
  isOnHold: boolean;
}

/** The message thread of one of the caller's own applications. Null for anyone else's. */
export async function getOwnThread(
  userId: number,
  applicationId: number,
  { messagesBefore }: { messagesBefore?: number } = {},
): Promise<OwnThread | null> {
  const [row] = await loadOwnApplications(userId, { applicationId });
  if (!row) return null;
  const { rows, hasOlder } = await loadMessages(applicationId, messagesBefore);
  return {
    applicationId,
    pitchId: row.pitchId,
    roleTitle: row.roleTitle,
    companyName: row.companyName,
    messages: threadFor(rows, 'candidate', 'You'),
    hasOlder,
    messagesBefore,
    // Asked of the whole thread, not only the part that is shown.
    canReply:
      !row.isOnHold &&
      (row.repliesOpenedAt !== null || (await hasMessageFrom(getDb(), applicationId, 'hiring'))),
    isOnHold: row.isOnHold,
  };
}

/** Reply to the hiring team inside Rolish. Stored here; no email is sent. */
export async function sendCandidateMessage(
  userId: number,
  applicationId: number,
  body: unknown,
  options: {
    now?: Date;
    /** Asked once the application is locked, before anything is written. Throws to refuse. */
    check?: (tx: DbOrTx) => Promise<void>;
  } = {},
): Promise<{ messageId: number }> {
  const now = options.now ?? new Date();
  const text = parseText(body, MESSAGE_LIMIT, 'a message');
  return inTransaction(async (tx) => {
    await assertUnderMessageLimit(tx, userId, now);
    const application = await lockOwnApplication(tx, userId, applicationId);
    if (!application) throw errors.notFound(NOT_FOUND);
    if ((await lockCompanyStanding(tx, application.companyId))?.isOnHold) {
      throw errors.conflict(THREAD_ON_HOLD);
    }
    await options.check?.(tx);
    if (!application.repliesOpenedAt && !(await hasMessageFrom(tx, applicationId, 'hiring'))) {
      throw errors.conflict('You can reply here once the hiring team has written to you.');
    }
    const messageId = await insertMessage(
      tx,
      { applicationId, senderUserId: userId, senderSide: 'candidate', body: text },
      now,
    );
    await markSeen(tx, applicationId, 'candidate', now);
    await recordAudit(
      {
        actorUserId: userId,
        action: 'application.message_sent',
        subjectType: 'application',
        subjectId: applicationId,
        detail: { side: 'candidate' },
      },
      tx,
    );
    return { messageId };
  });
}

/** The candidate has opened the thread: what the hiring team wrote counts as read. */
export async function markThreadSeen(
  userId: number,
  applicationId: number,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  await inTransaction(async (tx) => {
    if (!(await lockOwnApplication(tx, userId, applicationId))) throw errors.notFound(NOT_FOUND);
    await markSeen(tx, applicationId, 'candidate', now);
  });
}

/** The candidate has been shown where the application stands, up to this event. */
export async function markStageSeen(
  userId: number,
  applicationId: number,
  eventId: number,
): Promise<void> {
  await inTransaction(async (tx) => {
    if (!(await lockOwnApplication(tx, userId, applicationId))) {
      throw errors.notFound('That application was not found.');
    }
    await markEventsSeen(tx, applicationId, eventId);
  });
}

/** The candidate says the last message needs no answer. It asks again if the team writes again. */
export async function dismissHiringAnswer(
  userId: number,
  applicationId: number,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  await inTransaction(async (tx) => {
    if (!(await lockOwnApplication(tx, userId, applicationId))) throw errors.notFound(NOT_FOUND);
    await dismissHiringMessages(tx, applicationId, now);
  });
}

/** For the Messages badge: messages from hiring teams the candidate has not opened. */
export async function getHiringAttention(userId: number): Promise<{ unreadMessages: number }> {
  const counts = await loadOwnMessageCounts(userId);
  return { unreadMessages: counts.reduce((sum, count) => sum + count.unread, 0) };
}
