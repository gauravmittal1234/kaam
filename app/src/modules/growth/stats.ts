import { sqlPool } from '@/lib/db/tx';

/** The loops in numbers, by week in India, for Rolish staff. Counts only: no names, no ids. */
export const LOOP_COUNTS = [
  'pitchPages',
  'companiesJoined',
  'rolesShared',
  'shareOpened',
  'shareCame',
  'shareApplied',
  'invitesOpened',
  'friendsJoined',
  'firstPitches',
  'vouches',
  'vouchesShown',
] as const;
export type LoopCount = (typeof LOOP_COUNTS)[number];
export type GrowthWeek = Record<LoopCount, number> & { start: string };

/** Each count is rows of one table at one moment. Constants of this file, never input. */
const SOURCES: Record<LoopCount, [table: string, at: string, where?: string]> = {
  pitchPages: ['outreach_events', 'occurred_at', "kind = 'link_viewed'"],
  companiesJoined: ['pitch_arrivals', 'joined_at', 'is_first_there'],
  rolesShared: ['role_shares', 'shared_at'],
  shareOpened: ['role_share_visits', 'visited_at'],
  shareCame: ['role_share_arrivals', 'arrived_at'],
  shareApplied: ['role_share_arrivals', 'applied_at'],
  invitesOpened: ['friend_link_visits', 'visited_at'],
  friendsJoined: ['friend_joins', 'joined_at'],
  firstPitches: ['friend_joins', 'first_pitch_at'],
  vouches: ['vouches', 'created_at'],
  vouchesShown: ['vouches', 'decided_at', "status = 'shown'"],
};

export const WEEKS_SHOWN = 8;

export async function listGrowthWeeks({ now = new Date() }: { now?: Date } = {}): Promise<
  GrowthWeek[]
> {
  const columns = LOOP_COUNTS.map((key) => {
    const [table, at, where] = SOURCES[key];
    return `(SELECT count(*)::int FROM ${table}
      WHERE ${at} >= w.from_at AND ${at} < w.from_at + interval '7 days'
      ${where ? `AND ${where}` : ''}) AS "${key}"`;
  });
  const { rows } = await sqlPool().query<GrowthWeek>(
    `WITH w AS (SELECT day AT TIME ZONE 'Asia/Kolkata' AS from_at, to_char(day, 'YYYY-MM-DD') AS start
       FROM generate_series(
         date_trunc('week', $1::timestamptz AT TIME ZONE 'Asia/Kolkata') - make_interval(weeks => $2),
         date_trunc('week', $1::timestamptz AT TIME ZONE 'Asia/Kolkata'), interval '7 days') AS day)
     SELECT w.start, ${columns.join(', ')} FROM w ORDER BY w.start DESC`,
    [now, WEEKS_SHOWN - 1],
  );
  return rows;
}
