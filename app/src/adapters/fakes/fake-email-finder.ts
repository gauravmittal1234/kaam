import type { EmailFinderPort, EmailFinderQuery, FoundEmail } from '@/ports/email-finder';

/** Finds only the addresses a test put in. */
export class FakeEmailFinder implements EmailFinderPort {
  private readonly known = new Map<string, FoundEmail>();

  set(
    companyDomain: string,
    fullName: string,
    email: string,
    confidence: FoundEmail['confidence'] = 'high',
    isVerified = false,
  ): void {
    this.known.set(this.key({ companyDomain, fullName }), { email, confidence, isVerified });
  }

  async findWorkEmail(query: EmailFinderQuery): Promise<FoundEmail | null> {
    return this.known.get(this.key(query)) ?? null;
  }

  private key(query: EmailFinderQuery): string {
    return `${query.companyDomain.toLowerCase()}|${query.fullName.trim().toLowerCase()}`;
  }
}
