import { isDisposableEmailDomain } from 'disposable-email-domains-js';
import publishedFreeMail from 'email-providers/all.json';
import { parse } from 'tldts';

/**
 * Which addresses can prove someone works at a company.
 *
 * A work email proves a person at a company only when its domain is the company's own.
 * Three published lists decide that, all shipped as data in npm packages and read from
 * disk, never fetched while running: the public-suffix list with its private section
 * (`tldts`: endings such as .co.in, and hosts such as github.io that hand a name to
 * anyone), personal mail providers (`email-providers`) and throwaway-address services
 * (`disposable-email-domains-js`). Update the packages to update the lists. The two short
 * lists below add what the published ones miss. Where there is doubt the address is refused.
 */

/** Personal mail providers, added by hand. An address here says nothing about an employer. */
export const FREE_MAIL_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'outlook.in',
  'hotmail.com',
  'hotmail.co.uk',
  'hotmail.in',
  'live.com',
  'live.in',
  'msn.com',
  'yahoo.com',
  'yahoo.in',
  'yahoo.co.in',
  'yahoo.co.uk',
  'ymail.com',
  'rocketmail.com',
  'proton.me',
  'protonmail.com',
  'protonmail.ch',
  'pm.me',
  'icloud.com',
  'me.com',
  'mac.com',
  'rediffmail.com',
  'rediff.com',
  'aol.com',
  'zoho.com',
  'zohomail.com',
  'zohomail.in',
  'mail.com',
  'email.com',
  'gmx.com',
  'gmx.net',
  'gmx.de',
  'yandex.com',
  'yandex.ru',
  'mail.ru',
  'fastmail.com',
  'fastmail.fm',
  'hey.com',
  'tutanota.com',
  'tuta.io',
  'tutamail.com',
  'hushmail.com',
  'inbox.com',
  'indiatimes.com',
  'sify.com',
  'in.com',
  'qq.com',
  '163.com',
  '126.com',
  'naver.com',
  'duck.com',
  'skiff.com',
  'tuta.com',
  // Indian internet providers' customer mailboxes.
  'bsnl.in',
  'bsnl.co.in',
  'dataone.in',
  'vsnl.com',
  'vsnl.net',
  'airtelmail.in',
  'mtnl.net.in',
]);

/** Services that hand out throwaway addresses, added by hand. */
export const DISPOSABLE_MAIL_DOMAINS: ReadonlySet<string> = new Set([
  'mailinator.com',
  'guerrillamail.com',
  'guerrillamail.net',
  'guerrillamail.org',
  'sharklasers.com',
  'grr.la',
  '10minutemail.com',
  '10minutemail.net',
  'tempmail.com',
  'temp-mail.org',
  'temp-mail.io',
  'tempmailo.com',
  'tempail.com',
  'throwawaymail.com',
  'yopmail.com',
  'yopmail.fr',
  'getnada.com',
  'nada.email',
  'trashmail.com',
  'trashmail.net',
  'maildrop.cc',
  'dispostable.com',
  'fakeinbox.com',
  'mailnesia.com',
  'mintemail.com',
  'mohmal.com',
  'emailondeck.com',
  'spamgourmet.com',
  'mytemp.email',
  'moakt.com',
  'tmpmail.org',
  'tmpmail.net',
  'burnermail.io',
  'mailcatch.com',
  'inboxkitten.com',
  'discard.email',
  'mailsac.com',
  'anonaddy.me',
  'simplelogin.com',
  '33mail.com',
]);

/**
 * Endings set aside for documentation and tests (RFC 2606). They are not on the
 * public-suffix list and no mail can ever reach them; our fictional companies use them.
 */
const RESERVED_ENDINGS: ReadonlySet<string> = new Set(['example', 'test']);

const PUBLISHED_FREE_MAIL: ReadonlySet<string> = new Set(publishedFreeMail);

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function labelsOf(domain: string): string[] | null {
  const labels = domain.trim().toLowerCase().replace(/\.$/, '').split('.');
  if (labels.length < 2 || labels.length > 10) return null;
  return labels.every((label) => LABEL.test(label)) ? labels : null;
}

/**
 * The mailbox behind an address: "bob+2@acme.in" is delivered to "bob@acme.in". Dots stay: at a
 * company they make another address. The index in 20261231_1440 has the same rule.
 */
export const mailboxOf = (email: string): string =>
  email
    .trim()
    .toLowerCase()
    .replace(/^([^+@]+)\+[^@]*@/, '$1@');

/** The part of an address after the @, lower case. Null when it is not a usable domain. */
export function domainOfEmail(email: string): string | null {
  const at = email.lastIndexOf('@');
  if (at < 1) return null;
  const labels = labelsOf(email.slice(at + 1));
  return labels ? labels.join('.') : null;
}

/**
 * The smallest part of a domain that belongs to one organisation:
 * "mail.eu.harbourline.co.in" → "harbourline.co.in". Null when there is none: the
 * domain is itself a shared ending, or its ending is on no list.
 */
export function registrableDomain(domain: string): string | null {
  const labels = labelsOf(domain);
  if (!labels) return null;
  if (RESERVED_ENDINGS.has(labels.at(-1) as string)) return labels.slice(-2).join('.');
  const known = parse(labels.join('.'), { allowPrivateDomains: true });
  // An ending on no list at all is refused rather than guessed at.
  if (!known.isIcann && !known.isPrivate) return null;
  return known.domain;
}

/** Each domain a mail domain sits under, itself first, down to its registrable domain. */
export function domainAndParents(domain: string): string[] {
  const labels = labelsOf(domain);
  const base = registrableDomain(domain);
  if (!labels || !base) return [];
  const depth = base.split('.').length;
  const names: string[] = [];
  for (let start = 0; labels.length - start >= depth; start += 1) {
    names.push(labels.slice(start).join('.'));
  }
  return names;
}

/** True for a personal mail provider, a throwaway service, or a sub-domain of either. */
export function isPersonalOrDisposable(domain: string): boolean {
  const names = domainAndParents(domain);
  if (names.length === 0) return true;
  return names.some(
    (name) =>
      FREE_MAIL_DOMAINS.has(name) ||
      DISPOSABLE_MAIL_DOMAINS.has(name) ||
      PUBLISHED_FREE_MAIL.has(name) ||
      isDisposableEmailDomain(name),
  );
}

/**
 * Does a mail domain belong to a company whose stored domain is `companyDomain`? Only
 * the same domain or a sub-domain of it does. Whole labels are compared, so a name that
 * merely ends with or resembles the company's domain never matches.
 */
export function domainBelongsTo(mailDomain: string, companyDomain: string): boolean {
  const mail = labelsOf(mailDomain);
  const company = labelsOf(companyDomain);
  if (!mail || !company || mail.length < company.length) return false;
  const tail = mail.slice(mail.length - company.length);
  return tail.every((label, index) => label === company[index]);
}
