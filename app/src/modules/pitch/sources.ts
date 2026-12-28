import type { CompanyRecord } from '@/modules/companies';
import type { ConfirmedProfile } from '@/modules/profile';
import type { CompanyResearch, KnownFact } from '@/modules/research';
import type { RoleDetail } from '@/modules/roles';
import { profileSourceText } from './resume';
import type { EvidenceSource } from './types';

/**
 * Everything a pitch may quote from: the candidate's confirmed profile, the job post,
 * the company facts on file and the company's own pages. Only the profile text is ours;
 * the rest came from outside and is handled as untrusted text everywhere.
 */

const POSTING_CHARS = 12_000;
const PAGE_CHARS = 8000;

const httpsOnly = (url: string | null) => (url?.startsWith('https://') ? url.slice(0, 500) : null);

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return 'company site';
  }
}

const PAGE_KIND_LABEL = { home: 'Home page', about: 'About', blog: 'Blog', careers: 'Careers' };

export function buildSources(input: {
  profile: ConfirmedProfile;
  role: RoleDetail;
  company: CompanyRecord | null;
  research: CompanyResearch | null;
  /** Lines of public pages, kept from somebody's interview preparation. */
  facts?: KnownFact[];
}): EvidenceSource[] {
  const { profile, role, company, research, facts = [] } = input;
  // Writing to a company with no posting: there is no job post to quote from.
  const posting: EvidenceSource[] = role.isDirect
    ? []
    : [
        {
          id: 'job_post',
          kind: 'job_post',
          label: `Job post: ${role.title}`.slice(0, 200),
          url: httpsOnly(role.applyUrl),
          fetchedAt: role.lastSeenAt,
          text: `Title: ${role.title}\nCompany: ${role.companyName}\n\n${role.descriptionText}`.slice(
            0,
            POSTING_CHARS,
          ),
        },
      ];
  const sources: EvidenceSource[] = [
    {
      id: 'profile',
      kind: 'profile',
      label: 'Your confirmed profile',
      url: null,
      fetchedAt: null,
      text: profileSourceText(profile),
    },
    ...posting,
  ];

  if (company) {
    const facts: string[] = [];
    const add = (label: string, value: string | boolean | null) => {
      if (value === null) return;
      facts.push(`${label}: ${typeof value === 'boolean' ? (value ? 'yes' : 'no') : value}`);
    };
    add('Industry', company.facts.industry.value);
    add('Funding stage', company.facts.fundingStage.value);
    add('Company size (people)', company.facts.sizeBand.value);
    add('Headquarters', company.facts.hqLocation.value);
    add('Hires in India', company.facts.hasIndiaPresence.value);
    if (facts.length > 0) {
      sources.push({
        id: 'company_facts',
        kind: 'company_facts',
        label: `Company facts on file for ${company.name}`.slice(0, 200),
        url: null,
        fetchedAt: null,
        text: [`Company: ${company.name}`, ...facts].join('\n'),
      });
    }
  }

  for (const page of research?.pages ?? []) {
    const url = httpsOnly(page.url);
    if (!url || page.text.trim() === '') continue;
    sources.push({
      id: `page-${page.id}`,
      kind: 'web_page',
      label: `${hostOf(url)}: ${page.title ?? PAGE_KIND_LABEL[page.kind]}`.slice(0, 200),
      url,
      fetchedAt: page.fetchedAt,
      text: page.text.slice(0, PAGE_CHARS),
    });
  }

  for (const [index, fact] of facts.entries()) {
    const url = httpsOnly(fact.url);
    if (!url) continue;
    sources.push({
      id: `news-${index + 1}`,
      kind: 'web_page',
      label: `${hostOf(url)}: ${fact.title}`.slice(0, 200),
      url,
      fetchedAt: fact.foundAt,
      text: fact.quote,
    });
  }
  return sources;
}
