import { z } from 'zod';
import { errors } from '@/lib/errors';
import { readInput, typedText } from '@/lib/typed-text';
import { isPlainHttpsLink } from '@/lib/web-link';
import { registrableDomain } from '@/modules/hiring';
import { deleteSite, loadSites, putSite } from './queries';
import { isOnSite, knownSiteAt, siteOf, type JobSiteKind } from './sites';

/** The job sites a person uses, with a link to their own profile there if they like. */

const MOST_SITES = 30;

const schema = z.object({
  site: typedText(300, 'the job site'),
  profileUrl: typedText(400, 'the link').default(''),
});

const asUrl = (text: string): URL | null => {
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    url.protocol = 'https:';
    return isPlainHttpsLink(url.href) ? url : null;
  } catch {
    return null;
  }
};

/** One of the known sites by its key, or any other by its address. */
function readSite(text: string): JobSiteKind {
  const byKey = siteOf(text.toLowerCase());
  const url = byKey ? null : asUrl(text);
  const known = url ? knownSiteAt(url.hostname) : null;
  const domain = byKey && byKey.key.includes('.') ? byKey.key : url?.hostname;
  if (byKey && !byKey.key.includes('.')) return byKey;
  if (known) return known;
  const own = domain ? registrableDomain(domain) : null;
  const site = own ? (knownSiteAt(own) ?? siteOf(own)) : null;
  if (!site) throw errors.validation('Paste the address of the job site, like “example.com”.');
  return site;
}

export async function saveSite(userId: number, input: unknown): Promise<{ site: string }> {
  const typed = readInput(schema, input);
  const site = readSite(typed.site);
  let profileUrl: string | null = null;
  if (typed.profileUrl) {
    const url = asUrl(typed.profileUrl);
    if (!url || !isOnSite(url.hostname, site)) {
      throw errors.validation(
        `That is not a page on ${site.name}. Paste the link to your profile there.`,
      );
    }
    // What follows "?" on a copied link says who shared it, and never which profile it is.
    profileUrl = `https://${url.hostname}${url.pathname}`;
  }
  const mine = await loadSites(userId);
  if (mine.length >= MOST_SITES && !mine.some((one) => one.site === site.key)) {
    throw errors.conflict(`You can keep ${MOST_SITES} job sites. Take one off first.`);
  }
  await putSite(userId, { site: site.key, profileUrl });
  return { site: site.key };
}

export async function removeSite(userId: number, site: unknown): Promise<void> {
  await deleteSite(userId, readInput(z.string().max(100), site));
}
