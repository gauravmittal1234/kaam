import { sqlPool } from '@/lib/db/tx';
import { paymentsMode } from '@/lib/payments-mode';
import { arePlansOn, audienceOf, type Owner } from './allowance';
import { choosePath, plansFor, readyFeatures, type Audience } from './plans';

export interface Upgrade {
  /** Where a plan is chosen. */
  href: string;
  /** What the shortest pass adds, "12 more pitches". */
  adds: string;
}

/** The first thing on the price page, and how many of it the shortest pass adds. */
export function mainExtra(audience: Audience): string {
  const [main] = readyFeatures(audience);
  const [short] = plansFor(audience).sort((a, b) => a.days - b.days);
  const count = main ? (short?.extras[main.key] ?? 0) : 0;
  if (!main || count === 0) return 'more';
  // "15 new roles" says already that they are more.
  return `${count} ${main.many.startsWith('new ') ? '' : 'more '}${main.many}`;
}

/** What to offer somebody on the free plan. Null: there are no plans yet, or a pass is running. */
export async function getUpgrade(
  owner: Owner,
  { now = new Date() }: { now?: Date } = {},
): Promise<Upgrade | null> {
  if (!arePlansOn(now)) return null;
  const { rowCount } = await sqlPool().query(
    `SELECT 1 FROM plan_passes
     WHERE ${'userId' in owner ? 'user_id = $1 AND company_id IS NULL' : 'company_id = $1'}
       AND status = 'active' AND (kind = 'granted' OR is_live = $2) AND ends_at > $3 LIMIT 1`,
    ['userId' in owner ? owner.userId : owner.companyId, paymentsMode() === 'live', now],
  );
  if (rowCount) return null;
  const audience = audienceOf(owner);
  return { href: choosePath(audience), adds: mainExtra(audience) };
}
