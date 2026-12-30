import { listRefundsSent } from '@/modules/ledger';
import { listAllowances, type Allowance, type Owner } from './allowance';
import { listMade, type Made } from './made';
import { getOpenPurchase, listPasses, referenceOf, type PassRow } from './passes';
import type { FeatureKey } from './plans';

export interface PlanPage {
  allowances: Allowance[];
  passes: PassRow[];
  /** The one that runs now and ends last. */
  running: PassRow | null;
  /** They went to pay and no payment was seen yet. */
  open: PassRow | null;
  made: { key: FeatureKey; items: Made[] }[];
}

/** Everything the plan page of one owner shows. */
export async function loadPlanPage(
  owner: Owner,
  { now = new Date() }: { now?: Date } = {},
): Promise<PlanPage> {
  const [allowances, passes, open] = await Promise.all([
    listAllowances(owner, { now }),
    listPasses(owner),
    getOpenPurchase(owner, { now }),
  ]);
  const made = await Promise.all(
    allowances
      .filter((one) => one.usedThisMonth > 0)
      .map(async ({ feature }) => ({
        key: feature.key,
        items: await listMade(owner, feature.key, { now }),
      })),
  );
  return { allowances, passes, running: runningPass(passes, now), open, made };
}

export const isRunning = (pass: PassRow, now: Date): boolean =>
  pass.status === 'active' && pass.endsAt !== null && pass.endsAt > now;

export const runningPass = (passes: PassRow[], now: Date): PassRow | null =>
  passes
    .filter((pass) => isRunning(pass, now))
    .sort((a, b) => Number(b.endsAt) - Number(a.endsAt))[0] ?? null;

/** Has the payment service taken the refund? Until then it is only decided. */
export const isRefundSent = async (passId: number): Promise<boolean> =>
  (await listRefundsSent(referenceOf(passId))).length > 0;
