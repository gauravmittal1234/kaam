import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { pitchOutreach } from '@/modules/outreach/schema';
import { companies } from '@/lib/db/schema';
import { pitchClaims, pitchDocumentVersions, pitches } from './schema';
import { isShownOnPage } from './shown-sources';

/** Where a sentence about the company was read: its own page, or its own job post. */
export interface PageSource {
  sentence: string;
  kind: 'web_page' | 'job_post';
  /** The site it was read on. Null: the job post has no safe address. */
  url: string | null;
  quote: string;
  readAt: Date | null;
}

/**
 * The checked sources behind the case study on a live pitch page. Only what the company itself
 * has published: that a fact came from the candidate's profile, and what the profile says, is
 * theirs, and the page promises to show nothing else about them. The claims are taken from the
 * version whose words are the published ones, so a source never stands beside other words.
 */
export async function getPageSources(token: string): Promise<PageSource[]> {
  const rows = await getDb()
    .select({
      sentence: pitchClaims.sentence,
      kind: pitchClaims.sourceKind,
      url: pitchClaims.sourceUrl,
      quote: pitchClaims.quote,
      readAt: pitchClaims.sourceFetchedAt,
      status: pitchClaims.status,
      domain: companies.websiteDomain,
    })
    .from(pitchOutreach)
    .innerJoin(
      pitchDocumentVersions,
      and(
        eq(pitchDocumentVersions.pitchId, pitchOutreach.pitchId),
        eq(pitchDocumentVersions.kind, 'case_study'),
        eq(pitchDocumentVersions.body, pitchOutreach.pageCaseStudyBody),
      ),
    )
    .innerJoin(pitches, eq(pitches.id, pitchOutreach.pitchId))
    .innerJoin(companies, eq(companies.id, pitches.companyId))
    .innerJoin(pitchClaims, eq(pitchClaims.documentVersionId, pitchDocumentVersions.id))
    .where(
      and(
        eq(pitchOutreach.pageToken, token),
        eq(pitchOutreach.isPageEnabled, true),
        // Its sender was told, before Send, that they stand there.
        eq(pitchOutreach.areSourcesShown, true),
        isNotNull(pitchOutreach.pagePublishedAt),
        eq(pitchClaims.status, 'supported'),
        inArray(pitchClaims.sourceKind, ['web_page', 'job_post']),
        isNotNull(pitchClaims.quote),
        isNull(pitchClaims.deletedAt),
      ),
    )
    .orderBy(asc(pitchClaims.id));
  const seen = new Set<string>();
  return rows.flatMap(({ status, domain, ...row }) => {
    const claim = { ...row, status, doc: 'case_study' as const, sourceKind: row.kind };
    if (!isShownOnPage({ ...claim, sourceUrl: row.url }, domain)) return [];
    const key = `${row.sentence}|${row.url}|${row.quote}`;
    if (seen.has(key) || !row.quote || !row.kind) return [];
    seen.add(key);
    const url = row.url?.startsWith('https://') ? row.url : null;
    return [{ ...row, kind: row.kind as PageSource['kind'], quote: row.quote, url }];
  });
}
