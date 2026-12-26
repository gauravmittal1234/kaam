/**
 * Which addresses can prove someone works at a company.
 *
 * A work email proves a person at a company only when its domain is the company's own.
 * Personal mail providers and throwaway-address services are never accepted. Both lists
 * are maintained by hand here; add to them when a new one turns up.
 */

/** Personal mail providers. An address here says nothing about an employer. */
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
]);

/** Services that hand out throwaway addresses. */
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
 * Endings under which anyone can register a name, so "name.ending" is the smallest unit
 * that belongs to one organisation. Single-label endings (.com, .in, .example) need no
 * entry. This is a short hand-kept list, not the full public-suffix list.
 */
const TWO_PART_ENDINGS: ReadonlySet<string> = new Set([
  'co.in',
  'net.in',
  'org.in',
  'firm.in',
  'gen.in',
  'ind.in',
  'ac.in',
  'edu.in',
  'res.in',
  'gov.in',
  'nic.in',
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'ltd.uk',
  'plc.uk',
  'me.uk',
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'co.nz',
  'org.nz',
  'com.sg',
  'edu.sg',
  'com.my',
  'com.hk',
  'com.cn',
  'com.tw',
  'co.jp',
  'ne.jp',
  'or.jp',
  'co.kr',
  'co.id',
  'co.th',
  'com.ph',
  'com.pk',
  'com.bd',
  'com.np',
  'com.lk',
  'co.za',
  'co.ke',
  'com.ng',
  'com.eg',
  'com.sa',
  'com.tr',
  'co.il',
  'com.br',
  'com.mx',
  'com.ar',
  'com.co',
]);

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function labelsOf(domain: string): string[] | null {
  const labels = domain.trim().toLowerCase().replace(/\.$/, '').split('.');
  if (labels.length < 2 || labels.length > 10) return null;
  return labels.every((label) => LABEL.test(label)) ? labels : null;
}

/** The part of an address after the @, lower case. Null when it is not a usable domain. */
export function domainOfEmail(email: string): string | null {
  const at = email.lastIndexOf('@');
  if (at < 1) return null;
  const labels = labelsOf(email.slice(at + 1));
  return labels ? labels.join('.') : null;
}

/**
 * The smallest part of a domain that belongs to one organisation:
 * "mail.eu.harbourline.co.in" → "harbourline.co.in". Null when there is none.
 */
export function registrableDomain(domain: string): string | null {
  const labels = labelsOf(domain);
  if (!labels) return null;
  const lastTwo = labels.slice(-2).join('.');
  const keep = TWO_PART_ENDINGS.has(lastTwo) ? 3 : 2;
  if (labels.length < keep) return null;
  return labels.slice(-keep).join('.');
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
  return names.some((name) => FREE_MAIL_DOMAINS.has(name) || DISPOSABLE_MAIL_DOMAINS.has(name));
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
