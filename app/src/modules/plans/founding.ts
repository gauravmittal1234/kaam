import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { first, inSqlTransaction, lockKey, sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { indiaDate, isWeekday } from '@/lib/india-time';
import { paymentsMode } from '@/lib/payments-mode';
import { companyIsReviewedSql } from '@/modules/companies';
import { arePlansOn, midnight, ownerKey } from './allowance';
import { tellFoundingEnded, tellFoundingEnds, tellFoundingOn } from './notices';
import { DAY_MS, daysLeft, lockPass, moveUpAfter, PASS_COLUMNS, type PassRow } from './passes';
import { FOUNDING, foundingExtras } from './plans';

/**
 * The founding offer: the first companies get a team pass for six months and pay nothing. It is a
 * row in `plan_passes` that was granted, so everything that counts uses treats it like any other
 * pass, and a place in `founding_places`. No payment service hears of it, and nothing follows it.
 *
 * What a company promises is an answer to each applicant in five working days. Being named is
 * asked for apart: the offer is the same without it.
 */

export const END_REASONS = {
  no_replies: 'Applicants do not get answers',
  company_asked: 'The company asked',
  misuse: 'Misuse',
} as const;
export type EndReason = keyof typeof END_REASONS;

export interface FoundingPlace {
  place: number;
  companyId: number;
  passId: number;
  acceptedAt: Date;
  mayBeNamed: boolean;
  namingChosenAt: Date;
  endsAt: Date;
  endedAt: Date | null;
}

export interface Replies {
  /** Applicants whose five working days are over since the offer was accepted. */
  due: number;
  /** Of them, who had an answer in time. */
  inTime: number;
  /** Of them, who still waits. */
  waiting: number;
}

interface At {
  now?: Date;
}

/**
 * Off until the founder agrees to it: FOUNDING_OFFER=yes, and only once plans are open. While it
 * is off no company sees or can take it. A company that has a place keeps it either way.
 */
export const isFoundingOpen = (now: Date = new Date()): boolean =>
  arePlansOn(now) && getConfig().isFoundingOffered;

const PLACES_KEY = 'plans:founding-places';
const PLACE_COLUMNS = `f.place, f.company_id AS "companyId", f.pass_id AS "passId",
  f.accepted_at AS "acceptedAt", f.may_be_named AS "mayBeNamed",
  f.naming_chosen_at AS "namingChosenAt", p.ends_at AS "endsAt", f.ended_at AS "endedAt"`;

/** How many places nobody has taken: counted, each time. */
export async function countPlacesLeft(tx: Sql = sqlPool()): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>('SELECT count(*)::int AS n FROM founding_places'),
  );
  return Math.max(0, FOUNDING.places - (row?.n ?? 0));
}

export async function getFoundingPlace(companyId: number): Promise<FoundingPlace | null> {
  return first(
    await sqlPool().query<FoundingPlace>(
      `SELECT ${PLACE_COLUMNS} FROM founding_places f JOIN plan_passes p ON p.id = f.pass_id
       WHERE f.company_id = $1`,
      [companyId],
    ),
  );
}

export interface FoundingOffer {
  place: FoundingPlace | null;
  left: number;
  /** Only a company Rolish has reviewed can take it. */
  isReviewed: boolean;
}

/** For the team's own page. Null while it is off, unless the company has a place from before. */
export async function getFoundingOffer(
  companyId: number,
  { now = new Date() }: At = {},
): Promise<FoundingOffer | null> {
  if (!arePlansOn(now)) return null;
  const [place, left, isReviewed] = await Promise.all([
    getFoundingPlace(companyId),
    countPlacesLeft(),
    isCompanyReviewed(sqlPool(), companyId),
  ]);
  return place || isFoundingOpen(now) ? { place, left, isReviewed } : null;
}

async function isCompanyReviewed(tx: Sql, companyId: number, lock = ''): Promise<boolean> {
  const { rowCount } = await tx.query(
    `SELECT 1 FROM companies c WHERE c.id = $1 AND c.deleted_at IS NULL AND NOT c.is_private
       AND ${companyIsReviewedSql('c')} ${lock}`,
    [companyId],
  );
  return rowCount === 1;
}

/** The first moment after a day. */
const dayAfter = (day: string): Date => new Date(midnight(day).getTime() + DAY_MS);

/** The same day some months on; the last of the month where there is no such day. */
export function monthsAfter(day: string, months: number): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(date, last)))
    .toISOString()
    .slice(0, 10);
}

/**
 * Take a place for the company. Two at once for the last one: the lock lets one through, and the
 * check on the table would stop the other as well. A company that has a place keeps that one.
 */
export async function acceptFounding(
  actor: { userId: number; companyId: number },
  { mayBeNamed }: { mayBeNamed: boolean },
  { now = new Date() }: At = {},
): Promise<{ place: number; created: boolean }> {
  if (!isFoundingOpen(now)) throw errors.notFound();
  const { companyId, userId } = actor;
  const owner = { companyId };
  const { pass, place, created } = await inSqlTransaction(async (tx) => {
    // The places first, then the owner: nothing else takes both.
    await lockKey(tx, PLACES_KEY);
    await lockKey(tx, ownerKey(owner));
    const earlier = first(
      await tx.query<{ place: number }>('SELECT place FROM founding_places WHERE company_id = $1', [
        companyId,
      ]),
    );
    if (earlier) return { pass: null, place: earlier.place, created: false };
    if (!(await isCompanyReviewed(tx, companyId, 'FOR SHARE'))) {
      throw errors.conflict(
        'Rolish has to review your company first. We email you when it is done.',
      );
    }
    const last = first(
      await tx.query<{ place: number }>(
        'SELECT coalesce(max(place), 0)::int AS place FROM founding_places',
      ),
    );
    const next = (last?.place ?? 0) + 1;
    if (next > FOUNDING.places) {
      throw errors.conflict(
        `All ${FOUNDING.places} places are taken. What is free each month stays free.`,
      );
    }
    // After a pass that was paid for, so that its days are not lost.
    const running = first(
      await tx.query<{ endsAt: Date | null }>(
        `SELECT max(ends_at) AS "endsAt" FROM plan_passes
         WHERE company_id = $1 AND status = 'active' AND is_live = $2 AND ends_at > $3`,
        [companyId, paymentsMode() === 'live', now],
      ),
    )?.endsAt;
    const before = indiaDate(running ? new Date(running.getTime() - 1) : now);
    const endsAt = dayAfter(monthsAfter(before, FOUNDING.months));
    const made = first(
      await tx.query<PassRow>(
        `INSERT INTO plan_passes (user_id, company_id, kind, plan, price_paise, days, extras,
           is_live, status, payment_started_at, starts_at, ends_at)
         VALUES ($1, $2, 'granted', $3, 0, $4, $5::jsonb, $6, 'active', $7, $7, $8)
         RETURNING ${PASS_COLUMNS}`,
        [
          userId,
          companyId,
          FOUNDING.plan,
          Math.round((endsAt.getTime() - dayAfter(before).getTime()) / DAY_MS),
          JSON.stringify(foundingExtras()),
          paymentsMode() === 'live',
          now,
          endsAt,
        ],
      ),
    ) as PassRow;
    await tx.query(
      `INSERT INTO founding_places
         (place, company_id, pass_id, accepted_at, may_be_named, naming_chosen_at)
       VALUES ($1, $2, $3, $4, $5, $4)`,
      [next, companyId, made.id, now, mayBeNamed],
    );
    return { pass: made, place: next, created: true };
  });
  if (pass) {
    await recordAudit({
      actorUserId: userId,
      action: 'founding.accepted',
      subjectType: 'company',
      subjectId: companyId,
      detail: { place, mayBeNamed },
    });
    await tellFoundingOn(pass, mayBeNamed);
  }
  return { place, created };
}

/** Say yes or no to being named, at any time, also after the offer has ended. */
export async function setFoundingNaming(
  actor: { userId: number; companyId: number },
  mayBeNamed: boolean,
  { now = new Date() }: At = {},
): Promise<void> {
  const { rowCount } = await sqlPool().query(
    `UPDATE founding_places SET may_be_named = $2, naming_chosen_at = $3, updated_at = now()
     WHERE company_id = $1 AND may_be_named <> $2`,
    [actor.companyId, mayBeNamed, now],
  );
  if (!rowCount) {
    if (!(await getFoundingPlace(actor.companyId))) throw errors.notFound();
    return;
  }
  await recordAudit({
    actorUserId: actor.userId,
    action: mayBeNamed ? 'founding.naming_allowed' : 'founding.naming_withdrawn',
    subjectType: 'company',
    subjectId: actor.companyId,
  });
}

// --- answers to applicants ---------------------------------------------------------------

/** The end of the fifth working day after somebody applied. Public holidays are not known here. */
export function replyBy(appliedAt: Date): Date {
  let day = indiaDate(appliedAt);
  for (let left: number = FOUNDING.replyDays; left > 0;) {
    day = indiaDate(new Date(midnight(day).getTime() + DAY_MS));
    if (isWeekday(day)) left -= 1;
  }
  return dayAfter(day);
}

/**
 * How each founding company answers, from the records: an answer is a message, a new stage, an
 * interview or an offer. Applications the candidate took back are left out.
 */
export async function loadReplies(
  companyIds: number[],
  { now = new Date() }: At = {},
): Promise<Map<number, Replies>> {
  const { rows } = await sqlPool().query<{
    companyId: number;
    appliedAt: Date;
    answeredAt: Date | null;
  }>(
    `SELECT a.company_id AS "companyId", a.created_at AS "appliedAt",
       LEAST(
         (SELECT min(m.created_at) FROM application_messages m
          WHERE m.application_id = a.id AND m.sender_side = 'hiring'),
         (SELECT min(e.occurred_at) FROM application_events e
          WHERE e.application_id = a.id AND e.kind = 'stage_changed' AND e.stage <> 'new')
       ) AS "answeredAt"
     FROM applications a
     JOIN founding_places f ON f.company_id = a.company_id AND a.created_at >= f.accepted_at
     LEFT JOIN pitch_outreach o ON o.pitch_id = a.pitch_id
     WHERE a.company_id = ANY($1::int[])
       AND coalesce(o.stage, '') NOT IN ('closed', 'withdrawn')`,
    [companyIds],
  );
  const all = new Map(companyIds.map((id) => [id, { due: 0, inTime: 0, waiting: 0 }]));
  for (const { companyId, appliedAt, answeredAt } of rows) {
    const mine = all.get(companyId);
    const by = replyBy(appliedAt);
    if (!mine) continue;
    const isInTime = answeredAt !== null && answeredAt < by;
    if (!isInTime && by > now) continue;
    mine.due += 1;
    if (isInTime) mine.inTime += 1;
    if (answeredAt === null) mine.waiting += 1;
  }
  return all;
}

// --- the end -----------------------------------------------------------------------------

/** Two weeks before the last day, once, whatever else the team has. */
export async function remindFounding(now: Date): Promise<PassRow[]> {
  const { rows } = await sqlPool().query<PassRow>(
    `WITH due AS (
       UPDATE founding_places f SET reminded_at = $1, updated_at = now()
       FROM plan_passes p
       WHERE p.id = f.pass_id AND f.reminded_at IS NULL AND f.ended_at IS NULL
         AND p.ends_at > $1 AND p.ends_at <= $2
       RETURNING f.pass_id)
     SELECT ${PASS_COLUMNS} FROM plan_passes WHERE id IN (SELECT pass_id FROM due)`,
    [now, new Date(now.getTime() + FOUNDING.remindDaysBefore * DAY_MS)],
  );
  for (const pass of rows) await tellFoundingEnds(pass);
  return rows;
}

// --- for staff only: these check nobody ------------------------------------------------------

export interface FoundingRow extends FoundingPlace {
  companyName: string;
  endReason: EndReason | null;
  replies: Replies;
}

export async function listFounding({ now = new Date() }: At = {}): Promise<FoundingRow[]> {
  const { rows } = await sqlPool().query<Omit<FoundingRow, 'replies'>>(
    `SELECT ${PLACE_COLUMNS}, c.name AS "companyName", f.end_reason AS "endReason"
     FROM founding_places f JOIN plan_passes p ON p.id = f.pass_id
     JOIN companies c ON c.id = f.company_id ORDER BY f.place`,
  );
  const replies = await loadReplies(
    rows.map((row) => row.companyId),
    { now },
  );
  return rows.map((row) => ({
    ...row,
    replies: replies.get(row.companyId) ?? { due: 0, inTime: 0, waiting: 0 },
  }));
}

/** End it today. What was made with it stays, and a pass that was to follow moves up. */
export async function endFounding(
  companyId: number,
  { by, reason, now = new Date() }: { by: string; reason: EndReason; now?: Date },
): Promise<void> {
  const pass = await inSqlTransaction(async (tx) => {
    await lockKey(tx, ownerKey({ companyId }));
    const place = first(
      await tx.query<{ passId: number }>(
        `SELECT pass_id AS "passId" FROM founding_places
         WHERE company_id = $1 AND ended_at IS NULL FOR UPDATE`,
        [companyId],
      ),
    );
    const grant = place ? await lockPass(tx, place.passId) : null;
    if (!grant?.endsAt || grant.endsAt <= now) {
      throw errors.conflict('The founding offer of this company has ended already.');
    }
    await moveUpAfter(tx, grant, await daysLeft(tx, grant, now));
    await tx.query('UPDATE plan_passes SET ends_at = $2, updated_at = now() WHERE id = $1', [
      grant.id,
      now,
    ]);
    await tx.query(
      `UPDATE founding_places SET ended_at = $2, ended_by = $3, end_reason = $4, updated_at = now()
       WHERE company_id = $1`,
      [companyId, now, by, reason],
    );
    return grant;
  });
  await tellFoundingEnded(pass, reason);
}
