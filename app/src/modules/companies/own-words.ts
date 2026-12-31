import { and, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { COMPANY_SIZE_BANDS, FUNDING_STAGES, INDUSTRIES } from '@/modules/profile';
import { companyFactSources, type FactField } from './schema';

export const ABOUT_LIMIT = 300;

/** Where a fact came from when the company's own people gave it. */
export const OWN_TEAM_SOURCE = 'Added by the company’s own hiring team';

/** What each fact can be, for the form it is chosen in. */
const OWN_INDUSTRIES = [...INDUSTRIES, 'Other'] as const;
const OWN_FUNDING = ['No outside money', 'Family owned', ...FUNDING_STAGES] as const;
export const OWN_FACT_CHOICES = {
  industry: OWN_INDUSTRIES,
  fundingStage: OWN_FUNDING,
  sizeBand: COMPANY_SIZE_BANDS,
} as const;

const emptyToNull = (value: unknown) => (value === '' ? null : value);
const ownFactsSchema = z.object({
  about: z
    .string()
    .transform((text) => text.replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(ABOUT_LIMIT, `Keep it under ${ABOUT_LIMIT} characters.`))
    .transform((text) => text || null),
  industry: z.preprocess(
    emptyToNull,
    z.enum(OWN_INDUSTRIES, 'Choose an industry from the list.').nullable(),
  ),
  fundingStage: z.preprocess(
    emptyToNull,
    z.enum(OWN_FUNDING, 'Choose the funding from the list.').nullable(),
  ),
  sizeBand: z.preprocess(
    emptyToNull,
    z.enum(COMPANY_SIZE_BANDS, 'Choose how many people from the list.').nullable(),
  ),
  /** Left out: it stays as it is. */
  hqLocation: z
    .string()
    .transform((text) => text.replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(120, 'Use a shorter place.'))
    .transform((text) => text || null)
    .optional(),
});

const FIELDS = [
  ['industry', 'industry'],
  ['fundingStage', 'funding_stage'],
  ['sizeBand', 'size_band'],
  ['hqLocation', 'hq_location'],
] as const satisfies readonly (readonly [string, FactField])[];

/**
 * What the company's own people say about it. A fact they change gets them as its source; one
 * they leave alone keeps the source it had, and one they clear is not known, with no source.
 */
export async function saveOwnFacts(
  companyId: number,
  input: unknown,
  db: DbOrTx = getDb(),
): Promise<void> {
  const parsed = ownFactsSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the company details.');
  }
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        industry: companies.industry,
        fundingStage: companies.fundingStage,
        sizeBand: companies.sizeBand,
        hqLocation: companies.hqLocation,
      })
      .from(companies)
      .where(and(eq(companies.id, companyId), isNull(companies.deletedAt)))
      .for('update');
    if (!row) throw errors.notFound('Company');
    const next = { ...parsed.data, hqLocation: parsed.data.hqLocation ?? null };
    if (parsed.data.hqLocation === undefined) next.hqLocation = row.hqLocation;
    const changed = FIELDS.filter(([key]) => row[key] !== next[key]);
    await tx
      .update(companies)
      .set({ ...next, updatedAt: new Date() })
      .where(eq(companies.id, companyId));
    if (changed.length === 0) return;
    await tx.delete(companyFactSources).where(
      and(
        eq(companyFactSources.companyId, companyId),
        inArray(
          companyFactSources.field,
          changed.map(([, field]) => field),
        ),
      ),
    );
    const known = changed.filter(([key]) => next[key] !== null);
    if (known.length === 0) return;
    await tx
      .insert(companyFactSources)
      .values(known.map(([, field]) => ({ companyId, field, sourceText: OWN_TEAM_SOURCE })));
  });
}
