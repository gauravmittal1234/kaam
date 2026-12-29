import type { HiringActor } from './access';
import { getApplication, type ApplicationDetail } from './applications';
import { FEWEST_COMPARED, MOST_COMPARED } from './compare-rules';
import { getScorecards, type Criterion, type ScorecardDesk } from './scorecards';

export interface Compared {
  application: ApplicationDetail;
  desk: ScorecardDesk;
}
export interface Comparison {
  roleId: number;
  roleTitle: string;
  criteria: Criterion[];
  /** In the order they were picked. Nobody is put before anybody else. */
  people: Compared[];
}

/**
 * Two to four people who applied for one role of the caller's company, side by side. Anybody the
 * caller may not read, or who applied for another role than the first, is left out, and with
 * fewer than two left there is nothing to compare.
 */
export async function getComparison(
  actor: HiringActor,
  applicationIds: number[],
): Promise<Comparison | null> {
  const ids = [...new Set(applicationIds)].slice(0, MOST_COMPARED);
  const found = (await Promise.all(ids.map((id) => getApplication(actor, id)))).filter(
    (each) => each !== null,
  );
  const [first] = found;
  if (!first) return null;
  const same = found.filter(({ roleId }) => roleId === first.roleId);
  if (same.length < FEWEST_COMPARED) return null;
  const people = await Promise.all(
    same.map(async (application) => ({
      application,
      desk: await getScorecards(actor, application),
    })),
  );
  return {
    roleId: first.roleId,
    roleTitle: first.roleTitle,
    criteria: people[0]?.desk.criteria ?? [],
    people,
  };
}
