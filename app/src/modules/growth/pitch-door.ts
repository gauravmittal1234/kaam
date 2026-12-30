import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { first, sqlPool } from '@/lib/db/tx';
import { getPublicPage } from '@/modules/outreach/page';
import { isPageToken } from './rules';
import { pitchArrivals } from './schema';

/**
 * A pitch brings the company. Somebody at the company opens the page of a pitch, presses the way in,
 * signs in on the hiring side and has their work email checked as always. Then the pitch they came
 * with stands on top of their applicants.
 *
 * It gives access to nothing. What stands on top is the page they came from, which they could open
 * already, and only while it is up and their checked company is the one it was sent to. Which
 * applications a team can read is decided in the hiring module, as before.
 */

export const PITCH_LANDING = '/hiring/applicants';

/** Is there a page at this address now? For the way in, before anything is remembered. */
export async function isPitchPage(token: string): Promise<boolean> {
  return isPageToken(token) && (await getPublicPage(token)) !== null;
}

/** The company's name on the page they came from, for the sign-in screen: it was on that page. */
export async function companyOfPitchPage(token: string | undefined): Promise<string | null> {
  return isPageToken(token) ? ((await getPublicPage(token))?.companyName ?? null) : null;
}

/** They signed in on the hiring side with the page still in hand. */
export async function recordPitchArrival(
  userId: number,
  token: string | undefined,
  { now = new Date() }: { now?: Date } = {},
): Promise<boolean> {
  if (!isPageToken(token)) return false;
  const { rowCount } = await sqlPool().query(
    `INSERT INTO pitch_arrivals (user_id, pitch_id, company_id, arrived_at, updated_at)
     SELECT u.id, p.id, p.company_id, $3, $3
     FROM pitch_outreach o
     JOIN pitches p ON p.id = o.pitch_id
     JOIN users c ON c.id = o.user_id AND c.deleted_at IS NULL
     JOIN users u ON u.id = $1 AND u.kind = 'hiring' AND u.deleted_at IS NULL
     WHERE o.page_token = $2 AND o.is_page_enabled AND o.page_published_at IS NOT NULL
     ON CONFLICT (user_id, pitch_id) DO UPDATE SET closed_at = NULL, updated_at = excluded.updated_at`,
    [userId, token, now],
  );
  return (rowCount ?? 0) > 0;
}

/**
 * After a work email was checked: note who came by a pitch, and say where to go. Null when they
 * did not come by one that was sent to the company they are now at.
 */
export async function joinFromPitch(userId: number): Promise<string | null> {
  await settleJoins(userId);
  const found = first(
    await sqlPool().query(
      `SELECT 1 FROM pitch_arrivals a JOIN users u ON u.id = a.user_id
         AND u.is_work_email_verified AND u.company_id = a.company_id
       WHERE a.user_id = $1 AND a.pitch_id IS NOT NULL AND a.closed_at IS NULL LIMIT 1`,
      [userId],
    ),
  );
  return found ? PITCH_LANDING : null;
}

/** Everybody whose check passed after they came, or one person. Safe to run again. */
export async function settleJoins(userId: number | null = null): Promise<void> {
  await sqlPool().query(
    `UPDATE pitch_arrivals a
     SET joined_at = h.work_email_verified_at, updated_at = now(),
       is_first_there = NOT EXISTS (
         SELECT 1 FROM users o JOIN hiring_profiles oh ON oh.user_id = o.id
         WHERE o.company_id = a.company_id AND o.id <> a.user_id
           AND oh.work_email_verified_at < h.work_email_verified_at)
     FROM users u JOIN hiring_profiles h ON h.user_id = u.id
     WHERE a.user_id = u.id AND a.joined_at IS NULL AND u.is_work_email_verified
       AND u.company_id = a.company_id AND h.work_email_verified_at >= a.arrived_at
       AND ($1::int IS NULL OR a.user_id = $1)`,
    [userId],
  );
}

export interface PitchCameWith {
  arrivalId: number;
  token: string;
  candidateName: string;
  roleTitle: string;
  companyName: string;
  title: string | null;
  sentAt: Date;
  /** It is among the team's applicants too, by the ordinary rule. */
  applicationId: number | null;
}

/** What stands on top for this person alone. */
export async function getPitchCameWith(actor: {
  userId: number;
  companyId: number;
}): Promise<PitchCameWith | null> {
  return first(
    await sqlPool().query<PitchCameWith>(
      `SELECT a.id AS "arrivalId", o.page_token AS token, o.page_candidate_name AS "candidateName",
         o.page_role_title AS "roleTitle", o.page_company_name AS "companyName",
         o.page_case_study_title AS title, o.page_published_at AS "sentAt",
         (SELECT x.id FROM applications x WHERE x.pitch_id = a.pitch_id AND x.company_id = $2)
           AS "applicationId"
       FROM pitch_arrivals a
       JOIN pitch_outreach o ON o.pitch_id = a.pitch_id
         AND o.is_page_enabled AND o.page_published_at IS NOT NULL
       JOIN users c ON c.id = o.user_id AND c.deleted_at IS NULL
       JOIN users u ON u.id = a.user_id AND u.is_work_email_verified AND u.company_id = $2
       WHERE a.user_id = $1 AND a.company_id = $2 AND a.closed_at IS NULL
       ORDER BY a.updated_at DESC, a.id DESC LIMIT 1`,
      [actor.userId, actor.companyId],
    ),
  );
}

export async function closePitchCameWith(userId: number, arrivalId: number): Promise<void> {
  await getDb()
    .update(pitchArrivals)
    .set({ closedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(pitchArrivals.id, arrivalId),
        eq(pitchArrivals.userId, userId),
        isNull(pitchArrivals.closedAt),
      ),
    );
}

/** Whether the part for the company belongs on the page for this reader. */
export async function mayOfferDoor(
  token: string,
  viewer: {
    kind: string;
    companyId: number | null;
    isWorkEmailVerified: boolean;
  } | null,
): Promise<boolean> {
  if (!viewer) return true;
  if (viewer.kind !== 'hiring') return false;
  if (!viewer.isWorkEmailVerified || viewer.companyId === null) return true;
  // Already at another company: nothing here is for them.
  const row = first(
    await sqlPool().query<{ companyId: number }>(
      `SELECT p.company_id AS "companyId" FROM pitch_outreach o JOIN pitches p ON p.id = o.pitch_id
       WHERE o.page_token = $1`,
      [token],
    ),
  );
  return row?.companyId === viewer.companyId;
}
