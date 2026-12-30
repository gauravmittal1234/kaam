import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { companies } from '@/lib/db/schema';
import { enqueueUnique } from '@/lib/jobs/queue';
import { companyLogos, type LogoOutcome } from './schema';
import { COMPANY_IS_REVIEWED, companyIsReviewedSql } from './standing';

/**
 * Company logos: what is stored, when to look again, and who may see one. A logo belongs to
 * the website domain it was read from and shows only for a company Rolish has reviewed and
 * has not put on hold: anyone can add a company, and a known logo would help them pass for it.
 * Finding one is in `find-logo.ts`, which only the worker loads.
 */

/** Looks for one company's logo. The payload is { companyId }. */
export const COMPANY_LOGO_JOB = 'companies.logo';
/** Once a day: books a look for companies that are due one. */
export const COMPANY_LOGOS_SWEEP_JOB = 'companies.logos_sweep';

/** The address of each company's logo. A company that is not in it shows its letter. */
export type CompanyLogos = ReadonlyMap<number, string>;

const LOOK_AGAIN_MS = 30 * 24 * 60 * 60 * 1000;
/** A look that never ended (the worker stopped) is tried again sooner. */
const UNFINISHED_MS = 24 * 60 * 60 * 1000;

/** Whether a company with this domain is due a look, given its row `l` (all null: it has none). */
const isDue = (now: Date, domain = sql.raw('c.website_domain')) => {
  const ago = (ms: number) => sql`${new Date(now.getTime() - ms).toISOString()}::timestamptz`;
  return sql`(l.company_id IS NULL OR l.website_domain <> ${domain}
    OR l.looked_at <= ${ago(LOOK_AGAIN_MS)}
    OR (l.outcome = 'looking' AND l.looked_at <= ${ago(UNFINISHED_MS)}))`;
};
const MAY_HAVE_LOGO = sql.raw(
  `c.deleted_at IS NULL AND c.website_domain IS NOT NULL AND ${companyIsReviewedSql('c')}`,
);

/** Built on each use: the tables may still be loading when this file is read. */
const showable = () =>
  and(
    isNull(companies.deletedAt),
    COMPANY_IS_REVIEWED,
    eq(companyLogos.websiteDomain, companies.websiteDomain),
    isNotNull(companyLogos.contentHash),
  );

/** For lists: one query, whatever the number of companies. Missing and null ids are fine. */
export async function getCompanyLogos(
  companyIds: Iterable<number | null | undefined>,
): Promise<CompanyLogos> {
  const ids = [...new Set(companyIds)].filter((id) => typeof id === 'number');
  if (ids.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: companyLogos.companyId, hash: companyLogos.contentHash })
    .from(companyLogos)
    .innerJoin(companies, eq(companies.id, companyLogos.companyId))
    .where(and(inArray(companyLogos.companyId, ids), showable()));
  return new Map(rows.map(({ id, hash }) => [id, `/api/logos/${hash}`]));
}

/**
 * For companies that are only a name, as in a resume. A logo is given when exactly one company
 * bears the name, whatever the size of its letters: with two, nobody can say whose it is. The keys
 * are the names as given, which are to be in small letters.
 */
export async function companyLogosByName(names: string[]): Promise<Record<string, string>> {
  const wanted = [...new Set(names)].filter(Boolean).slice(0, 60);
  if (wanted.length === 0) return {};
  const name = sql<string>`lower(regexp_replace(btrim(${companies.name}), '\\s+', ' ', 'g'))`;
  const rows = await getDb()
    .select({ id: companies.id, name })
    .from(companies)
    .where(and(isNull(companies.deletedAt), COMPANY_IS_REVIEWED, inArray(name, wanted)));
  const logos = await getCompanyLogos(rows.map((row) => row.id));
  const isAlone = (key: string) => rows.filter((row) => row.name === key).length === 1;
  return Object.fromEntries(
    rows.flatMap((row) => {
      const logo = logos.get(row.id);
      return logo && isAlone(row.name) ? [[row.name, logo]] : [];
    }),
  );
}

/** The picture with this hash (WebP), while some company that has it may show it. */
export async function loadLogoImage(hash: string): Promise<Uint8Array | null> {
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  const [row] = await getDb()
    .select({ image: companyLogos.image })
    .from(companyLogos)
    .innerJoin(companies, eq(companies.id, companyLogos.companyId))
    .where(and(eq(companyLogos.contentHash, hash), showable()))
    .limit(1);
  return row?.image ?? null;
}

/** Book a look for one company, if it is due one. */
export async function queueCompanyLogo(companyId: number, now = new Date()): Promise<void> {
  const { rows } = await getDb().execute(sql`
    SELECT 1 FROM companies c LEFT JOIN company_logos l ON l.company_id = c.id
    WHERE c.id = ${companyId} AND ${MAY_HAVE_LOGO} AND ${isDue(now)}`);
  if (rows.length > 0) await enqueueUnique(COMPANY_LOGO_JOB, { companyId }, { maxAttempts: 3 });
}

/** The companies due a look, the ones never looked at first. */
export async function loadCompaniesDueLogo(limit: number, now: Date): Promise<number[]> {
  const { rows } = await getDb().execute<{ id: number }>(sql`
    SELECT c.id FROM companies c LEFT JOIN company_logos l ON l.company_id = c.id
    WHERE ${MAY_HAVE_LOGO} AND ${isDue(now)}
    ORDER BY l.looked_at NULLS FIRST, c.id LIMIT ${limit}`);
  return rows.map((row) => row.id);
}

/**
 * Take a due company's look, and say which domain to read; null when none is due. It is
 * recorded before anything is fetched, so whatever happens next the site is left alone after.
 */
export async function claimLogoLook(companyId: number, now: Date): Promise<string | null> {
  const at = sql`${now.toISOString()}::timestamptz`;
  const keep = (column: 'content_hash' | 'image') =>
    sql.raw(`CASE WHEN l.website_domain = EXCLUDED.website_domain THEN l.${column} ELSE NULL END`);
  const { rows } = await getDb().execute<{ domain: string }>(sql`
    INSERT INTO company_logos AS l (company_id, website_domain, looked_at, outcome)
    SELECT c.id, c.website_domain, ${at}, 'looking'
    FROM companies c WHERE c.id = ${companyId} AND ${MAY_HAVE_LOGO}
    ON CONFLICT (company_id) DO UPDATE SET
      website_domain = EXCLUDED.website_domain, looked_at = EXCLUDED.looked_at,
      outcome = 'looking', updated_at = EXCLUDED.looked_at,
      content_hash = ${keep('content_hash')}, image = ${keep('image')}
    WHERE ${isDue(now, sql.raw('EXCLUDED.website_domain'))}
    RETURNING website_domain AS domain`);
  return rows[0]?.domain ?? null;
}

/** How a look ended. Changes nothing when a later look has begun. */
export async function saveLogoLook(
  look: { companyId: number; lookedAt: Date },
  outcome: Exclude<LogoOutcome, 'looking'>,
  picture?: { hash: string; image: Uint8Array },
): Promise<void> {
  await getDb()
    .update(companyLogos)
    .set({
      outcome,
      ...(picture ? { contentHash: picture.hash, image: picture.image } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(eq(companyLogos.companyId, look.companyId), eq(companyLogos.lookedAt, look.lookedAt)),
    );
}
