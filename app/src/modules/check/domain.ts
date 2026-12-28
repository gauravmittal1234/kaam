import { domainToUnicode } from 'node:url';
import { domainBelongsTo, isPersonalOrDisposable, registrableDomain } from '@/modules/hiring';
import { isJobSite } from '@/modules/reach';
import { likeness, type Likeness } from './lookalike';
import type { KnownCompany } from './queries';
import type { Finding } from './types';

const LIKE: Record<Likeness, string> = {
  ending: 'It has the same name with another ending.',
  words: 'It is the company’s name with something added.',
  letters: 'The spelling is almost the same.',
  inside: 'The company’s name is in it, but only the end of an address says whose it is.',
};
const ASK =
  'Some companies use more than one domain, so ask them through their own website before you reply.';

const site = (company: KnownCompany) => company.domains[0] as string;
const siteLink = (company: KnownCompany) => ({
  href: `https://${site(company)}`,
  label: `Open ${site(company)}`,
});

/** What the domain of an email address, or of a link, says. Null when it is no domain at all. */
export function judgeDomain(
  host: string,
  what: 'email' | 'link',
  known: KnownCompany[],
  /** A company whose name is in the message. */
  named: KnownCompany | null,
): Finding | null {
  const base = registrableDomain(host);
  if (!base) return null;
  const isEmail = what === 'email';
  const thing = isEmail ? 'This email address' : 'This link';
  /** Another alphabet is written out, so that its letters cannot pass for Latin ones. */
  const shown = domainToUnicode(host) === host ? host : `${host} (written in another alphabet)`;
  const theirs = named
    ? ` The message names ${named.name}. If it is meant to be from them, their own website is ${site(named)}, and this is not on it.`
    : '';
  const link = named ? { link: siteLink(named) } : {};

  if (isEmail && isPersonalOrDisposable(host)) {
    return {
      tone: 'care',
      title: `${base} is open to anyone`,
      text: `Anyone can get an address there in minutes. It does not show where the sender works.${theirs}`,
      source: 'Published lists of free and throwaway email services',
      ...link,
    };
  }
  const isShared = isJobSite(base);
  const own = known.find((company) =>
    company.domains.some((domain) => domainBelongsTo(host, domain)),
  );
  if (own && (isEmail || !isShared)) {
    return {
      tone: 'found',
      title: `${thing} is on ${own.name}’s own domain`,
      text: isEmail
        ? `${base} belongs to ${own.name}. A sender’s address can be faked, so before you share anything, find the same job on ${site(own)}.`
        : `${base} belongs to ${own.name}. We did not open the page itself.`,
      source: `The website we have on record for ${own.name}`,
      link: siteLink(own),
    };
  }
  if (isShared) {
    return {
      tone: 'unknown',
      title: `We cannot tell who is behind ${base}`,
      text: `Many companies and people use ${base}, so it does not show who ${isEmail ? 'wrote to you' : 'made this page'}. Look for the same job on the company’s own website.${theirs}`,
      source: 'Our list of sites that many companies share. We did not open it.',
      ...link,
    };
  }
  for (const company of known) {
    for (const domain of company.domains) {
      const like = likeness(host, domain);
      if (!like) continue;
      return {
        tone: 'care',
        title: `${shown} is not the website we know for ${company.name}`,
        text: `Theirs is ${domain}. ${LIKE[like]} ${ASK}`,
        source: `The website we have on record for ${company.name}`,
        link: siteLink(company),
      };
    }
  }
  return {
    tone: 'unknown',
    title: `We do not know ${shown}`,
    text: `It is not the domain of any company on our list, which is short.${theirs || ' Search for the company yourself, and compare the address of its website with this one.'}`,
    source: 'The companies Rolish has on record',
    ...link,
  };
}
