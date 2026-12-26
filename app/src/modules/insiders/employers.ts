/**
 * Employers whose people cannot be insiders. Staff of the government, public sector
 * companies and public sector banks are public servants: money for access could fall under
 * the Prevention of Corruption Act (research note, section 5). Regulators are added for the
 * same reason. This list cannot be complete, so the insider also has to say it themselves
 * (`INSIDER_TERMS.employerNotExcluded`), and Rolish can suspend a profile.
 *
 * Written from public knowledge on 27 Dec 2026, not from an official register.
 */

/** Endings only public bodies can hold. */
const PUBLIC_ENDINGS = ['gov.in', 'nic.in', 'mil.in', 'gov', 'mil', 'govt.in', 'res.in'];

const PUBLIC_DOMAINS = [
  // Public sector banks, insurers and financial institutions
  'sbi.co.in',
  'pnb.co.in',
  'bankofbaroda.com',
  'bankofbaroda.co.in',
  'bankofindia.co.in',
  'canarabank.com',
  'unionbankofindia.com',
  'unionbankofindia.bank',
  'indianbank.co.in',
  'indianbank.in',
  'centralbank.co.in',
  'centralbankofindia.co.in',
  'iob.in',
  'iobnet.co.in',
  'ucobank.com',
  'ucobank.co.in',
  'mahabank.co.in',
  'psb.co.in',
  'licindia.com',
  'licindia.in',
  'sidbi.in',
  'nabard.org',
  'eximbankindia.in',
  // Regulators
  'rbi.org.in',
  'irdai.org.in',
  // Public sector companies
  'ongc.co.in',
  'indianoil.in',
  'bharatpetroleum.in',
  'hpcl.in',
  'gail.co.in',
  'ntpc.co.in',
  'powergrid.in',
  'nhpc.nic.in',
  'coalindia.in',
  'sail.in',
  'bhel.in',
  'hal-india.co.in',
  'bel.co.in',
  'bel-india.in',
  'bsnl.co.in',
  'mtnl.net.in',
  'irctc.com',
  'ircon.org',
  'rites.com',
  'nhai.org',
  'engineersindia.com',
  'nmdc.co.in',
  'oilindia.in',
];

const PUBLIC_NAMES =
  /\b(ministry of|department of|government of|govt\.? of|state bank of|reserve bank of|municipal (corporation|council)|nagar nigam|police|high court|supreme court|public service commission|railways?)\b/i;

const sitsUnder = (domain: string, parent: string) =>
  domain === parent || domain.endsWith(`.${parent}`);

export function isExcludedEmployer(company: { name: string; domain: string | null }): boolean {
  const domain = company.domain?.toLowerCase() ?? '';
  return (
    PUBLIC_ENDINGS.some((ending) => sitsUnder(domain, ending)) ||
    PUBLIC_DOMAINS.some((known) => sitsUnder(domain, known)) ||
    PUBLIC_NAMES.test(company.name)
  );
}
