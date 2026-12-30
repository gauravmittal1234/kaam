import { sql } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb, type DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { fromIndiaClock, indiaDate, writeDay } from '@/lib/india-time';
import { paymentsMode } from '@/lib/payments-mode';
import {
  countOf,
  featureOf,
  readyFeatures,
  type Audience,
  type Extras,
  type Feature,
  type FeatureKey,
} from './plans';

/**
 * May this person or team do this now, and how much is left? `getAllowance` answers for a screen;
 * `takeOne` asks the same and counts it, inside the transaction that does the thing.
 *
 * It is about what is free and what a pass adds. The limits for 24 hours in each module are
 * something else and stay: they stop a mistake or misuse, and are the same for everybody.
 */

/** A candidate, or the company a hiring team acts for. */
export type Owner = { userId: number } | { companyId: number };

export interface PassLeft {
  passId: number;
  /** The founding offer, and nothing that was paid for. */
  isGrant: boolean;
  endsAt: Date;
  limit: number;
  left: number;
}

export interface Allowance {
  feature: Feature;
  isAllowed: boolean;
  /** Null: there is no monthly limit for them. */
  left: number | null;
  free: { limit: number; left: number };
  /** The passes that add to it now, the one that ends first before the others. */
  passes: PassLeft[];
  /** The first day of next month in India, "2027-02-01": when free starts again. */
  freeAgainOn: string;
  /** Used since the first of this month, free ones and those of a pass together. */
  usedThisMonth: number;
}

interface Standing {
  /** They were here before plans were. */
  isFromBefore: boolean;
  freeUsed: Map<string, number>;
  usedThisMonth: Map<string, number>;
  passes: {
    id: number;
    isGrant: boolean;
    endsAt: Date;
    extras: Extras;
    used: Map<string, number>;
  }[];
}

/** Has the first day of plans come? Until then there are no pages, links or limits. */
export function arePlansOn(now: Date = new Date()): boolean {
  const from = getConfig().plansOpenFrom;
  return from !== null && indiaDate(now) >= from;
}

export const audienceOf = (owner: Owner): Audience => ('userId' in owner ? 'candidate' : 'hiring');

export const ownerKey = (owner: Owner): string =>
  'userId' in owner ? `plan-owner:user:${owner.userId}` : `plan-owner:company:${owner.companyId}`;

export const midnight = (day: string): Date => {
  const at = fromIndiaClock(`${day}T00:00`);
  if (!at) throw new Error(`"${day}" is not a day.`);
  return at;
};

export function monthOf(now: Date): { start: Date; next: string } {
  const [year = 0, month = 0] = indiaDate(now).split('-').map(Number);
  const first = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-01`;
  return {
    start: midnight(first(year, month)),
    next: month === 12 ? first(year + 1, 1) : first(year, month + 1),
  };
}

async function loadStanding(tx: DbOrTx, owner: Owner, now: Date): Promise<Standing> {
  const from = getConfig().plansOpenFrom;
  const opened = from ? midnight(from) : now;
  const mine =
    'userId' in owner
      ? sql`user_id = ${owner.userId} AND company_id IS NULL`
      : sql`company_id = ${owner.companyId}`;
  const before = await tx.execute<{ yes: boolean }>(
    'userId' in owner
      ? sql`SELECT EXISTS (SELECT 1 FROM users WHERE id = ${owner.userId} AND created_at < ${opened}) AS yes`
      : sql`SELECT EXISTS (SELECT 1 FROM users WHERE company_id = ${owner.companyId}
              AND is_work_email_verified AND created_at < ${opened}) AS yes`,
  );
  const passes = await tx.execute<{ id: number; kind: string; endsAt: number; extras: Extras }>(sql`
    SELECT id, kind, (extract(epoch FROM ends_at) * 1000)::float8 AS "endsAt", extras FROM plan_passes
    WHERE ${mine} AND status = 'active'
      AND (kind = 'granted' OR is_live = ${paymentsMode() === 'live'})
      AND starts_at <= ${now} AND ends_at > ${now}
    ORDER BY ends_at, id`);
  const used = await tx.execute<{
    feature: string;
    passId: number | null;
    n: number;
    month: number;
  }>(sql`
    SELECT feature, pass_id AS "passId", count(*)::int AS n,
      count(*) FILTER (WHERE used_at >= ${monthOf(now).start})::int AS month
    FROM plan_uses
    WHERE ${mine} AND (pass_id IS NOT NULL OR used_at >= ${monthOf(now).start})
    GROUP BY feature, pass_id`);
  const usedFrom = (passId: number | null) =>
    new Map(used.rows.filter((row) => row.passId === passId).map((row) => [row.feature, row.n]));
  const usedThisMonth = new Map<string, number>();
  for (const { feature, month } of used.rows) {
    usedThisMonth.set(feature, (usedThisMonth.get(feature) ?? 0) + month);
  }
  return {
    isFromBefore: before.rows[0]?.yes ?? false,
    usedThisMonth,
    freeUsed: usedFrom(null),
    passes: passes.rows.map((pass) => ({
      id: pass.id,
      isGrant: pass.kind === 'granted',
      endsAt: new Date(pass.endsAt),
      extras: pass.extras,
      used: usedFrom(pass.id),
    })),
  };
}

function allowanceFrom(feature: Feature, standing: Standing | null, now: Date): Allowance {
  const { key, freePerMonth: limit } = feature;
  const freeAgainOn = monthOf(now).next;
  const usedThisMonth = standing?.usedThisMonth.get(key) ?? 0;
  if (!standing || !feature.isReady || (feature.isFromBefore && standing.isFromBefore)) {
    const free = { limit, left: limit };
    return { feature, isAllowed: true, left: null, free, passes: [], freeAgainOn, usedThisMonth };
  }
  const free = { limit, left: Math.max(0, limit - (standing.freeUsed.get(key) ?? 0)) };
  const passes = standing.passes
    .filter((pass) => (pass.extras[key] ?? 0) > 0)
    .map((pass) => {
      const most = pass.extras[key] ?? 0;
      return {
        passId: pass.id,
        isGrant: pass.isGrant,
        endsAt: pass.endsAt,
        limit: most,
        left: Math.max(0, most - (pass.used.get(key) ?? 0)),
      };
    });
  const left = passes.reduce((sum, pass) => sum + pass.left, free.left);
  return { feature, isAllowed: left > 0, left, free, passes, freeAgainOn, usedThisMonth };
}

interface At {
  now?: Date;
}
interface Taking extends At {
  /** For something already under way that must be finished: with none left it goes on, uncounted. */
  mayGoOver?: boolean;
  /** False: this one is not counted, and goes on with none left. Asked with what they have now. */
  isCounted?: (allowance: Allowance) => boolean;
  /** One more sentence for when there is none left. */
  also?: (allowance: Allowance) => string | null;
}

/** For a screen. It counts nothing. */
export async function getAllowance(
  owner: Owner,
  key: FeatureKey,
  { now = new Date() }: At = {},
): Promise<Allowance> {
  const standing = arePlansOn(now) ? await loadStanding(getDb(), owner, now) : null;
  return allowanceFrom(featureOf(key), standing, now);
}

/** Everything that is counted for them, in the order of the page. */
export async function listAllowances(
  owner: Owner,
  { now = new Date() }: At = {},
): Promise<Allowance[]> {
  const standing = arePlansOn(now) ? await loadStanding(getDb(), owner, now) : null;
  return readyFeatures(audienceOf(owner)).map((feature) => allowanceFrom(feature, standing, now));
}

/** Was this one counted already? Then doing it again uses up nothing more. */
export async function wasCounted(
  owner: { userId: number },
  key: FeatureKey,
  reference: string,
): Promise<boolean> {
  const { rows } = await getDb().execute(sql`
    SELECT 1 FROM plan_uses
    WHERE user_id = ${owner.userId} AND feature = ${key} AND reference = ${reference}`);
  return rows.length > 0;
}

/** What a person reads when there is none left: what is used, when more comes, what stays. */
export function noneLeftText({ feature, free, passes, freeAgainOn }: Allowance): string {
  const used = `${free.limit} free ${free.limit === 1 ? feature.one : feature.many}`;
  const more = passes.length > 0 ? ' and everything in your pass' : '';
  const next = countOf(feature, free.limit);
  return `This month’s ${used}${more} ${free.limit === 1 && !more ? 'is' : 'are'} used. ${next} more ${free.limit === 1 ? 'comes' : 'come'} on ${writeDay(freeAgainOn)}. ${feature.stays}`;
}

/**
 * Before work that costs money and is counted only when it is done: why there is none left, or null.
 */
export async function whyNoneLeft(owner: Owner, key: FeatureKey, at: At = {}) {
  const allowance = await getAllowance(owner, key, at);
  return allowance.isAllowed ? null : noneLeftText(allowance);
}

/**
 * Count one, or refuse with words for the screen. Call it inside the transaction that makes the
 * thing, after the module's own checks: when that is rolled back, nothing was used. `reference`
 * names the thing ("pitch:12"), and the same one is never counted twice.
 *
 * What is free this month goes first, then the pass that ends soonest.
 */
export async function takeOne(
  tx: DbOrTx,
  owner: Owner,
  key: FeatureKey,
  reference: string,
  { now = new Date(), mayGoOver = false, isCounted, also }: Taking = {},
): Promise<void> {
  const feature = featureOf(key);
  if (!arePlansOn(now) || !feature.isReady) return;
  if (feature.audience !== audienceOf(owner)) throw new Error(`${key} is not for them.`);
  // One at a time for each owner, so two at once cannot both take the last one.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${ownerKey(owner)}, 0))`);
  const userId = 'userId' in owner ? owner.userId : null;
  const companyId = 'companyId' in owner ? owner.companyId : null;
  const earlier = await tx.execute(sql`
    SELECT 1 FROM plan_uses WHERE feature = ${key} AND reference = ${reference}
      AND ${userId === null ? sql`company_id = ${companyId}` : sql`user_id = ${userId}`}`);
  if (earlier.rows.length > 0) return;
  const allowance = allowanceFrom(feature, await loadStanding(tx, owner, now), now);
  if (allowance.left === null || isCounted?.(allowance) === false) return;
  if (!allowance.isAllowed) {
    if (mayGoOver) return;
    throw errors.rateLimited(
      [noneLeftText(allowance), also?.(allowance)].filter(Boolean).join(' '),
    );
  }
  const pass = allowance.free.left > 0 ? null : allowance.passes.find((one) => one.left > 0);
  await tx.execute(sql`
    INSERT INTO plan_uses (user_id, company_id, feature, reference, pass_id, used_at)
    VALUES (${userId}, ${companyId}, ${key}, ${reference}, ${pass?.passId ?? null}, ${now})`);
}
