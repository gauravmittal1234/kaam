import { and, asc, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { recordAudit } from '@/lib/audit';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies, hiringProfiles, roles, users } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { COMPANY_IS_REVIEWED, lockCompanyStanding } from '@/modules/companies';
import {
  COMPANY_ON_HOLD,
  hasWordStarting,
  inTransaction,
  lockKey,
  mayReadApplicants,
  notifyCandidateOfApplication,
  notifyHiringTeam,
  withReviewedCompany,
  type HiringActor,
} from '@/modules/hiring';
import { takeOne } from '@/modules/plans';
import { getConfirmedProfile } from '@/modules/profile';
import { addBlock } from './finding';
import { isNowHidden, loadFindable } from './gate';
import { peopleInvitationMessages, peopleInvitations } from './schema';
import { askingRole, isPersonKey, toFound } from './search';
import {
  INVITES_PER_DAY,
  MESSAGE_LIMIT,
  MESSAGES_PER_DAY,
  NOTE_LIMIT,
  NOTE_SHORTEST,
  REPORT_REASONS,
  type InviteStatus,
  type PersonCard,
  type ReportReason,
} from './types';

/**
 * An invitation to talk about one real role. Until the person says yes the team knows what the
 * search showed and no more: every hiring-side read here takes the name from `candidate_name`,
 * which is written with the yes, and nothing else about who it is.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_FOUND = 'That invitation was not found.';
const GONE = 'This person cannot be invited any more. Search again to see who is there now.';
const TALK_CLOSED = 'This conversation is closed.';

function parseWords(value: unknown, from: number, to: number, what: string): string {
  const text = (typeof value === 'string' ? value : '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .trim();
  if (text.length < from) {
    throw errors.validation(
      from > 1 ? `Write at least ${from} characters: ${what}` : 'Write something first.',
    );
  }
  if (text.length > to) throw errors.validation(`Keep it under ${to} characters.`);
  return text;
}

// --- the team --------------------------------------------------------------------------------

/** How many more the company can send today. */
export async function countInvitesLeft(
  actor: HiringActor,
  { now = new Date(), tx = getDb() }: { now?: Date; tx?: DbOrTx } = {},
): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(peopleInvitations)
    .where(
      and(
        eq(peopleInvitations.companyId, actor.companyId),
        gt(peopleInvitations.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    );
  return Math.max(0, INVITES_PER_DAY - (row?.n ?? 0));
}

export async function invitePerson(
  actor: HiringActor,
  input: { roleId: number; key: unknown; note: unknown },
  { now = new Date() }: { now?: Date } = {},
): Promise<{ invitationId: number }> {
  const note = parseWords(input.note, NOTE_SHORTEST, NOTE_LIMIT, 'why them, and why this role.');
  if (!isPersonKey(input.key)) throw errors.notFound(GONE);
  const { key, roleId } = input as { key: string; roleId: number };
  const role = await askingRole(actor, roleId);
  const made = await withReviewedCompany(actor, async (tx) => {
    // One at a time per company, so that invitations sent together cannot slip past the limit.
    await lockKey(tx, `people-invites:${actor.companyId}`);
    if ((await countInvitesLeft(actor, { now, tx })) === 0) {
      throw errors.rateLimited(
        `Your team has sent ${INVITES_PER_DAY} invitations in the last 24 hours, which is the limit. Try again tomorrow.`,
      );
    }
    const [open] = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(
        and(eq(roles.id, roleId), eq(roles.companyId, actor.companyId), isNull(roles.closedAt)),
      )
      .limit(1);
    if (!open) throw errors.conflict('This role is closed.');
    // Asked again here: they may have turned it off or blocked the company a second ago.
    const [person] = await loadFindable(actor.companyId, roleId, { now, key, tx });
    const seen = person && (await toFound(person, role, now));
    if (!seen) throw errors.notFound(GONE);
    const [row] = await tx
      .insert(peopleInvitations)
      .values({
        companyId: actor.companyId,
        roleId,
        candidateUserId: person.userId,
        invitedByUserId: actor.userId,
        note,
        card: seen.card,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: peopleInvitations.id });
    if (!row) throw errors.conflict(GONE);
    await takeOne(tx, { companyId: actor.companyId }, 'people_invite', `invitation:${row.id}`, {
      now,
    });
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'invitation.sent',
        subjectType: 'invitation',
        subjectId: row.id,
        detail: { roleId },
      },
      tx,
    );
    return { invitationId: row.id, candidateUserId: person.userId };
  });
  await notifyCandidateOfApplication(made.candidateUserId, {
    subject: 'a hiring team invited you to talk',
    body: 'A hiring team read what you chose to show and would like to talk about a role. They do not know who you are. Read the invitation and say yes or no:',
    path: `/messages/invitations/${made.invitationId}`,
  });
  return { invitationId: made.invitationId };
}

export interface SentInvitation {
  invitationId: number;
  roleId: number;
  roleTitle: string;
  isRoleOpen: boolean;
  status: InviteStatus;
  /** Null until they said yes. */
  candidateName: string | null;
  /** What the search showed when they were invited. Null after a no, and for older ones. */
  card: PersonCard | null;
  invitedBy: string;
  sentAt: Date;
  answeredAt: Date | null;
  unread: number;
  last: { text: string; at: Date; isMine: boolean };
}

const inviter = alias(users, 'inviter');

/** The outer table is named in full: a bare "id" would mean the inner table's own. */
const unreadFrom = (side: 'candidate' | 'hiring') => sql<number>`(SELECT count(*)::int
  FROM people_invitation_messages m WHERE m.invitation_id = "people_invitations"."id"
    AND m.sender_side = ${side} AND m.seen_at IS NULL)`;
const LAST = sql<{ body: string; side: string; at: string } | null>`(SELECT
  jsonb_build_object('body', left(m.body, 200), 'side', m.sender_side, 'at', m.created_at)
  FROM people_invitation_messages m WHERE m.invitation_id = "people_invitations"."id"
  ORDER BY m.id DESC LIMIT 1)`;

const lastOf = (
  last: { body: string; side: string; at: string } | null,
  mine: 'candidate' | 'hiring',
  instead: SentInvitation['last'],
) => (last ? { text: last.body, at: new Date(last.at), isMine: last.side === mine } : instead);

/** What the hiring side reads of an invitation. The candidate's id is not among it. */
async function loadSent(companyId: number, invitationId?: number): Promise<SentInvitation[]> {
  const rows = await getDb()
    .select({
      invitationId: peopleInvitations.id,
      roleId: peopleInvitations.roleId,
      roleTitle: roles.title,
      isRoleOpen: sql<boolean>`${roles.closedAt} IS NULL`,
      status: peopleInvitations.status,
      candidateName: peopleInvitations.candidateName,
      card: peopleInvitations.card,
      invitedBy: inviter.displayName,
      note: peopleInvitations.note,
      sentAt: peopleInvitations.createdAt,
      answeredAt: peopleInvitations.answeredAt,
      unread: unreadFrom('candidate'),
      last: LAST,
    })
    .from(peopleInvitations)
    .innerJoin(roles, eq(roles.id, peopleInvitations.roleId))
    .innerJoin(inviter, eq(inviter.id, peopleInvitations.invitedByUserId))
    .where(
      and(
        eq(peopleInvitations.companyId, companyId),
        invitationId ? eq(peopleInvitations.id, invitationId) : undefined,
      ),
    )
    .orderBy(desc(peopleInvitations.createdAt), desc(peopleInvitations.id))
    .limit(invitationId ? 1 : 200);
  return rows.map(({ note, invitedBy, last, ...row }) => ({
    ...row,
    invitedBy: invitedBy ?? 'A teammate who has left',
    last: lastOf(last, 'hiring', { text: note, at: row.sentAt, isMine: true }),
  }));
}

/** Those who said yes and have a word of this in their name: for the search in the bar. */
export async function findInvited(actor: HiringActor, typed: string, limit = 6) {
  const words = typed.split(/\s+/).filter(Boolean).slice(0, 6);
  if (words.join('').length < 2 || !(await mayReadApplicants(actor))) return [];
  return getDb()
    .select({
      invitationId: peopleInvitations.id,
      name: sql<string>`${peopleInvitations.candidateName}`,
      roleTitle: roles.title,
    })
    .from(peopleInvitations)
    .innerJoin(roles, eq(roles.id, peopleInvitations.roleId))
    .where(
      and(
        eq(peopleInvitations.companyId, actor.companyId),
        eq(peopleInvitations.status, 'accepted'),
        ...words.map((word) => hasWordStarting(peopleInvitations.candidateName, word)),
      ),
    )
    .orderBy(desc(peopleInvitations.id))
    .limit(limit);
}

/** Talks with invited people that hold something the team has not read. */
export async function countInvitedUnread(actor: HiringActor): Promise<number> {
  if (!(await mayReadApplicants(actor))) return 0;
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(peopleInvitations)
    .where(
      and(
        eq(peopleInvitations.companyId, actor.companyId),
        eq(peopleInvitations.status, 'accepted'),
        sql`${unreadFrom('candidate')} > 0`,
      ),
    );
  return row?.n ?? 0;
}

export async function listSentInvitations(actor: HiringActor): Promise<SentInvitation[]> {
  return (await mayReadApplicants(actor)) ? loadSent(actor.companyId) : [];
}

export interface InvitationMessage {
  id: number;
  side: 'candidate' | 'hiring';
  /** The person at the company who wrote it. Null for the candidate. */
  authorName: string | null;
  body: string;
  at: Date;
  isUnread: boolean;
}

async function loadMessages(
  invitationId: number,
  reader: 'candidate' | 'hiring',
): Promise<InvitationMessage[]> {
  const rows = await getDb()
    .select({
      id: peopleInvitationMessages.id,
      side: peopleInvitationMessages.senderSide,
      name: users.displayName,
      body: peopleInvitationMessages.body,
      at: peopleInvitationMessages.createdAt,
      seenAt: peopleInvitationMessages.seenAt,
    })
    .from(peopleInvitationMessages)
    .innerJoin(users, eq(users.id, peopleInvitationMessages.senderUserId))
    .where(eq(peopleInvitationMessages.invitationId, invitationId))
    .orderBy(asc(peopleInvitationMessages.id))
    .limit(500);
  return rows.map(({ seenAt, name, ...row }) => ({
    ...row,
    authorName: row.side === 'hiring' ? name : null,
    isUnread: seenAt === null && row.side !== reader,
  }));
}

export interface SentInvitationDetail extends SentInvitation {
  note: string;
  messages: InvitationMessage[];
}

/** One invitation of the caller's company. Null for any other company's. */
export async function getSentInvitation(
  actor: HiringActor,
  invitationId: number,
): Promise<SentInvitationDetail | null> {
  if (!(await mayReadApplicants(actor))) return null;
  const [sent] = await loadSent(actor.companyId, invitationId);
  if (!sent) return null;
  const [row] = await getDb()
    .select({ note: peopleInvitations.note })
    .from(peopleInvitations)
    .where(eq(peopleInvitations.id, invitationId))
    .limit(1);
  return {
    ...sent,
    note: row?.note ?? '',
    messages: sent.status === 'accepted' ? await loadMessages(invitationId, 'hiring') : [],
  };
}

async function lockSent(tx: DbOrTx, companyId: number, invitationId: number) {
  const [row] = await tx
    .select()
    .from(peopleInvitations)
    .where(and(eq(peopleInvitations.id, invitationId), eq(peopleInvitations.companyId, companyId)))
    .limit(1)
    .for('update');
  if (!row) throw errors.notFound(NOT_FOUND);
  return row;
}

export async function withdrawInvitation(
  actor: HiringActor,
  invitationId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  await withReviewedCompany(actor, async (tx) => {
    const row = await lockSent(tx, actor.companyId, invitationId);
    if (row.status !== 'waiting') throw errors.conflict('They have already answered.');
    await tx
      .update(peopleInvitations)
      .set({ status: 'withdrawn', updatedAt: now })
      .where(eq(peopleInvitations.id, row.id));
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'invitation.withdrawn',
        subjectType: 'invitation',
        subjectId: row.id,
      },
      tx,
    );
  });
}

async function insertMessage(
  tx: DbOrTx,
  invitationId: number,
  userId: number,
  side: 'candidate' | 'hiring',
  body: string,
  now: Date,
): Promise<void> {
  await lockKey(tx, `people-messages:${userId}`);
  const [used] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(peopleInvitationMessages)
    .where(
      and(
        eq(peopleInvitationMessages.senderUserId, userId),
        gt(peopleInvitationMessages.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    );
  if ((used?.n ?? 0) >= MESSAGES_PER_DAY) {
    throw errors.rateLimited('You have sent a great many messages today. Try again tomorrow.');
  }
  await tx
    .insert(peopleInvitationMessages)
    .values({ invitationId, senderUserId: userId, senderSide: side, body, createdAt: now });
}

export async function sendTeamMessage(
  actor: HiringActor,
  invitationId: number,
  body: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const text = parseWords(body, 1, MESSAGE_LIMIT, '');
  const candidateUserId = await withReviewedCompany(actor, async (tx) => {
    const row = await lockSent(tx, actor.companyId, invitationId);
    if (row.status !== 'accepted') {
      throw errors.conflict('You can write to them once they say yes.');
    }
    if (row.reportedAt || (await isNowHidden(tx, row.candidateUserId, row.companyId, now))) {
      throw errors.conflict(TALK_CLOSED);
    }
    await insertMessage(tx, row.id, actor.userId, 'hiring', text, now);
    return row.candidateUserId;
  });
  await notifyCandidateOfApplication(candidateUserId, {
    subject: 'a hiring team wrote to you',
    body: 'A hiring team you said yes to has written to you on Rolish. Read it here:',
    path: `/messages/invitations/${invitationId}`,
  });
}

// --- the candidate ---------------------------------------------------------------------------

export interface OwnInvitation {
  invitationId: number;
  companyId: number;
  companyName: string;
  roleId: number;
  roleTitle: string;
  isRoleOpen: boolean;
  invitedBy: { name: string; jobTitle: string | null };
  note: string;
  status: InviteStatus;
  sentAt: Date;
  answeredAt: Date | null;
  isReported: boolean;
  /** Rolish is checking the company: nothing can be answered with a yes, or written. */
  isOnHold: boolean;
  unread: number;
  needsAnswer: boolean;
  last: { text: string; at: Date; isMine: boolean };
}

/** Taken back before it was answered: to the candidate it never was. */
const SHOWN = ne(peopleInvitations.status, 'withdrawn');

async function loadOwn(userId: number, invitationId?: number): Promise<OwnInvitation[]> {
  const rows = await getDb()
    .select({
      invitationId: peopleInvitations.id,
      companyId: peopleInvitations.companyId,
      companyName: companies.name,
      roleId: peopleInvitations.roleId,
      roleTitle: roles.title,
      isRoleOpen: sql<boolean>`${roles.closedAt} IS NULL`,
      inviterName: inviter.displayName,
      inviterTitle: hiringProfiles.jobTitle,
      note: peopleInvitations.note,
      status: peopleInvitations.status,
      sentAt: peopleInvitations.createdAt,
      answeredAt: peopleInvitations.answeredAt,
      reportedAt: peopleInvitations.reportedAt,
      isReviewed: COMPANY_IS_REVIEWED,
      unread: unreadFrom('hiring'),
      last: LAST,
    })
    .from(peopleInvitations)
    .innerJoin(companies, eq(companies.id, peopleInvitations.companyId))
    .innerJoin(roles, eq(roles.id, peopleInvitations.roleId))
    .innerJoin(inviter, eq(inviter.id, peopleInvitations.invitedByUserId))
    .leftJoin(hiringProfiles, eq(hiringProfiles.userId, inviter.id))
    .where(
      and(
        eq(peopleInvitations.candidateUserId, userId),
        SHOWN,
        invitationId ? eq(peopleInvitations.id, invitationId) : undefined,
      ),
    )
    .orderBy(desc(peopleInvitations.createdAt), desc(peopleInvitations.id))
    .limit(invitationId ? 1 : 100);
  return rows.map(({ inviterName, inviterTitle, isReviewed, reportedAt, last, ...row }) => ({
    ...row,
    invitedBy: { name: inviterName ?? 'Someone on the team', jobTitle: inviterTitle },
    isReported: reportedAt !== null,
    isOnHold: !isReviewed,
    needsAnswer:
      reportedAt === null &&
      isReviewed &&
      ((row.status === 'waiting' && row.isRoleOpen) ||
        (row.status === 'accepted' && last?.side === 'hiring')),
    last: lastOf(last, 'candidate', { text: row.note, at: row.sentAt, isMine: false }),
  }));
}

export async function listOwnInvitations(userId: number): Promise<OwnInvitation[]> {
  return loadOwn(userId);
}

export async function getOwnInvitation(
  userId: number,
  invitationId: number,
): Promise<(OwnInvitation & { messages: InvitationMessage[] }) | null> {
  const [own] = await loadOwn(userId, invitationId);
  return own ? { ...own, messages: await loadMessages(invitationId, 'candidate') } : null;
}

async function lockOwn(tx: DbOrTx, userId: number, invitationId: number) {
  const [row] = await tx
    .select()
    .from(peopleInvitations)
    .where(
      and(
        eq(peopleInvitations.id, invitationId),
        eq(peopleInvitations.candidateUserId, userId),
        SHOWN,
      ),
    )
    .limit(1)
    .for('update');
  if (!row) throw errors.notFound(NOT_FOUND);
  return row;
}

/** Yes tells the team who they are and opens the talk. No tells them only that it is a no. */
export async function answerInvitation(
  userId: number,
  invitationId: number,
  answer: 'yes' | 'no',
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const profile = answer === 'yes' ? await getConfirmedProfile(userId) : null;
  if (answer === 'yes' && !profile) throw errors.conflict('Confirm your profile first.');
  const team = await inTransaction(async (tx) => {
    const row = await lockOwn(tx, userId, invitationId);
    const next: InviteStatus = answer === 'yes' ? 'accepted' : 'declined';
    if (row.status === next) return null;
    if (row.status !== 'waiting') throw errors.conflict('You have already answered this.');
    if (answer === 'yes') {
      if (!(await lockCompanyStanding(tx, row.companyId))?.isReviewed) {
        throw errors.conflict('Rolish is checking this company. You can answer when that is done.');
      }
      if (await isNowHidden(tx, userId, row.companyId, now)) {
        throw errors.conflict(
          'You work at this company or hide from it, so your name was not shared.',
        );
      }
    }
    await tx
      .update(peopleInvitations)
      .set({
        status: next,
        candidateName: profile?.fullName.slice(0, 120) ?? null,
        ...(answer === 'no' ? { card: null } : {}),
        answeredAt: now,
        updatedAt: now,
      })
      .where(eq(peopleInvitations.id, row.id));
    await recordAudit(
      {
        actorUserId: userId,
        action: `invitation.${next}`,
        subjectType: 'invitation',
        subjectId: row.id,
      },
      tx,
    );
    return { companyId: row.companyId, userId: row.invitedByUserId };
  });
  if (team && answer === 'yes') {
    await notifyHiringTeam(team, {
      subject: 'someone said yes to your invitation',
      body: 'A person you invited would like to talk. You can now see who they are and write to them:',
      path: `/hiring/people/invitations?open=${invitationId}`,
    });
  }
}

export async function sendInvitedMessage(
  userId: number,
  invitationId: number,
  body: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const text = parseWords(body, 1, MESSAGE_LIMIT, '');
  const team = await inTransaction(async (tx) => {
    const row = await lockOwn(tx, userId, invitationId);
    if (row.status !== 'accepted' || row.reportedAt) throw errors.conflict(TALK_CLOSED);
    if (!(await lockCompanyStanding(tx, row.companyId))?.isReviewed) {
      throw errors.conflict(COMPANY_ON_HOLD.replace('Your company', 'This company'));
    }
    if (await isNowHidden(tx, userId, row.companyId, now)) throw errors.conflict(TALK_CLOSED);
    await insertMessage(tx, row.id, userId, 'candidate', text, now);
    return { companyId: row.companyId, userId: row.invitedByUserId };
  });
  await notifyHiringTeam(team, {
    subject: 'a message from someone you invited',
    body: 'A person you invited has written to you on Rolish. Read it here:',
    path: `/hiring/people/invitations?open=${invitationId}`,
  });
}

/** Rolish looks at it, and the company never sees or reaches this person again. */
export async function reportInvitation(
  userId: number,
  invitationId: number,
  reason: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const why = REPORT_REASONS.find((each) => each === reason);
  if (!why) throw errors.validation('Choose what is wrong.');
  await inTransaction(async (tx) => {
    const row = await lockOwn(tx, userId, invitationId);
    if (row.reportedAt) return;
    await tx
      .update(peopleInvitations)
      .set({
        reportReason: why satisfies ReportReason,
        reportedAt: now,
        updatedAt: now,
        card: null,
        ...(row.status === 'waiting' ? { status: 'declined' as const, answeredAt: now } : {}),
      })
      .where(eq(peopleInvitations.id, row.id));
    const [company] = await tx
      .select({ name: companies.name })
      .from(companies)
      .where(eq(companies.id, row.companyId))
      .limit(1);
    await addBlock(tx, userId, { name: company?.name ?? 'Company', companyId: row.companyId });
    await recordAudit(
      {
        actorUserId: userId,
        action: 'invitation.reported',
        subjectType: 'invitation',
        subjectId: row.id,
        detail: { reason: why },
      },
      tx,
    );
  });
}

// --- both ------------------------------------------------------------------------------------

/** What the other side wrote has been read. */
export async function markInvitationSeen(
  reader: HiringActor | { candidateUserId: number },
  invitationId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const isTeam = 'companyId' in reader;
  const owner = isTeam
    ? eq(peopleInvitations.companyId, reader.companyId)
    : eq(peopleInvitations.candidateUserId, reader.candidateUserId);
  if (isTeam && !(await mayReadApplicants(reader))) return;
  const [row] = await getDb()
    .select({ id: peopleInvitations.id })
    .from(peopleInvitations)
    .where(and(eq(peopleInvitations.id, invitationId), owner))
    .limit(1);
  if (!row) return;
  await getDb()
    .update(peopleInvitationMessages)
    .set({ seenAt: now })
    .where(
      and(
        eq(peopleInvitationMessages.invitationId, row.id),
        eq(peopleInvitationMessages.senderSide, isTeam ? 'candidate' : 'hiring'),
        isNull(peopleInvitationMessages.seenAt),
      ),
    );
}
