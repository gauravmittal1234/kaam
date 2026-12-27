export interface EmailFinderQuery {
  fullName: string;
  companyDomain: string;
}

/** "web": seen on a public page. "worked_out": from how the company writes its addresses. */
export type AddressProvenance = 'web' | 'worked_out';
export type FinderConfidence = 'high' | 'medium' | 'low';

export interface FoundEmail {
  email: string;
  confidence: FinderConfidence;
  /** True only when the finder itself confirmed the mailbox exists. Absent means not verified. */
  isVerified?: boolean;
  /** Absent: the finder does not say. */
  provenance?: AddressProvenance;
  /** A public page that shows the address, when there is one. */
  sourceUrl?: string | null;
}

export const FINDER_DEPARTMENTS = [
  'executive',
  'it',
  'finance',
  'management',
  'sales',
  'legal',
  'support',
  'hr',
  'marketing',
  'communication',
  'education',
  'design',
  'health',
  'operations',
  'product',
  'research',
  'consulting',
  'administrative',
  'procurement',
] as const;
export type FinderDepartment = (typeof FINDER_DEPARTMENTS)[number];
export type FinderSeniority = 'junior' | 'senior' | 'executive';

export interface FindPeopleQuery {
  companyDomain: string;
  departments: FinderDepartment[];
  /** Empty: any. Without "junior": only people who decide things. */
  seniorities: FinderSeniority[];
  /** Costs more with some services: leave it out unless it is needed. */
  jobTitles?: string[];
  limit: number;
  signal?: AbortSignal;
}

/** Work contact details only. An adapter drops everything else before it returns. */
export interface FoundPerson {
  fullName: string;
  position: string;
  department: string | null;
  seniority: FinderSeniority | null;
  email: string;
  confidence: FinderConfidence;
  isVerified: boolean;
  provenance: AddressProvenance;
  sourceUrl: string | null;
}

export type EmailFinderErrorKind =
  /** This month's credits are used up, here or at the service. */
  'limit_reached' | 'rate_limited' | 'bad_key' | 'refused' | 'unavailable' | 'invalid_answer';

/** Never carries a name, an address or the key. */
export class EmailFinderError extends Error {
  constructor(
    readonly kind: EmailFinderErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'EmailFinderError';
  }
}

export interface EmailFinderPort {
  /** A work email for a named person at a company, or null when none is found. */
  findWorkEmail(query: EmailFinderQuery): Promise<FoundEmail | null>;
  /** People who work at a company, with their work address. Empty when none are known. */
  findPeople(query: FindPeopleQuery): Promise<FoundPerson[]>;
}
