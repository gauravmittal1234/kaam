import { randomUUID } from 'node:crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import { recordAudit } from '@/lib/audit';
import { companyKey } from '@/lib/company-name';
import { getDb, type DbOrTx } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { listShownVouches } from '@/modules/growth';
import { inTransaction, isPersonalOrDisposable, lockKey } from '@/modules/hiring';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { cardOf, isHeldNow, namesOf } from './card';
import { domainIn, mayBeSameCompany } from './hidden';
import { candidateBlockedCompanies, candidateFinding, peopleInvitations } from './schema';
import { BLOCKS_LIMIT, type PersonCard } from './types';

/** The candidate's own side of being found: the switch, the preview and whom they hide from. */

const VIEWS_DAYS = 30;

export interface Finding {
  isOn: boolean;
  isNoticeShown: boolean;
  /** Null while there is no confirmed profile: then there is nothing to show anyone. */
  card: PersonCard | null;
  /** Whether a notice period is on the preferences at all. */
  noticeDays: number | null;
  /** Hidden from without asking: where they work now, and the domain they sign in with. */
  employers: string[];
  mailDomain: string | null;
  blocked: { id: number; name: string }[];
  /** Places they worked before, which are not hidden from unless they say so. */
  earlier: string[];
  /** In the last 30 days: how many teams opened their card, and how many times. */
  views: { teams: number; times: number };
}

async function assertCandidate(userId: number, tx: DbOrTx = getDb()): Promise<string> {
  const [user] = await tx
    .select({ kind: users.kind, email: users.email, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (user?.kind !== 'candidate' || user.deletedAt) {
    throw errors.forbidden('Only candidates can do this.');
  }
  return user.email;
}

export async function getFinding(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<Finding> {
  const email = await assertCandidate(userId);
  const since = new Date(now.getTime() - VIEWS_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const [profile, preferences, [setting], blocked, seen] = await Promise.all([
    getConfirmedProfile(userId),
    getPreferences(userId),
    getDb().select().from(candidateFinding).where(eq(candidateFinding.userId, userId)).limit(1),
    getDb()
      .select({ id: candidateBlockedCompanies.id, name: candidateBlockedCompanies.name })
      .from(candidateBlockedCompanies)
      .where(eq(candidateBlockedCompanies.userId, userId))
      .orderBy(asc(candidateBlockedCompanies.name)),
    getDb().execute<{ teams: number; times: number }>(sql`
      SELECT count(DISTINCT company_id)::int AS teams, count(*)::int AS times
      FROM people_views WHERE candidate_user_id = ${userId} AND created_at > ${since}`),
  ]);
  const isNoticeShown = setting?.isNoticeShown ?? false;
  const vouches = profile
    ? (await listShownVouches([userId], new Map([[userId, namesOf(profile)]]))).get(userId)
    : undefined;
  const jobs = profile?.experience ?? [];
  const employers = [
    ...new Set(jobs.filter((job) => isHeldNow(job, now)).map((job) => job.company)),
  ];
  const mail = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  const isKnown = (name: string) =>
    [...employers, ...blocked.map((each) => each.name)].some((each) =>
      mayBeSameCompany(each, name),
    );
  return {
    isOn: (setting?.isOn ?? false) && profile !== null,
    isNoticeShown,
    card: profile
      ? {
          ...cardOf(profile, preferences, { isNoticeShown, now }),
          ...(vouches ? { vouches } : {}),
        }
      : null,
    noticeDays: preferences.noticePeriodDays,
    employers,
    mailDomain: isPersonalOrDisposable(mail) ? null : mail,
    blocked,
    earlier: [
      ...new Set(jobs.filter((job) => !isHeldNow(job, now)).map((job) => job.company)),
    ].filter((name) => !isKnown(name)),
    views: seen.rows[0] ?? { teams: 0, times: 0 },
  };
}

/** The switch. Off works at once: the next search already leaves them out. */
export async function setFinding(
  userId: number,
  isOn: boolean,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  if (isOn && !(await getConfirmedProfile(userId))) {
    throw errors.conflict('Confirm your profile first. It is what hiring teams would see.');
  }
  await inTransaction(async (tx) => {
    await lockKey(tx, `finding:${userId}`);
    await assertCandidate(userId, tx);
    // A new key each time: an address kept from before leads nowhere.
    const values = isOn
      ? { isOn, turnedOnAt: now, personKey: randomUUID(), updatedAt: now }
      : { isOn, updatedAt: now };
    const [was] = await tx
      .select({ isOn: candidateFinding.isOn })
      .from(candidateFinding)
      .where(eq(candidateFinding.userId, userId))
      .limit(1);
    if ((was?.isOn ?? false) === isOn) return;
    await tx
      .insert(candidateFinding)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: candidateFinding.userId, set: values });
    await recordAudit(
      { actorUserId: userId, action: isOn ? 'finding.turned_on' : 'finding.turned_off' },
      tx,
    );
  });
}

export async function setNoticeShown(userId: number, isNoticeShown: boolean): Promise<void> {
  await assertCandidate(userId);
  await getDb()
    .insert(candidateFinding)
    .values({ userId, isNoticeShown })
    .onConflictDoUpdate({
      target: candidateFinding.userId,
      set: { isNoticeShown, updatedAt: new Date() },
    });
}

/** Never be shown to this company. Its waiting invitation, if any, is answered with a no. */
export async function blockCompany(
  userId: number,
  typed: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const name =
    typeof typed === 'string'
      ? typed
          .replace(/[\s\u0000-\u001f\u007f]+/g, ' ')
          .trim()
          .slice(0, 200)
      : '';
  if (name.length < 2 || !companyKey(name)) {
    throw errors.validation('Type the name of the company, or its website.');
  }
  await inTransaction(async (tx) => {
    await lockKey(tx, `finding:${userId}`);
    await assertCandidate(userId, tx);
    await addBlock(tx, userId, { name, companyId: null });
    await declineWaitingFrom(tx, userId, name, now);
    await recordAudit({ actorUserId: userId, action: 'finding.company_blocked' }, tx);
  });
}

export async function addBlock(
  tx: DbOrTx,
  userId: number,
  { name, companyId }: { name: string; companyId: number | null },
): Promise<void> {
  const [count] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(candidateBlockedCompanies)
    .where(eq(candidateBlockedCompanies.userId, userId));
  if ((count?.n ?? 0) >= BLOCKS_LIMIT && companyId === null) {
    throw errors.conflict(`You can hide from ${BLOCKS_LIMIT} companies. Take one off first.`);
  }
  await tx.execute(sql`
    INSERT INTO candidate_blocked_companies (user_id, company_id, name, domain)
    VALUES (${userId}, ${companyId}, ${name}, ${domainIn(name)})
    ON CONFLICT (user_id, lower(name)) DO UPDATE
      SET company_id = coalesce(excluded.company_id, candidate_blocked_companies.company_id)`);
}

async function declineWaitingFrom(tx: DbOrTx, userId: number, name: string, now: Date) {
  const { rows } = await tx.execute<{ id: number; name: string }>(sql`
    SELECT i.id, c.name FROM people_invitations i JOIN companies c ON c.id = i.company_id
    WHERE i.candidate_user_id = ${userId} AND i.status = 'waiting' FOR UPDATE OF i`);
  for (const row of rows.filter((each) => mayBeSameCompany(each.name, name))) {
    await tx
      .update(peopleInvitations)
      .set({ status: 'declined', card: null, answeredAt: now, updatedAt: now })
      .where(eq(peopleInvitations.id, row.id));
  }
}

export async function unblockCompany(userId: number, blockId: number): Promise<void> {
  await assertCandidate(userId);
  await getDb()
    .delete(candidateBlockedCompanies)
    .where(
      and(eq(candidateBlockedCompanies.id, blockId), eq(candidateBlockedCompanies.userId, userId)),
    );
}
