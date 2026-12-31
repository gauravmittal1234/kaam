import { sql, type SQL } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { remember } from '@/lib/remember';
import { abroadOf } from './abroad';

/**
 * Which open jobs are worth scoring for one candidate, when there are too many to score them
 * all. Chosen in the database from what is short: title, kind of work, level, places and age. The
 * order is about that of the score, so what is left out would have come last.
 */

export interface RoleWishes {
  titles: {
    /** The kind of work it names. Null: none we know. */
    family: string | null;
    /** Its words without the level: "product manager". */
    words: string[];
    /** Other names of the same job. */
    names: string[];
  }[];
  /** In the spelling of `INDIA_CITIES`. */
  cities: string[];
  /** Places abroad, as postings write them. Empty for most people. See `namesAbroad`. */
  abroad?: string[];
  isOpenToRemote: boolean;
  /** 0 to 6: of the titles they asked for, and the one usual for their years. */
  levels: number[];
  years: number | null;
}

/** With no more open jobs than this, every one is scored. */
export const MOST_SCORED = 1500;
/** One in five of them may be the right kind of work in another place: to show what is near. */
const ELSEWHERE = 1 / 5;

/** Open jobs, further postings of one among them, at these places abroad. */
const placedAbroad = (names: string[]): SQL => sql`
  SELECT coalesce(l.duplicate_of_role_id, l.id) FROM roles l
  INNER JOIN role_locations a ON a.role_id = l.id AND a.deleted_at IS NULL AND NOT a.is_india
  WHERE l.closed_at IS NULL AND l.owner_user_id IS NULL
    AND a.name IN (SELECT unnest(${sql.param(names)}::text[]))`;

/**
 * The jobs matching may look at: open, shown, nobody's own, and in India or perhaps remote. For
 * somebody who asked for places abroad also the jobs there, and no others abroad.
 */
const matchable = (abroad: string[]): SQL => sql`r.closed_at IS NULL
  AND r.duplicate_of_role_id IS NULL
  AND r.owner_user_id IS NULL AND (r.india_fit <> 'elsewhere' OR r.id IN (
    SELECT d.duplicate_of_role_id FROM roles d
    WHERE d.closed_at IS NULL AND d.duplicate_of_role_id IS NOT NULL
      AND d.india_fit <> 'elsewhere')
    ${abroad.length > 0 ? sql`OR r.id IN (${placedAbroad(abroad)})` : sql``})`;

const readAbroad = remember(abroadOf, 5000);

/**
 * The words that open postings use for these cities ("London, United Kingdom") and countries.
 * There are some two thousand different ones in the world, read only for who asked for one.
 */
export async function namesAbroad(places: string[]): Promise<string[]> {
  if (places.length === 0) return [];
  const wanted = new Set(places);
  const { rows } = await getDb().execute<{ name: string }>(sql`
    SELECT DISTINCT name FROM role_locations WHERE deleted_at IS NULL AND NOT is_india`);
  return rows.flatMap(({ name }) => {
    const { cities, countries } = readAbroad(name);
    return [...cities, ...countries].some((place) => wanted.has(place)) ? [name] : [];
  });
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A title in small letters, every other sign a space, with one at each end. */
const PLAIN = sql`' ' || regexp_replace(lower(r.title), '[^[:alnum:]+#&]+', ' ', 'g') || ' '`;

/** How much of one wished title a job's title has, from 0 to 1. As in `scoreRole`. */
function shareOf({ family, words, names }: RoleWishes['titles'][number]): SQL {
  const has = (word: string) =>
    sql`(CASE WHEN position(${` ${word} `} IN k.plain) > 0 THEN 1.0 ELSE 0 END)`;
  const shared =
    words.length > 0 ? sql`(${sql.join(words.map(has), sql` + `)}) / ${words.length}` : sql`0.0`;
  const covered =
    names.length > 0
      ? sql`GREATEST(${shared}, CASE WHEN k.plain ~ ${` (${names.map(escape).join('|')})s? `}
          THEN 0.9 ELSE 0 END)`
      : shared;
  const byWords = sql`CASE WHEN ${covered} >= 0.5 THEN 0.8 * ${covered} ELSE 0 END`;
  return family === null
    ? sql`(${byWords})`
    : sql`(CASE WHEN k.family = 'health' AND ${covered} = 0 THEN 0
        WHEN k.family = ${family} THEN 0.5 + 0.5 * ${covered}
        WHEN k.family IS NULL THEN ${byWords} ELSE 0 END)`;
}

/** Null: there are few enough to score every one in India or remote, and no other is wanted. */
export async function chooseRoleIds(
  wishes: RoleWishes,
  now: Date,
  most = MOST_SCORED,
): Promise<number[] | null> {
  const db = getDb();
  const abroad = wishes.abroad ?? [];
  const isAbroad = abroad.length > 0;
  const MATCHABLE = matchable(abroad);
  const { rows: counted } = await db.execute<{ count: number }>(
    sql`SELECT count(*)::int AS count FROM (
      SELECT 1 FROM roles r WHERE ${MATCHABLE} LIMIT ${most + 1}) few`,
  );
  if ((counted[0]?.count ?? 0) <= most) {
    if (!isAbroad) return null;
    const { rows: all } = await db.execute<{ id: number }>(
      sql`SELECT r.id FROM roles r WHERE ${MATCHABLE} AND r.provider <> 'direct' ORDER BY r.id`,
    );
    return all.map((row) => row.id);
  }
  if (wishes.titles.length === 0) return [];
  const elsewhere = Math.floor(most * ELSEWHERE);

  const title = sql`GREATEST(${sql.join(wishes.titles.map(shareOf), sql`, `)})`;
  const levels = wishes.levels.length > 0 ? wishes.levels : [2];
  const steps = sql`LEAST(${sql.join(
    levels.map((level) => sql`abs(coalesce(k.level, 2) - ${level}::int)`),
    sql`, `,
  )})`;
  // Two years short is a job for somebody else.
  const short =
    wishes.years === null
      ? sql`0`
      : sql`CASE WHEN k.years_min >= ${wishes.years + 2}::int THEN 25 ELSE 0 END`;
  const families = wishes.titles.map(({ family }) => family);
  // Of another kind than all they asked for: its title could never count.
  const ofKind = families.includes(null)
    ? sql`true`
    : sql`(f.family IS NULL OR f.family = ANY(${sql.param(families)}::text[]))`;
  const age = sql`EXTRACT(epoch FROM ${now.toISOString()}::timestamptz
    - coalesce(k.posted_at, k.first_seen_at)) / 86400`;
  const { rows } = await db.execute<{ id: number }>(sql`
    WITH placed AS MATERIALIZED (
      SELECT coalesce(l.duplicate_of_role_id, l.id) AS id FROM roles l
      WHERE l.closed_at IS NULL AND (
        l.id IN (SELECT role_id FROM role_locations
          WHERE deleted_at IS NULL AND india_city = ANY(${sql.param(wishes.cities)}::text[]))
        OR (${wishes.isOpenToRemote} AND l.india_fit IN ('remote_india', 'remote_unclear')))
      ${isAbroad ? sql`UNION ${placedAbroad(abroad)}` : sql``}
    ), kinds AS MATERIALIZED (
      SELECT r.id, r.posted_at, r.first_seen_at, f.family, f.level, f.years_min, ${PLAIN} AS plain
      FROM roles r
      INNER JOIN companies c ON c.id = r.company_id AND c.deleted_at IS NULL
      LEFT JOIN role_facts f ON f.role_id = r.id
      WHERE ${MATCHABLE} AND r.provider <> 'direct' AND ${ofKind}
    ), judged AS (
      SELECT k.id, ${title} AS title, k.id IN (SELECT id FROM placed) AS is_placed,
        -- In India, and the posting names no city we know: it may be theirs, unless every place
        -- they asked for is abroad.
        ${!isAbroad || wishes.cities.length > 0} AND NOT EXISTS (SELECT 1 FROM role_locations l WHERE l.role_id = k.id
          AND l.deleted_at IS NULL AND l.india_city IS NOT NULL) AS is_open,
        15 * GREATEST(0, 1 - 0.4 * ${steps}) - ${short}
          - CASE WHEN ${age} > 180 THEN 30 WHEN ${age} > 45 THEN 15 ELSE 0 END AS rest,
        coalesce(k.posted_at, k.first_seen_at) AS at
      FROM kinds k
    ), ordered AS (
      SELECT id, is_placed OR is_open AS is_near, row_number() OVER (
        PARTITION BY is_placed OR is_open
        ORDER BY 35 * title + CASE WHEN is_placed THEN 15 ELSE 7 END + rest DESC, at DESC, id DESC
      ) AS place
      FROM judged WHERE title > 0
    )
    SELECT id FROM ordered
    WHERE place <= CASE WHEN is_near THEN ${most - elsewhere}::int
      ELSE ${elsewhere}::int END
    ORDER BY id`);
  return rows.map((row) => row.id);
}
