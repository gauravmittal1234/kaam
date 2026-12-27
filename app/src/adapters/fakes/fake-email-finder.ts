import type {
  EmailFinderPort,
  EmailFinderQuery,
  FindPeopleQuery,
  FoundEmail,
  FoundPerson,
} from '@/ports/email-finder';

/** Finds only the addresses and people a test put in. */
export class FakeEmailFinder implements EmailFinderPort {
  private readonly known = new Map<string, FoundEmail>();
  private people: { companyDomain: string; person: FoundPerson }[] = [];
  /** Every search for people that was made. */
  readonly searches: FindPeopleQuery[] = [];
  /** Set to make every search for people fail with it. */
  failure: Error | null = null;

  set(
    companyDomain: string,
    fullName: string,
    email: string,
    confidence: FoundEmail['confidence'] = 'high',
    isVerified = false,
  ): void {
    this.known.set(this.key({ companyDomain, fullName }), { email, confidence, isVerified });
  }

  /** The address defaults to first.last at the domain. */
  addPerson(
    companyDomain: string,
    person: Pick<FoundPerson, 'fullName' | 'position' | 'department'> & Partial<FoundPerson>,
  ): void {
    this.people.push({
      companyDomain,
      person: {
        email: `${person.fullName.toLowerCase().replace(/\s+/g, '.')}@${companyDomain}`,
        seniority: null,
        confidence: 'high',
        isVerified: false,
        provenance: 'worked_out',
        sourceUrl: null,
        ...person,
      },
    });
  }

  clearPeople(): void {
    this.people = [];
  }

  async findWorkEmail(query: EmailFinderQuery): Promise<FoundEmail | null> {
    return this.known.get(this.key(query)) ?? null;
  }

  async findPeople(query: FindPeopleQuery): Promise<FoundPerson[]> {
    this.searches.push(query);
    if (this.failure) throw this.failure;
    return this.people
      .filter(
        ({ companyDomain, person }) =>
          companyDomain === query.companyDomain &&
          query.departments.some((department) => department === person.department),
      )
      .slice(0, query.limit)
      .map(({ person }) => person);
  }

  private key(query: EmailFinderQuery): string {
    return `${query.companyDomain.toLowerCase()}|${query.fullName.trim().toLowerCase()}`;
  }
}
