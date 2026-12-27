import { and, desc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { companyKey } from '@/lib/company-name';
import { getDb } from '@/lib/db';
import { companyBriefs } from '@/modules/prep/schema';

/**
 * What public pages say about a company, kept from an earlier interview preparation by anyone:
 * reading it again costs nothing. Only the words of the pages themselves are returned, never the
 * AI's summary of them, so each one can be quoted as evidence. Text from outside: untrusted.
 */
export interface KnownFact {
  url: string;
  title: string;
  quote: string;
  foundAt: Date;
}

/** Older than this, news is no longer news. */
export const KNOWN_FACTS_MAX_AGE_DAYS = 60;
const MAX_FACTS = 40;
/** Shorter than this is a menu or a heading, not something to build an idea on. */
const MIN_QUOTE_CHARS = 40;

const stored = z.array(z.object({ url: z.string(), title: z.string(), quote: z.string() }));

export async function getKnownFacts(
  company: { name: string; websiteDomain: string | null },
  now: Date = new Date(),
): Promise<KnownFact[]> {
  const name = companyKey(company.name) ?? company.name.toLowerCase();
  const [brief] = await getDb()
    .select({ sources: companyBriefs.sources, researchedAt: companyBriefs.researchedAt })
    .from(companyBriefs)
    .where(
      and(
        eq(companyBriefs.companyKey, `${name}|${company.websiteDomain ?? ''}`),
        eq(companyBriefs.status, 'ready'),
        gt(
          companyBriefs.researchedAt,
          new Date(now.getTime() - KNOWN_FACTS_MAX_AGE_DAYS * 86_400_000),
        ),
      ),
    )
    .orderBy(desc(companyBriefs.researchedAt), desc(companyBriefs.id))
    .limit(1);
  const foundAt = brief?.researchedAt;
  const sources = stored.safeParse(brief?.sources);
  if (!foundAt || !sources.success) return [];
  return sources.data
    .filter(
      ({ url, quote }) => url.startsWith('https://') && quote.trim().length >= MIN_QUOTE_CHARS,
    )
    .slice(0, MAX_FACTS)
    .map((source) => ({ ...source, foundAt }));
}
