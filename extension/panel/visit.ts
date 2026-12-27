import { safeLinkedInUrl } from './linkedin';

/**
 * What one click on the toolbar button tells the panel: the address of a LinkedIn profile, or
 * that the page was something else. Any other address is dropped here and kept nowhere.
 */
export interface Visit {
  profileUrl: string | null;
  /** Tells two clicks on the same profile apart. */
  at: number;
}

/** Kept in Chrome's session storage: in memory, for this browser session, per window. */
export const visitKey = (windowId: number): string => `visit:${windowId}`;

/**
 * A profile's own pages (/in/asha/details/…) count as the profile, and what follows a "?" is
 * dropped first: links from emails carry hundreds of characters of tracking there.
 */
export function visitOf(tabUrl: string | undefined, now = Date.now()): Visit {
  const [, profile] = /^(https:\/\/[^/?#]+\/in\/[^/?#]+)/i.exec(tabUrl ?? '') ?? [];
  return { profileUrl: safeLinkedInUrl(profile), at: now };
}

/** The end of the address, as a person reads it: "asha-sample" or "आशा". */
export function shortName(profileUrl: string): string {
  const slug = profileUrl.slice(profileUrl.lastIndexOf('/') + 1);
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}
