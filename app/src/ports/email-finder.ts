export interface EmailFinderQuery {
  fullName: string;
  companyDomain: string;
}

export interface FoundEmail {
  email: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface EmailFinderPort {
  /** A work email for a named person at a company, or null when none is found. */
  findWorkEmail(query: EmailFinderQuery): Promise<FoundEmail | null>;
}
