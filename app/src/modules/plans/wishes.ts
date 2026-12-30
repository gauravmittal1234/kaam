import { sqlPool } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { paymentsMode } from '@/lib/payments-mode';
import { arePlansOn, audienceOf, type Owner } from './allowance';
import { tellOnSale } from './notices';
import { planOf, PLANS } from './plans';

/**
 * While payments are not open, somebody can say which pass they would buy. Nothing is sold or
 * charged: it is a line that says who to write to, once, when passes can really be bought.
 */

/** People written to in one run of the worker. The next run, a minute later, takes the rest. */
const TOLD_AT_ONCE = 50;

/** Asking twice is asking once. */
export async function addWish(
  userId: number,
  owner: Owner,
  planKey: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const plan = typeof planKey === 'string' ? planOf(planKey) : undefined;
  if (!arePlansOn(now) || plan?.audience !== audienceOf(owner)) {
    throw errors.notFound('That pass was not found.');
  }
  if (paymentsMode() !== 'off') {
    throw errors.conflict('Passes can be bought now. Open this page again.');
  }
  await sqlPool().query(
    `INSERT INTO plan_wishes (user_id, company_id, plan, wished_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING`,
    [userId, 'companyId' in owner ? owner.companyId : null, plan.key, now],
  );
}

/** The plans this person or team asked about, by their key. */
export async function listWishes(owner: Owner): Promise<string[]> {
  const { rows } = await sqlPool().query<{ plan: string }>(
    'userId' in owner
      ? 'SELECT plan FROM plan_wishes WHERE user_id = $1 AND company_id IS NULL'
      : 'SELECT plan FROM plan_wishes WHERE company_id = $1',
    ['userId' in owner ? owner.userId : owner.companyId],
  );
  return rows.map(({ plan }) => plan);
}

/** For the staff desk: how many asked for each pass, and how many of them were told since. */
export async function countWishes(): Promise<
  { plan: string; name: string; asked: number; told: number }[]
> {
  const { rows } = await sqlPool().query<{ plan: string; asked: number; told: number }>(
    `SELECT plan, count(*)::int AS asked, count(told_at)::int AS told
     FROM plan_wishes GROUP BY plan`,
  );
  return PLANS.map(({ key, name }) => {
    const row = rows.find(({ plan }) => plan === key);
    return { plan: key, name, asked: row?.asked ?? 0, told: row?.told ?? 0 };
  });
}

/**
 * Real payments are open: write to everybody who waits, one email a person. They are marked first,
 * so that a run that stops half way never writes to anybody twice.
 */
export async function tellWishes(now: Date): Promise<number> {
  if (!arePlansOn(now) || paymentsMode() !== 'live') return 0;
  const { rows } = await sqlPool().query<{ userId: number; companyId: number | null }>(
    `UPDATE plan_wishes SET told_at = $1, updated_at = now()
     WHERE told_at IS NULL AND user_id IN (
       SELECT DISTINCT user_id FROM plan_wishes WHERE told_at IS NULL ORDER BY user_id LIMIT $2)
     RETURNING user_id AS "userId", company_id AS "companyId"`,
    [now, TOLD_AT_ONCE],
  );
  const people = new Map(rows.map((wish) => [wish.userId, wish]));
  for (const wish of people.values()) await tellOnSale(wish);
  return people.size;
}
