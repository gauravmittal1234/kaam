import type { RunnerSite } from './contract';
import { APPLY_SITES, SITE_KEYS } from './sites';

/** The sites that Chrome lets us open. Whether they are on is for Rolish to say. */
export async function allowedSites(): Promise<RunnerSite[]> {
  const allowed = await Promise.all(
    SITE_KEYS.map((key) =>
      chrome.permissions.contains({ origins: [...APPLY_SITES[key].origins] }).catch(() => false),
    ),
  );
  return SITE_KEYS.filter((_, index) => allowed[index]);
}
