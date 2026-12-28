import { domainToASCII } from 'node:url';
import { getConfig } from '@/lib/config';
import { errors } from '@/lib/errors';
import { registrableDomain } from '@/modules/hiring';
import { CAUTION_TEXT, lookOver, onlyLinkIn, readLink } from '@/modules/reach';
import { judgeBoard } from './board';
import { judgeDomain } from './domain';
import { loadKnownCompanies, type KnownCompany } from './queries';
import { HIDDEN, linksIn, redact } from './redact';
import type { CheckResult, Finding, Tone } from './types';

/**
 * "Is this job real?" (/check): facts about a pasted link, message or email address, for someone
 * who has no account. Rules only, no AI. It never gives a verdict on a company or a person, and
 * nothing pasted is stored, logged or put in an address. Off unless CHECK_ENABLED=1.
 */
export type { CheckResult, Finding, Tone } from './types';

export const isCheckOn = (): boolean => getConfig().isCheckOn;

const MAX_LINKS = 3;
const MAX_DOMAINS = 5;
const MIN_MESSAGE = 20;
const ORDER: Tone[] = ['stop', 'care', 'found', 'unknown'];

export async function checkJob(
  pasted: unknown,
  { now = Date.now() }: { now?: number } = {},
): Promise<CheckResult> {
  if (typeof pasted !== 'string')
    throw errors.validation('Paste a message, link or email address.');
  // The browser has done this already. Whatever still comes in is hidden before it is looked at.
  const text = redact(pasted.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')).trim();
  if (!text) throw errors.validation('Paste a message, link or email address.');

  const hosts = mailHostsIn(text);
  const isAddressOnly = /^\S+$/.test(text) && text.includes('@');
  const alone = isAddressOnly ? null : onlyLinkIn(text);
  if (alone && readLink(alone).kind === 'invalid')
    throw errors.validation('That is not a public web address. Check it, or paste the message.');
  if (isAddressOnly && hosts.length === 0)
    throw errors.validation('That is not a full email address. Check the part after the @.');
  const links = [...new Set([...(alone ? [alone] : []), ...linksIn(text)])];
  if (links.length === 0 && hosts.length === 0 && text.length < MIN_MESSAGE)
    throw errors.validation('That is too short to check. Paste the whole message.');

  const known = await loadKnownCompanies();
  const named = alone || isAddressOnly ? null : companyNamedIn(text, known);
  const findings: Finding[] = [];
  for (const { kind, quote } of isAddressOnly ? [] : lookOver(text).cautions) {
    // Said below, from the domain itself, along with whose address it is not.
    if (kind === 'personal_mail') continue;
    const tone = kind === 'chat' ? 'care' : 'stop';
    findings.push({ ...CAUTION_TEXT[kind], tone, quote, source: 'The words you pasted' });
  }
  for (const host of hosts) {
    const finding = judgeDomain(host, 'email', known, named);
    if (finding) findings.push(finding);
  }
  findings.push(...(await judgeLinks(links, known, named, now)));
  if (findings.length === 0) {
    findings.push({
      tone: 'unknown',
      title: 'We found none of the warning signs we look for',
      text: 'We looked for a fee, a request for ID or bank details, a move to a chat, and a personal email address. The message has no link or email address we could check.',
      source: 'The words you pasted',
    });
  }
  const seen = new Set<string>();
  const list = findings
    .filter(({ title }) => !seen.has(title) && seen.add(title))
    .sort((a, b) => ORDER.indexOf(a.tone) - ORDER.indexOf(b.tone));
  return { ...sumUp(list), findings: list };
}

async function judgeLinks(
  links: string[],
  known: KnownCompany[],
  named: KnownCompany | null,
  now: number,
): Promise<Finding[]> {
  const findings: Finding[] = [];
  let hasReadBoard = false;
  for (const text of links.slice(0, MAX_LINKS)) {
    const link = readLink(text);
    if (link.kind === 'refused') {
      findings.push({
        tone: 'unknown',
        title: `We cannot check jobs on ${link.site}`,
        text: `${link.site} does not let other services read its jobs, so we did not open the link. Paste the message or the recruiter’s email address here instead, and look for the same job on the company’s own website.`,
        source: 'The address of the link. We did not open it.',
      });
    } else if (link.kind === 'board') {
      // One board for one press: the rest of a long message is not a way to make us read more.
      if (!hasReadBoard) findings.push(await judgeBoard(link, known, now));
      hasReadBoard = true;
    } else if (link.kind === 'page') {
      // A company's own careers page that shows its Greenhouse board.
      const board = known.find(({ domains }) => domains.includes(link.domain))?.board;
      if (link.greenhouseJobId && board?.provider === 'greenhouse' && !hasReadBoard) {
        hasReadBoard = true;
        const jobId = link.greenhouseJobId;
        findings.push(await judgeBoard({ ...link, ...board, kind: 'board', jobId }, known, now));
      } else {
        const finding = judgeDomain(new URL(link.url).hostname, 'link', known, named);
        if (finding) findings.push(finding);
      }
    }
    // A chat link is a warning of its own, found in the words.
  }
  return findings;
}

const MAIL_HOST = new RegExp(
  `${HIDDEN}@((?:[\\p{L}\\p{N}-]{1,63}\\.){1,8}[\\p{L}\\p{N}-]{2,63})`,
  'giu',
);

/** The domains of the email addresses in a text whose first parts are hidden. */
function mailHostsIn(text: string): string[] {
  const hosts = new Set<string>();
  for (const [, written = ''] of text.matchAll(MAIL_HOST)) {
    const labels = domainToASCII(written.toLowerCase()).split('.');
    // "write to x@tidewater.com.Please hurry": the last word is not part of it.
    while (labels.length > 2 && !registrableDomain(labels.join('.'))) labels.pop();
    const host = labels.join('.');
    if (registrableDomain(host)) hosts.add(host);
  }
  return [...hosts].slice(0, MAX_DOMAINS);
}

/** The first company we know whose name stands in the message as a name: whole, with capitals. */
function companyNamedIn(text: string, known: KnownCompany[]): KnownCompany | null {
  let first: { at: number; company: KnownCompany } | null = null;
  for (const company of known) {
    if (company.name.length < 4 || !/^\p{Lu}/u.test(company.name) || !company.domains[0]) continue;
    const name = company.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const at = new RegExp(`(?<![\\p{L}\\p{N}@./-])${name}(?![\\p{L}\\p{N}@-])`, 'u').exec(
      text,
    )?.index;
    if (at !== undefined && (!first || at < first.at)) first = { at, company };
  }
  return first?.company ?? null;
}

const NO_PROOF =
  'Finding nothing does not prove the job is real. Never pay, and check with the company first.';

/** The answer in one look. About what to do, never a verdict on who wrote. */
function sumUp(findings: Finding[]): Pick<CheckResult, 'tone' | 'title' | 'text'> {
  const asked = findings.filter(({ tone }) => tone === 'stop').map(({ title }) => title);
  if (asked.length > 0)
    return {
      tone: 'stop',
      title: 'Do not pay or send documents',
      text: `${
        asked.length > 1 ? 'It asks for money, and for ID or bank details' : asked[0]
      }. Speak to the company first, through its own website.`,
    };
  const signs = findings.filter(({ tone }) => tone === 'care').length;
  if (signs > 0)
    return {
      tone: 'care',
      title: 'Check with the company first',
      text: `We found ${signs === 1 ? '1 thing' : `${signs} things`} to look into. Do not pay or share anything until the company confirms the job.`,
    };
  if (findings.some(({ tone }) => tone === 'found'))
    return { tone: 'found', title: 'We found no warning signs', text: NO_PROOF };
  return { tone: 'unknown', title: 'We could not confirm this job', text: NO_PROOF };
}
