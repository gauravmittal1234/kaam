import { getCompany, type CompanyRecord } from '@/modules/companies';
import { getConfirmedProfile, type ConfirmedProfile } from '@/modules/profile';
import { getCompanyResearch, getKnownFacts, type CompanyResearch } from '@/modules/research';
import { getRole, type RoleDetail } from '@/modules/roles';
import { NO_POSTING_LINE } from './direct';
import type { PitchRow } from './queries';
import { resumeCheckLines, resumeCheckUnits } from './resume';
import type { DocKind } from './schema';
import { buildSources } from './sources';
import { documentUnits } from './text';
import type { EvidenceSource, UnitRef } from './types';

/** What a pitch is written from and checked against, loaded once per piece of work. */
export interface PitchContext {
  profile: ConfirmedProfile;
  role: RoleDetail;
  company: CompanyRecord | null;
  research: CompanyResearch | null;
  sources: EvidenceSource[];
}

/** Null when the profile or the role is gone. `research` defaults to what is stored. */
export async function loadContext(
  pitch: Pick<PitchRow, 'userId' | 'roleId' | 'companyId'>,
  research?: CompanyResearch | null,
): Promise<PitchContext | null> {
  const [profile, role, company] = await Promise.all([
    getConfirmedProfile(pitch.userId),
    getRole(pitch.roleId, pitch.userId),
    getCompany(pitch.companyId),
  ]);
  if (!profile || !role) return null;
  const [pages, facts] = await Promise.all([
    research === undefined ? getCompanyResearch(pitch.companyId) : research,
    company ? getKnownFacts(company) : [],
  ]);
  return {
    profile,
    role,
    company,
    research: pages,
    sources: buildSources({ profile, role, company, research: pages, facts }),
  };
}

/** Added by the program to every email the AI drafts: it is true of every pitch that is sent. */
export const ATTACHMENT_LINE = 'A one-page case study and my resume are attached.';

const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
/** Exactly the greeting the program writes: "Hello," or "Hi" and one first name. */
const GREETING = /^(Hello|Hi [^\s,.:;!?]{1,40}),$/;

/** The greeting for a person, by first name; "Hello," when there is no usable name. */
export function greetingLine(fullName: string | null | undefined): string {
  const line = `Hi ${fullName?.trim().split(/\s+/)[0] ?? ''},`;
  return GREETING.test(line) ? line : 'Hello,';
}

/** The email with its greeting changed, or null when the candidate wrote their own opening. */
export function withGreeting(body: string, greeting: string): string | null {
  const [first = '', ...rest] = body.split('\n');
  return GREETING.test(first.trim()) ? [greeting, ...rest].join('\n') : null;
}

/**
 * Lines that are never sent to the AI: the greeting, the sign-off with the candidate's name
 * and the lines about the attachments and about no posting, which the program itself writes.
 */
export function isExemptUnit(text: string, profile: ConfirmedProfile): boolean {
  const folded = fold(text).replace(/[,.]$/, '');
  if (folded === fold(profile.fullName)) return true;
  if (folded === fold(profile.fullName.split(/\s+/)[0] ?? '')) return true;
  if (text.trim() === ATTACHMENT_LINE || text.trim() === NO_POSTING_LINE) return true;
  return GREETING.test(text.trim());
}

/** The employers and schools in a profile: a sentence that names one is about the record. */
export function recordNames(profile: ConfirmedProfile): string[] {
  return [
    ...profile.experience.map((entry) => entry.company),
    ...profile.education.map((entry) => entry.institution),
  ].filter((name): name is string => typeof name === 'string' && name.trim() !== '');
}

/** The units of a document that the claims check covers, in reading order. */
export function trackedUnits(
  kind: DocKind,
  document: { title: string | null; body: string },
  profile: ConfirmedProfile,
): string[] {
  if (kind === 'resume') return resumeCheckLines(document.body);
  return documentUnits(kind, document).filter((unit) => !isExemptUnit(unit, profile));
}

/** The same units as the claims check takes them: a resume highlight comes with its job. */
export function checkedUnits(
  kind: DocKind,
  document: { title: string | null; body: string },
  profile: ConfirmedProfile,
): UnitRef[] {
  if (kind === 'resume') {
    return resumeCheckUnits(document.body, profile).map((unit) => ({ doc: kind, ...unit }));
  }
  return trackedUnits(kind, document, profile).map((text) => ({ doc: kind, text }));
}
