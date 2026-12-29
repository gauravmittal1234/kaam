import { arePlansOn, listAllowances, type Owner } from './allowance';
import { listPasses } from './passes';
import { countOf } from './plans';
import { lastDayOf, planName } from './words';

/** One line for the account page: what they have, and what is left. Null while there are no plans. */
export async function loadPlanLine(
  owner: Owner,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ text: string; isOnPass: boolean } | null> {
  if (!arePlansOn(now)) return null;
  const [allowances, passes] = await Promise.all([
    listAllowances(owner, { now }),
    listPasses(owner),
  ]);
  const last = passes
    .filter((pass) => pass.status === 'active' && pass.endsAt && pass.endsAt > now)
    .sort((a, b) => Number(b.endsAt) - Number(a.endsAt))[0];
  const left = allowances.flatMap((one) =>
    one.left === null ? [] : [countOf(one.feature, one.left)],
  );
  const what = last ? `${planName(last)}, until the end of ${lastDayOf(last)}` : 'Free';
  return {
    isOnPass: last !== undefined,
    text: left.length > 0 ? `${what}. ${left.join(' and ')} left.` : `${what}, with no limits.`,
  };
}
