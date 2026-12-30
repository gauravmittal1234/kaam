import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { mailboxOf, rolishWritesFor, type PitchToAddress } from '@/modules/pitch';
import { pitches } from '@/modules/pitch/schema';
import { getDb, type DbOrTx } from '@/lib/db';
import { auditLogs, users } from '@/lib/db/schema';
import {
  outreachEvents,
  outreachMessages,
  outreachReplies,
  pitchOutreach,
  type CancelReason,
  type EventKind,
  type MessageStatus,
  type OutreachStage,
} from './schema';
import { HEARD_ELSEWHERE, PENDING_STATUSES, STAGE_LABEL } from './types';

/**
 * All database access for outreach. Reads and locks that serve a person take that
 * person's user id and return nothing for anyone else's record. Reads by id alone are for
 * background jobs, which act on something its owner already asked for.
 */

export type OutreachRow = typeof pitchOutreach.$inferSelect;
export type MessageRow = typeof outreachMessages.$inferSelect;
export type ReplyRow = typeof outreachReplies.$inferSelect;
export type EventRow = typeof outreachEvents.$inferSelect;

export function inTransaction<T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> {
  return getDb().transaction(work);
}

/** Serialise work on one thing (a person's sends, a recipient address) until the transaction ends. */
export async function lockKey(tx: DbOrTx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

export async function loadUserEmail(userId: number): Promise<string | null> {
  const [row] = await getDb()
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  return row?.email ?? null;
}

// --- one row per sent pitch ------------------------------------------------------

export async function loadOutreach(
  pitchId: number,
  tx: DbOrTx = getDb(),
): Promise<OutreachRow | null> {
  const [row] = await tx
    .select()
    .from(pitchOutreach)
    .where(eq(pitchOutreach.pitchId, pitchId))
    .limit(1);
  return row ?? null;
}

export async function loadOwnOutreach(
  userId: number,
  pitchId: number,
  tx: DbOrTx = getDb(),
): Promise<OutreachRow | null> {
  const [row] = await tx
    .select()
    .from(pitchOutreach)
    .where(and(eq(pitchOutreach.pitchId, pitchId), eq(pitchOutreach.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function lockOwnOutreach(
  tx: DbOrTx,
  userId: number,
  pitchId: number,
): Promise<OutreachRow | null> {
  const [row] = await tx
    .select()
    .from(pitchOutreach)
    .where(and(eq(pitchOutreach.pitchId, pitchId), eq(pitchOutreach.userId, userId)))
    .limit(1)
    .for('update');
  return row ?? null;
}

export async function listOwnOutreach(userId: number): Promise<OutreachRow[]> {
  return getDb()
    .select()
    .from(pitchOutreach)
    .where(eq(pitchOutreach.userId, userId))
    .orderBy(desc(pitchOutreach.id))
    .limit(500);
}

export async function upsertOutreach(
  tx: DbOrTx,
  values: Pick<
    OutreachRow,
    | 'pitchId'
    | 'userId'
    | 'pageToken'
    | 'pageCandidateName'
    | 'pageRoleTitle'
    | 'pageCompanyName'
    | 'pageCaseStudyTitle'
    | 'pageCaseStudyBody'
    | 'areSourcesShown'
    | 'voiceIntroId'
  >,
): Promise<OutreachRow> {
  const { pitchId, userId, pageToken, ...snapshot } = values;
  // Until the first email has gone the snapshot follows what is approved now; the token,
  // once made, never changes.
  const [row] = await tx
    .insert(pitchOutreach)
    .values({ pitchId, userId, pageToken, ...snapshot })
    .onConflictDoUpdate({
      target: pitchOutreach.pitchId,
      set: { ...snapshot, updatedAt: new Date() },
      setWhere: isNull(pitchOutreach.pagePublishedAt),
    })
    .returning();
  return row ?? ((await loadOutreach(pitchId, tx)) as OutreachRow);
}

export async function updateOutreach(
  tx: DbOrTx,
  pitchId: number,
  patch: Partial<
    Pick<OutreachRow, 'stage' | 'stageChangedAt' | 'isPageEnabled' | 'pagePublishedAt'>
  >,
): Promise<void> {
  await tx
    .update(pitchOutreach)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(pitchOutreach.pitchId, pitchId));
}

/** The page behind a token, only while it is published, switched on and its owner still here. */
export async function findLivePage(token: string): Promise<OutreachRow | null> {
  const [row] = await getDb()
    .select()
    .from(pitchOutreach)
    .where(
      and(
        eq(pitchOutreach.pageToken, token),
        eq(pitchOutreach.isPageEnabled, true),
        isNotNull(pitchOutreach.pagePublishedAt),
        sql`EXISTS (SELECT 1 FROM users u WHERE u.id = ${pitchOutreach.userId} AND u.deleted_at IS NULL)`,
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * For the background look for replies: the sent pitches that are still open, those checked
 * longest ago first (never checked before any). Each one taken is stamped, so the next call
 * takes the ones after it and every open pitch is reached in turn.
 */
export async function takePitchesToWatch(since: Date, limit: number, now: Date): Promise<number[]> {
  const stages: OutreachStage[] = ['sent', 'replied', 'interview', 'offer'];
  // Chosen once, in a named query. As a subquery of the update, Postgres may run it again for
  // each row, and rows it has locked are then skipped for others: the limit would not hold.
  const next = getDb()
    .$with('next')
    .as(
      getDb()
        .select({ id: pitchOutreach.id })
        .from(pitchOutreach)
        .where(and(gt(pitchOutreach.pagePublishedAt, since), inArray(pitchOutreach.stage, stages)))
        .orderBy(sql`${pitchOutreach.lastCheckedAt} ASC NULLS FIRST`, asc(pitchOutreach.id))
        .limit(limit)
        .for('update', { skipLocked: true }),
    );
  const rows = await getDb()
    .with(next)
    .update(pitchOutreach)
    .set({ lastCheckedAt: now })
    .from(next)
    .where(eq(pitchOutreach.id, next.id))
    .returning({ pitchId: pitchOutreach.pitchId });
  return rows.map((row) => row.pitchId);
}

// --- messages ----------------------------------------------------------------------

export type NewMessage = Pick<MessageRow, 'pitchId' | 'userId' | 'kind' | 'status' | 'toEmail'> &
  Partial<
    Pick<
      MessageRow,
      | 'step'
      | 'dueAt'
      | 'recipientType'
      | 'toName'
      | 'ccEmail'
      | 'subject'
      | 'body'
      | 'isEdited'
      | 'approvedAt'
      | 'approvedHash'
      | 'queuedAt'
      | 'mailboxId'
      | 'draftTries'
      | 'toEmail'
      | 'toName'
      | 'replyToReplyId'
      | 'replyToReplyId'
    >
  >;

/** Insert a message. Null when a message for this pitch and step already exists. */
export async function insertMessage(tx: DbOrTx, values: NewMessage): Promise<MessageRow | null> {
  const [row] = await tx.insert(outreachMessages).values(values).onConflictDoNothing().returning();
  return row ?? null;
}

export async function loadMessage(id: number, tx: DbOrTx = getDb()): Promise<MessageRow | null> {
  const [row] = await tx
    .select()
    .from(outreachMessages)
    .where(eq(outreachMessages.id, id))
    .limit(1);
  return row ?? null;
}

/** For background jobs only. */
export async function lockMessage(tx: DbOrTx, id: number): Promise<MessageRow | null> {
  const [row] = await tx
    .select()
    .from(outreachMessages)
    .where(eq(outreachMessages.id, id))
    .limit(1)
    .for('update');
  return row ?? null;
}

export async function lockOwnMessage(
  tx: DbOrTx,
  userId: number,
  id: number,
): Promise<MessageRow | null> {
  const [row] = await tx
    .select()
    .from(outreachMessages)
    .where(and(eq(outreachMessages.id, id), eq(outreachMessages.userId, userId)))
    .limit(1)
    .for('update');
  return row ?? null;
}

export async function loadStepMessage(
  pitchId: number,
  step: number,
  tx: DbOrTx = getDb(),
): Promise<MessageRow | null> {
  const [row] = await tx
    .select()
    .from(outreachMessages)
    .where(and(eq(outreachMessages.pitchId, pitchId), eq(outreachMessages.step, step)))
    .limit(1);
  return row ?? null;
}

/** The message of one pitch and step, locked. For the candidate pressing Send again. */
export async function lockStepMessage(
  tx: DbOrTx,
  pitchId: number,
  step: number,
): Promise<MessageRow | null> {
  const [row] = await tx
    .select()
    .from(outreachMessages)
    .where(and(eq(outreachMessages.pitchId, pitchId), eq(outreachMessages.step, step)))
    .limit(1)
    .for('update');
  return row ?? null;
}

export async function listMessages(pitchId: number, tx: DbOrTx = getDb()): Promise<MessageRow[]> {
  return tx
    .select()
    .from(outreachMessages)
    .where(eq(outreachMessages.pitchId, pitchId))
    .orderBy(asc(outreachMessages.id))
    .limit(500);
}

export async function listOwnMessages(userId: number): Promise<MessageRow[]> {
  return getDb()
    .select()
    .from(outreachMessages)
    .where(eq(outreachMessages.userId, userId))
    .orderBy(asc(outreachMessages.id))
    .limit(5000);
}

export async function updateMessage(
  tx: DbOrTx,
  id: number,
  patch: Partial<Omit<MessageRow, 'id' | 'pitchId' | 'userId' | 'kind' | 'step' | 'createdAt'>>,
): Promise<void> {
  await tx
    .update(outreachMessages)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(outreachMessages.id, id));
}

/** Move a message from one of `from` to `to`. False when it was in none of them. */
export async function moveMessage(
  tx: DbOrTx,
  id: number,
  from: MessageStatus[],
  to: MessageStatus,
): Promise<boolean> {
  const rows = await tx
    .update(outreachMessages)
    .set({ status: to, updatedAt: new Date() })
    .where(and(eq(outreachMessages.id, id), inArray(outreachMessages.status, from)))
    .returning({ id: outreachMessages.id });
  return rows.length === 1;
}

/**
 * How many messages this person has sent since `since`, counting any that are with the
 * mailbox right now. `exceptId` leaves out the message being sent.
 */
export async function countSentSince(
  tx: DbOrTx,
  userId: number,
  since: Date,
  exceptId = 0,
): Promise<number> {
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(outreachMessages)
    .where(
      and(
        eq(outreachMessages.userId, userId),
        ne(outreachMessages.id, exceptId),
        or(gt(outreachMessages.sentAt, since), eq(outreachMessages.status, 'sending')),
      ),
    );
  return row?.count ?? 0;
}

/**
 * Every message but an answer that went to these addresses since then, from every candidate,
 * by address without its "+tag". One that is with the mailbox right now counts from when it
 * started. `notYet` in the pitch module decides what they mean.
 */
export async function loadSentTo(
  tx: DbOrTx,
  emails: string[],
  since: Date,
  exceptPitchId = 0,
): Promise<Map<string, PitchToAddress[]>> {
  const sent = new Map(emails.map((email) => [mailboxOf(email), [] as PitchToAddress[]]));
  if (sent.size === 0) return sent;
  const mailbox = (column: typeof outreachMessages.toEmail | typeof outreachMessages.ccEmail) =>
    sql<string | null>`regexp_replace(${column}, '\\+[^@]*@', '@')`;
  const wanted = sql`ANY(${sql.param([...sent.keys()])}::text[])`;
  const rows = await tx
    .select({
      userId: outreachMessages.userId,
      pitchId: outreachMessages.pitchId,
      at: sql<Date>`COALESCE(${outreachMessages.sentAt}, ${outreachMessages.sendStartedAt})`,
      to: mailbox(outreachMessages.toEmail),
      cc: mailbox(outreachMessages.ccEmail),
    })
    .from(outreachMessages)
    .where(
      and(
        or(
          sql`${mailbox(outreachMessages.toEmail)} = ${wanted}`,
          sql`${mailbox(outreachMessages.ccEmail)} = ${wanted}`,
        ),
        or(
          gt(outreachMessages.sentAt, since),
          and(eq(outreachMessages.status, 'sending'), gt(outreachMessages.sendStartedAt, since)),
        ),
        ne(outreachMessages.pitchId, exceptPitchId),
        ne(outreachMessages.kind, 'reply'),
      ),
    );
  for (const { userId, pitchId, at, to, cc } of rows) {
    for (const address of new Set([to, cc])) {
      if (address) sent.get(address)?.push({ userId, pitchId, at: new Date(at) });
    }
  }
  return sent;
}

/**
 * Messages that say "waiting to be sent", "being sent" or "being drafted" but have had no
 * change since `staleBefore` and have no job that is waiting or running. Their job was lost.
 */
export async function listStuckMessages(
  staleBefore: Date,
  limit: number,
): Promise<{ id: number; status: MessageStatus }[]> {
  const jobKind = sql`CASE WHEN ${outreachMessages.status} = 'drafting' THEN 'outreach.draft' ELSE 'outreach.send' END`;
  return getDb()
    .select({ id: outreachMessages.id, status: outreachMessages.status })
    .from(outreachMessages)
    .where(
      and(
        inArray(outreachMessages.status, ['queued', 'sending', 'drafting']),
        lt(outreachMessages.updatedAt, staleBefore),
        sql`NOT EXISTS (
          SELECT 1 FROM jobs
          WHERE jobs.kind = ${jobKind}
            AND jobs.status IN ('queued', 'running')
            AND jobs.payload = jsonb_build_object('messageId', ${outreachMessages.id})
        )`,
      ),
    )
    .orderBy(asc(outreachMessages.updatedAt), asc(outreachMessages.id))
    .limit(limit);
}

/** Whether mail from this candidate to this address has bounced before. */
export async function hasBouncedFor(tx: DbOrTx, userId: number, email: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: outreachMessages.id })
    .from(outreachMessages)
    .where(
      and(
        eq(outreachMessages.userId, userId),
        sql`regexp_replace(${outreachMessages.toEmail}, '\\+[^@]*@', '@') = ${mailboxOf(email)}`,
        isNotNull(outreachMessages.bouncedAt),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** For lists: which of these addresses sent this person's mail back, without their "+tag". */
export async function loadBouncedAmong(userId: number, emails: string[]): Promise<Set<string>> {
  if (emails.length === 0) return new Set();
  const mailbox = sql<string>`regexp_replace(${outreachMessages.toEmail}, '\\+[^@]*@', '@')`;
  const rows = await getDb()
    .selectDistinct({ mailbox })
    .from(outreachMessages)
    .where(
      and(
        eq(outreachMessages.userId, userId),
        isNotNull(outreachMessages.bouncedAt),
        sql`${mailbox} = ANY(${sql.param([...new Set(emails.map(mailboxOf))])}::text[])`,
      ),
    );
  return new Set(rows.map((row) => row.mailbox));
}

/**
 * Whether replies to this message cannot be seen: it counts as sent, but its thread is not
 * known. An answer goes on a thread that is watched already, so it does not count.
 */
export const isUnseen = (
  message: Pick<MessageRow, 'status' | 'kind' | 'providerThreadId'>,
): boolean =>
  message.status === 'sent' && message.kind !== 'reply' && message.providerThreadId === null;

/** The follow-ups to draft now. Not for a pitch whose replies cannot be seen: they could not be sent. */
export async function listDueFollowUps(now: Date, limit: number): Promise<number[]> {
  const rows = await getDb()
    .select({ id: outreachMessages.id })
    .from(outreachMessages)
    .where(
      and(
        eq(outreachMessages.kind, 'follow_up'),
        eq(outreachMessages.status, 'planned'),
        lte(outreachMessages.dueAt, now),
        // Whoever left their writing to their own AI is not drafted for by ours: it stays
        // planned, with the brief beside it.
        rolishWritesFor(outreachMessages.userId),
        // The same rule as isUnseen.
        sql`NOT EXISTS (
          SELECT 1 FROM outreach_messages AS gone
          WHERE gone.pitch_id = ${outreachMessages.pitchId}
            AND gone.status = 'sent' AND gone.kind <> 'reply' AND gone.provider_thread_id IS NULL
        )`,
      ),
    )
    .orderBy(asc(outreachMessages.dueAt))
    .limit(limit);
  return rows.map((row) => row.id);
}

/**
 * Pitches with a follow-up still to go whose hiring team on Rolish has moved them on. Only
 * moves the candidate was told of count, so nothing here gives away more than that.
 */
export async function listAnsweredByTeam(
  limit: number,
): Promise<{ pitchId: number; userId: number }[]> {
  return getDb()
    .selectDistinct({ pitchId: outreachMessages.pitchId, userId: outreachMessages.userId })
    .from(outreachMessages)
    .where(
      and(
        eq(outreachMessages.kind, 'follow_up'),
        inArray(outreachMessages.status, [...PENDING_STATUSES, 'queued']),
        sql`EXISTS (
          SELECT 1 FROM applications AS a
          JOIN application_events AS e ON e.application_id = a.id
          WHERE a.pitch_id = ${outreachMessages.pitchId}
            AND e.kind = 'stage_changed' AND e.stage <> 'new'
            -- One the team can still take back has not been told yet.
            AND e.occurred_at <= now()
        )`,
      ),
    )
    .limit(limit);
}

/** The pitches to one company that still have a follow-up to go. */
export async function listPitchesWithPendingFollowUps(
  companyId: number,
): Promise<{ pitchId: number; userId: number }[]> {
  return getDb()
    .selectDistinct({ pitchId: outreachMessages.pitchId, userId: outreachMessages.userId })
    .from(outreachMessages)
    .innerJoin(pitches, eq(pitches.id, outreachMessages.pitchId))
    .where(
      and(
        eq(pitches.companyId, companyId),
        eq(outreachMessages.kind, 'follow_up'),
        inArray(outreachMessages.status, [...PENDING_STATUSES, 'queued']),
      ),
    )
    .orderBy(asc(outreachMessages.pitchId));
}

/** Cancel every follow-up of a pitch that has not gone out. Returns how many. */
export async function cancelPendingFollowUps(
  tx: DbOrTx,
  pitchId: number,
  reason: CancelReason,
): Promise<number> {
  const rows = await tx
    .update(outreachMessages)
    .set({
      status: 'cancelled',
      cancelReason: reason,
      approvedAt: null,
      approvedHash: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(outreachMessages.pitchId, pitchId),
        eq(outreachMessages.kind, 'follow_up'),
        // A send that is queued but has not gone is stopped too.
        inArray(outreachMessages.status, [...PENDING_STATUSES, 'queued']),
      ),
    )
    .returning({ id: outreachMessages.id });
  return rows.length;
}

/** Put back the follow-ups that a reply cancelled, as plans with nothing drafted. */
export async function restoreReplyCancelled(
  tx: DbOrTx,
  pitchId: number,
  now: Date,
): Promise<number> {
  const rows = await tx
    .update(outreachMessages)
    .set({
      status: 'planned',
      cancelReason: null,
      body: null,
      subject: null,
      evidence: [],
      isEdited: false,
      draftFailure: null,
      replacesMessageId: null,
      carriesFiles: false,
      dueAt: sql`GREATEST(${outreachMessages.dueAt}, ${now})`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(outreachMessages.pitchId, pitchId),
        eq(outreachMessages.kind, 'follow_up'),
        eq(outreachMessages.status, 'cancelled'),
        eq(outreachMessages.cancelReason, 'reply'),
      ),
    )
    .returning({ id: outreachMessages.id });
  return rows.length;
}

/**
 * Put back the follow-ups that a stage set by hand cancelled. A text that was drafted is kept,
 * and needs approving again: cancelling took its approval away.
 */
export async function restoreStageCancelled(
  tx: DbOrTx,
  pitchId: number,
  now: Date,
): Promise<number> {
  const rows = await tx
    .update(outreachMessages)
    .set({
      status: sql`CASE WHEN ${outreachMessages.body} IS NULL THEN 'planned' ELSE 'needs_approval' END`,
      cancelReason: null,
      dueAt: sql`GREATEST(${outreachMessages.dueAt}, ${now})`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(outreachMessages.pitchId, pitchId),
        eq(outreachMessages.kind, 'follow_up'),
        eq(outreachMessages.status, 'cancelled'),
        eq(outreachMessages.cancelReason, 'stage'),
      ),
    )
    .returning({ id: outreachMessages.id });
  return rows.length;
}

/** Whether the last stage was set by hand (`stage_changed`) or followed something real. */
export async function lastStageEvent(
  pitchId: number,
  tx: DbOrTx = getDb(),
): Promise<EventKind | null> {
  const [row] = await tx
    .select({ kind: outreachEvents.kind })
    .from(outreachEvents)
    .where(
      and(
        eq(outreachEvents.pitchId, pitchId),
        inArray(outreachEvents.kind, ['stage_changed', 'stage_followed']),
      ),
    )
    .orderBy(desc(outreachEvents.occurredAt), desc(outreachEvents.id))
    .limit(1);
  return row?.kind ?? null;
}

/** The candidate said that they heard back somewhere Rolish cannot see, and did not undo it. */
export async function isHeardElsewhere(pitchId: number, tx: DbOrTx = getDb()): Promise<boolean> {
  const [row] = await tx
    .select({ detail: outreachEvents.detail })
    .from(outreachEvents)
    .where(
      and(
        eq(outreachEvents.pitchId, pitchId),
        eq(outreachEvents.kind, 'stage_changed'),
        inArray(outreachEvents.detail, [HEARD_ELSEWHERE, STAGE_LABEL.sent]),
      ),
    )
    .orderBy(desc(outreachEvents.occurredAt), desc(outreachEvents.id))
    .limit(1);
  return row?.detail === HEARD_ELSEWHERE;
}

/** An interview or an offer is kept with this pitch, so its stage is not only somebody's word. */
export async function hasInterviewOrOffer(pitchId: number, tx: DbOrTx = getDb()): Promise<boolean> {
  // Asked in SQL: those modules import this one.
  const { rows } = await tx.execute<{ used: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM interviews WHERE pitch_id = ${pitchId} AND deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM offers WHERE pitch_id = ${pitchId} AND deleted_at IS NULL) AS used`);
  return rows[0]?.used ?? false;
}

/**
 * Whether something else hangs on a pitch: an application, an interview or an offer. The
 * notetaker's notes are its own business: they stay theirs and readable without the pitch.
 */
export async function isPitchInUse(tx: DbOrTx, pitchId: number): Promise<boolean> {
  // Asked in SQL: those modules import this one.
  const { rows } = await tx.execute<{ used: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM applications WHERE pitch_id = ${pitchId})
        OR EXISTS (SELECT 1 FROM interviews WHERE pitch_id = ${pitchId} AND deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM offers WHERE pitch_id = ${pitchId} AND deleted_at IS NULL) AS used`);
  return rows[0]?.used ?? false;
}

/** The candidate needs to answer nothing on this pitch. A reply that comes later is not covered. */
export async function dismissAnswers(userId: number, pitchId: number, now: Date): Promise<void> {
  await getDb()
    .update(outreachReplies)
    .set({ answerDismissedAt: now, updatedAt: now })
    .where(
      and(
        eq(outreachReplies.userId, userId),
        eq(outreachReplies.pitchId, pitchId),
        isNull(outreachReplies.answerDismissedAt),
      ),
    );
}

// --- replies -----------------------------------------------------------------------

export async function listReplies(pitchId: number, tx: DbOrTx = getDb()): Promise<ReplyRow[]> {
  return tx
    .select()
    .from(outreachReplies)
    .where(eq(outreachReplies.pitchId, pitchId))
    .orderBy(asc(outreachReplies.receivedAt), asc(outreachReplies.id))
    .limit(500);
}

export async function listOwnReplies(userId: number): Promise<ReplyRow[]> {
  return getDb()
    .select()
    .from(outreachReplies)
    .where(eq(outreachReplies.userId, userId))
    .orderBy(asc(outreachReplies.receivedAt), asc(outreachReplies.id))
    .limit(5000);
}

export async function insertReply(
  tx: DbOrTx,
  values: Pick<
    ReplyRow,
    | 'pitchId'
    | 'userId'
    | 'messageId'
    | 'providerMessageId'
    | 'fromAddress'
    | 'fromName'
    | 'receivedAt'
    | 'body'
    | 'category'
    | 'categorySource'
  >,
): Promise<ReplyRow | null> {
  const [row] = await tx.insert(outreachReplies).values(values).onConflictDoNothing().returning();
  return row ?? null;
}

/** The thread one of this person's replies arrived on, and the message it answered. */
export async function loadReplyThread(
  userId: number,
  replyId: number,
): Promise<{
  threadId: string | null;
  rfcMessageId: string | null;
  mailboxId: number | null;
} | null> {
  const [row] = await getDb()
    .select({
      threadId: outreachMessages.providerThreadId,
      rfcMessageId: outreachMessages.rfcMessageId,
      mailboxId: outreachMessages.mailboxId,
    })
    .from(outreachReplies)
    .innerJoin(outreachMessages, eq(outreachMessages.id, outreachReplies.messageId))
    .where(and(eq(outreachReplies.id, replyId), eq(outreachReplies.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function lockOwnReply(
  tx: DbOrTx,
  userId: number,
  id: number,
): Promise<ReplyRow | null> {
  const [row] = await tx
    .select()
    .from(outreachReplies)
    .where(and(eq(outreachReplies.id, id), eq(outreachReplies.userId, userId)))
    .limit(1)
    .for('update');
  return row ?? null;
}

export async function updateReply(
  tx: DbOrTx,
  id: number,
  patch: Partial<Pick<ReplyRow, 'category' | 'categorySource'>>,
): Promise<void> {
  await tx
    .update(outreachReplies)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(outreachReplies.id, id));
}

export async function markRepliesSeen(userId: number, pitchId: number, now: Date): Promise<void> {
  await getDb()
    .update(outreachReplies)
    .set({ seenAt: now, updatedAt: now })
    .where(
      and(
        eq(outreachReplies.userId, userId),
        eq(outreachReplies.pitchId, pitchId),
        isNull(outreachReplies.seenAt),
      ),
    );
}

/** An answer that did not go, with everything in it about the other person taken out. */
export const ERASED_ANSWER = {
  status: 'cancelled',
  cancelReason: 'candidate',
  approvedAt: null,
  approvedHash: null,
  subject: null,
  body: null,
  evidence: [],
  toName: null,
  toEmail: '',
  failure: null,
  draftFailure: null,
} satisfies Partial<MessageRow>;

/**
 * An answer that was with the mailbox while it was disconnected, and did not go after all:
 * what it answers has been erased, so it goes too.
 */
export async function eraseIfOrphaned(tx: DbOrTx, message: MessageRow): Promise<void> {
  if (message.kind !== 'reply' || message.replyToReplyId === null) return;
  const [erased] = await tx
    .select({ id: outreachReplies.id })
    .from(outreachReplies)
    .where(
      and(eq(outreachReplies.id, message.replyToReplyId), isNotNull(outreachReplies.bodyDeletedAt)),
    )
    .limit(1);
  if (erased) await updateMessage(tx, message.id, ERASED_ANSWER);
}

/**
 * Erase what was read from one mailbox: the text and sender of each reply, the sender in
 * the timeline, and unsent answers to them. The rows stay, so the tracker still knows a
 * reply came and the same message is not read in again.
 */
export async function eraseReadFrom(tx: DbOrTx, mailboxId: number, now: Date): Promise<void> {
  const sentFrom = tx
    .select({ id: outreachMessages.id })
    .from(outreachMessages)
    .where(eq(outreachMessages.mailboxId, mailboxId));
  await tx
    .update(outreachMessages)
    .set({ ...ERASED_ANSWER, updatedAt: now })
    .where(
      and(
        eq(outreachMessages.kind, 'reply'),
        inArray(outreachMessages.status, [...PENDING_STATUSES, 'queued']),
        inArray(
          outreachMessages.replyToReplyId,
          tx
            .select({ id: outreachReplies.id })
            .from(outreachReplies)
            .where(inArray(outreachReplies.messageId, sentFrom)),
        ),
      ),
    );
  await tx
    .update(outreachReplies)
    .set({
      body: '',
      fromAddress: '',
      fromName: null,
      bodyDeletedAt: now,
      seenAt: sql`COALESCE(${outreachReplies.seenAt}, ${now})`,
      updatedAt: now,
    })
    .where(
      and(inArray(outreachReplies.messageId, sentFrom), isNull(outreachReplies.bodyDeletedAt)),
    );
  await tx
    .update(outreachEvents)
    .set({ detail: null })
    .where(
      and(
        inArray(outreachEvents.kind, ['reply_received', 'auto_reply_received']),
        inArray(outreachEvents.messageId, sentFrom),
      ),
    );
}

// --- events ------------------------------------------------------------------------

export async function insertEvent(
  tx: DbOrTx,
  event: {
    pitchId: number;
    userId: number;
    kind: EventKind;
    detail?: string | null;
    messageId?: number | null;
    occurredAt?: Date;
  },
): Promise<void> {
  await tx.insert(outreachEvents).values({
    pitchId: event.pitchId,
    userId: event.userId,
    kind: event.kind,
    detail: event.detail ? event.detail.slice(0, 300) : null,
    messageId: event.messageId ?? null,
    ...(event.occurredAt ? { occurredAt: event.occurredAt } : {}),
  });
}

export async function listEvents(pitchId: number): Promise<EventRow[]> {
  return getDb()
    .select()
    .from(outreachEvents)
    .where(eq(outreachEvents.pitchId, pitchId))
    .orderBy(desc(outreachEvents.occurredAt), desc(outreachEvents.id))
    .limit(300);
}

export async function lastEventAt(
  tx: DbOrTx,
  pitchId: number,
  kind: EventKind,
): Promise<Date | null> {
  const [row] = await tx
    .select({ at: outreachEvents.occurredAt })
    .from(outreachEvents)
    .where(and(eq(outreachEvents.pitchId, pitchId), eq(outreachEvents.kind, kind)))
    .orderBy(desc(outreachEvents.occurredAt))
    .limit(1);
  return row?.at ?? null;
}

/** Per pitch: how many times its page was viewed and when last, and the newest event of any kind. */
export async function eventSummaries(
  userId: number,
): Promise<Map<number, { views: number; lastViewedAt: Date | null; lastAt: Date }>> {
  const rows = await getDb()
    .select({
      pitchId: outreachEvents.pitchId,
      views: sql<number>`count(*) FILTER (WHERE ${outreachEvents.kind} = 'link_viewed')::int`,
      lastViewedAt: sql<Date | null>`max(${outreachEvents.occurredAt}) FILTER (WHERE ${outreachEvents.kind} = 'link_viewed')`,
      lastAt: sql<Date>`max(${outreachEvents.occurredAt})`,
    })
    .from(outreachEvents)
    .where(eq(outreachEvents.userId, userId))
    .groupBy(outreachEvents.pitchId);
  return new Map(
    rows.map((row) => [
      row.pitchId,
      {
        views: row.views,
        lastViewedAt: row.lastViewedAt ? new Date(row.lastViewedAt) : null,
        lastAt: new Date(row.lastAt),
      },
    ]),
  );
}

/** The stages each of the caller's pitches was moved to, by them or by an interview or offer. */
export async function listOwnStageEvents(
  userId: number,
): Promise<{ pitchId: number; kind: EventKind; detail: string | null }[]> {
  return getDb()
    .select({
      pitchId: outreachEvents.pitchId,
      kind: outreachEvents.kind,
      detail: outreachEvents.detail,
    })
    .from(outreachEvents)
    .where(
      and(
        eq(outreachEvents.userId, userId),
        inArray(outreachEvents.kind, ['stage_changed', 'stage_followed', 'self_sent_undone']),
      ),
    )
    .orderBy(asc(outreachEvents.id))
    .limit(20_000);
}

/** The caller's pitches that a person has replied to. */
export async function listOwnRepliedPitchIds(userId: number): Promise<number[]> {
  const rows = await getDb()
    .selectDistinct({ pitchId: outreachReplies.pitchId })
    .from(outreachReplies)
    .where(
      and(
        eq(outreachReplies.userId, userId),
        notInArray(outreachReplies.category, ['auto_reply', 'bounce']),
      ),
    );
  return rows.map((row) => row.pitchId);
}

// --- limits ------------------------------------------------------------------------

/** How many times this person did `action` since `since`, from the audit log. */
export async function countAuditSince(
  tx: DbOrTx,
  userId: number,
  action: string,
  since: Date,
): Promise<number> {
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.actorUserId, userId),
        eq(auditLogs.action, action),
        gte(auditLogs.createdAt, since),
      ),
    );
  return row?.count ?? 0;
}

export async function countUnreadReplies(userId: number): Promise<number> {
  const [row] = await getDb()
    .select({ count: sql<number>`count(*)::int` })
    .from(outreachReplies)
    .where(
      and(
        eq(outreachReplies.userId, userId),
        isNull(outreachReplies.seenAt),
        sql`${outreachReplies.category} NOT IN ('auto_reply', 'bounce')`,
      ),
    );
  return row?.count ?? 0;
}

export async function countDraftsToApprove(userId: number): Promise<number> {
  const [row] = await getDb()
    .select({ count: sql<number>`count(*)::int` })
    .from(outreachMessages)
    .where(
      and(
        eq(outreachMessages.userId, userId),
        eq(outreachMessages.kind, 'follow_up'),
        eq(outreachMessages.status, 'needs_approval'),
      ),
    );
  return row?.count ?? 0;
}

/** The pitch a thread belongs to, for the account that sent on it. */
export async function findPitchByThread(userId: number, threadId: string): Promise<number | null> {
  const [row] = await getDb()
    .select({ pitchId: outreachMessages.pitchId })
    .from(outreachMessages)
    .where(
      and(eq(outreachMessages.userId, userId), eq(outreachMessages.providerThreadId, threadId)),
    )
    .limit(1);
  return row?.pitchId ?? null;
}
