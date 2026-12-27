import type { ClaimView } from './types';

/** On the company's own site: its domain, or a part of it such as its blog. */
export function isOnOwnSite(url: string | null, domain: string | null): boolean {
  const own = domain
    ?.trim()
    .toLowerCase()
    .replace(/^www\./, '');
  if (!own || !url?.startsWith('https://') || !URL.canParse(url)) return false;
  const { hostname } = new URL(url);
  return hostname === own || hostname.endsWith(`.${own}`);
}

/**
 * Whether a reader of the pitch page sees where a claim was read. Only what the company itself
 * has published: its job post, or a page of its own site. Never the candidate's profile, facts
 * on file or somebody else's site.
 */
export function isShownOnPage(
  claim: Pick<ClaimView, 'doc' | 'status' | 'sourceKind' | 'sourceUrl' | 'quote'>,
  companyDomain: string | null,
): boolean {
  if (claim.doc !== 'case_study' || claim.status !== 'supported' || !claim.quote) return false;
  if (claim.sourceKind === 'job_post') return true;
  return claim.sourceKind === 'web_page' && isOnOwnSite(claim.sourceUrl, companyDomain);
}
