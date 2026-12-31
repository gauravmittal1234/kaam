import type { RunnerSite } from './contract';
import { APPLY_SITES, SITES_HERE } from './sites';

/** The sites that Chrome lets us open. Whether they are on is for Rolish to say. */
export async function allowedSites(): Promise<RunnerSite[]> {
  const allowed = await Promise.all(
    SITES_HERE.map((key) =>
      chrome.permissions.contains({ origins: [...APPLY_SITES[key].origins] }).catch(() => false),
    ),
  );
  return SITES_HERE.filter((_, index) => allowed[index]);
}
