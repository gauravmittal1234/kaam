import { and, asc, eq, isNotNull, isNull, notInArray, sql, type SQL } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { companies } from '@/lib/db/schema';
import { enqueueIn } from '@/lib/jobs/queue';
import { COMPANY_LOGO_JOB } from './logos';
import { OWN_TEAM_SOURCE } from './own-words';
import { companyFactSources, type FactField } from './schema';
import type {
  BoardCompany,
  BoardCompanyRef,
  CompanyRecord,
  FactSource,
  SampleCompany,
} from './types';

/** All database access for companies. Removed companies are left out of every read. */

const FACT_COLUMNS: Record<string, FactField> = {
  industry: 'industry',
  fundingStage: 'funding_stage',
  sizeBand: 'size_band',
  hqLocation: 'hq_location',
  hasIndiaPresence: 'has_india_presence',
};

export async function writeBoardCompany(
  input: BoardCompany,
): Promise<{ id: number; created: boolean }> {
  // One writer per board, so two syncs cannot both insert it.
  return writeCompany(
    input,
    `company:board:${input.board.provider}:${input.board.token.toLowerCase()}`,
    and(
      eq(companies.boardProvider, input.board.provider),
      sql`lower(${companies.boardToken}) = ${input.board.token.toLowerCase()}`,
    ),
  );
}

/** Every board on record as "provider/token", including those of companies taken off the list. */
export async function loadKnownBoards(): Promise<Set<string>> {
  const rows = await getDb()
    .select({ provider: companies.boardProvider, token: companies.boardToken })
    .from(companies)
    .where(isNotNull(companies.boardToken));
  return new Set(rows.map((row) => `${row.provider}/${row.token?.toLowerCase()}`));
}

/** A made-up company for sample data. It has no board and is found again by its name. */
export async function writeSampleCompany(
  input: SampleCompany,
): Promise<{ id: number; created: boolean }> {
  return writeCompany(
    { ...input, board: null },
    `company:sample:${input.name.toLowerCase()}`,
    and(eq(companies.name, input.name), isNull(companies.boardProvider)),
  );
}

async function writeCompany(
  input: Omit<BoardCompany, 'board'> & { board: BoardCompany['board'] | null },
  lockKey: string,
  same: SQL | undefined,
): Promise<{ id: number; created: boolean }> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
    const [existing] = await tx
      .select({
        id: companies.id,
        websiteDomain: companies.websiteDomain,
        industry: companies.industry,
        fundingStage: companies.fundingStage,
        sizeBand: companies.sizeBand,
      })
      .from(companies)
      .where(and(same, isNull(companies.deletedAt)))
      .limit(1);
    const values = {
      name: input.name,
      websiteDomain: input.websiteDomain,
      industry: input.industry,
      fundingStage: input.fundingStage,
      sizeBand: input.sizeBand,
      hqLocation: input.hqLocation,
      hasIndiaPresence: input.hasIndiaPresence,
      boardProvider: input.board?.provider ?? null,
      boardToken: input.board?.token ?? null,
    };
    let id: number;
    const sources = { ...input.sources };
    if (existing) {
      id = existing.id;
      // What the company's own people corrected stays: they know it better than our list.
      const own = await tx
        .select({ field: companyFactSources.field })
        .from(companyFactSources)
        .where(
          and(
            eq(companyFactSources.companyId, id),
            eq(companyFactSources.sourceText, OWN_TEAM_SOURCE),
          ),
        );
      for (const { field } of own) {
        if (field === 'industry') values.industry = existing.industry as typeof values.industry;
        else if (field === 'funding_stage')
          values.fundingStage = existing.fundingStage as typeof values.fundingStage;
        else if (field === 'size_band')
          values.sizeBand = existing.sizeBand as typeof values.sizeBand;
        else continue;
        sources[field] = { text: OWN_TEAM_SOURCE, url: null, checkedOn: null };
      }
      await tx
        .update(companies)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(companies.id, id));
    } else {
      const [row] = await tx.insert(companies).values(values).returning({ id: companies.id });
      if (!row) throw new Error('Company row was not created.');
      id = row.id;
    }

    const kept = Object.entries(sources).filter(
      (entry): entry is [FactField, FactSource] => entry[1] !== undefined,
    );
    // A source belongs to a known fact. This is a lookup table with no history, so a
    // source whose fact is gone is removed outright.
    await tx.delete(companyFactSources).where(
      and(
        eq(companyFactSources.companyId, id),
        kept.length
          ? notInArray(
              companyFactSources.field,
              kept.map(([field]) => field),
            )
          : undefined,
      ),
    );
    for (const [field, source] of kept) {
      const row = { sourceText: source.text, sourceUrl: source.url, checkedOn: source.checkedOn };
      await tx
        .insert(companyFactSources)
        .values({ companyId: id, field, ...row })
        .onConflictDoUpdate({
          target: [companyFactSources.companyId, companyFactSources.field],
          set: { ...row, updatedAt: new Date() },
        });
    }
    // Not for a made-up company: nothing is fetched for one.
    const { websiteDomain } = input;
    if (input.board && websiteDomain && websiteDomain !== existing?.websiteDomain) {
      await enqueueIn(tx, COMPANY_LOGO_JOB, { companyId: id }, { maxAttempts: 3 });
    }
    return { id, created: !existing };
  });
}

/**
 * Put the domain a company's own people showed they work at on record as its website. Only while
 * it has none, and never another domain: the website decides whose logo is shown, and whose
 * address counts as the company's. Null when there is nothing to add.
 */
export async function writeCheckedDomainAsWebsite(id: number): Promise<string | null> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(companies)
      .set({ websiteDomain: sql`${companies.emailDomain}`, updatedAt: new Date() })
      .where(
        and(
          eq(companies.id, id),
          isNull(companies.deletedAt),
          isNull(companies.websiteDomain),
          isNotNull(companies.emailDomain),
        ),
      )
      .returning({ domain: companies.websiteDomain });
    if (!row?.domain) return null;
    const source = { sourceText: OWN_TEAM_SOURCE, sourceUrl: null };
    await tx
      .insert(companyFactSources)
      .values({ companyId: id, field: 'website_domain', ...source })
      .onConflictDoUpdate({
        target: [companyFactSources.companyId, companyFactSources.field],
        set: { ...source, updatedAt: new Date() },
      });
    return row.domain;
  });
}

export async function loadCompany(id: number): Promise<CompanyRecord | null> {
  const [row] = await getDb()
    .select({
      id: companies.id,
      name: companies.name,
      websiteDomain: companies.websiteDomain,
      industry: companies.industry,
      fundingStage: companies.fundingStage,
      sizeBand: companies.sizeBand,
      hqLocation: companies.hqLocation,
      hasIndiaPresence: companies.hasIndiaPresence,
      about: companies.about,
      createdByUserId: companies.createdByUserId,
      boardProvider: companies.boardProvider,
      boardToken: companies.boardToken,
    })
    .from(companies)
    .where(and(eq(companies.id, id), isNull(companies.deletedAt)))
    .limit(1);
  if (!row) return null;
  const sourceRows = await getDb()
    .select({
      field: companyFactSources.field,
      text: companyFactSources.sourceText,
      url: companyFactSources.sourceUrl,
      checkedOn: companyFactSources.checkedOn,
    })
    .from(companyFactSources)
    .where(eq(companyFactSources.companyId, id))
    .orderBy(asc(companyFactSources.id));
  const sources = new Map<FactField, FactSource>(
    sourceRows.map(({ field, ...source }) => [field, source]),
  );
  const fact = <T>(key: keyof typeof FACT_COLUMNS, value: T | null) => ({
    value,
    // A source is shown only beside a fact that is actually there.
    source: value === null ? null : (sources.get(FACT_COLUMNS[key] as FactField) ?? null),
  });
  return {
    id: row.id,
    name: row.name,
    websiteDomain: row.websiteDomain,
    isListedByRolish: row.createdByUserId === null,
    about: row.about,
    board:
      row.boardProvider && row.boardToken
        ? { provider: row.boardProvider, token: row.boardToken }
        : null,
    boardSource: sources.get('board') ?? null,
    facts: {
      industry: fact('industry', row.industry),
      fundingStage: fact('fundingStage', row.fundingStage),
      sizeBand: fact('sizeBand', row.sizeBand),
      hqLocation: fact('hqLocation', row.hqLocation),
      hasIndiaPresence: fact('hasIndiaPresence', row.hasIndiaPresence),
    },
  };
}

export async function loadBoardCompanies(): Promise<BoardCompanyRef[]> {
  const rows = await getDb()
    .select({
      id: companies.id,
      name: companies.name,
      provider: companies.boardProvider,
      token: companies.boardToken,
    })
    .from(companies)
    .where(and(isNotNull(companies.boardProvider), isNull(companies.deletedAt)))
    .orderBy(asc(companies.id))
    .limit(1000);
  return rows.flatMap((row) =>
    row.provider && row.token ? [{ ...row, provider: row.provider, token: row.token }] : [],
  );
}
