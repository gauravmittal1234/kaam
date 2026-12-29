import { registerJobHandler } from '@/lib/jobs/worker';
import { settleFirstPitches } from './invites';
import { settleJoins } from './pitch-door';
import { settleApplied } from './role-share';

/**
 * The recurring look: who had their work email checked after coming from a pitch, who applied
 * after opening a shared role, and which invited friends sent a first pitch. Each step can be run
 * again, and one failing does not keep the others from running.
 */
export const GROWTH_SWEEP_JOB = 'growth.sweep';

export async function sweepGrowth(): Promise<void> {
  const done = await Promise.allSettled([settleJoins(), settleApplied(), settleFirstPitches()]);
  const failed = done.find((one) => one.status === 'rejected');
  if (failed) throw failed.reason;
}

registerJobHandler(GROWTH_SWEEP_JOB, sweepGrowth);
