import { and, asc, eq, isNull, notInArray, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import {
  companyResearchPages,
  companyResearchRuns,
  type ResearchPageKind,
  type ResearchStatus,
} from './schema';

/**
 * All database access for company research. A company has one run row (its latest read)
 * and one live row per page; pages that drop out of a read are soft-deleted, never removed.
 */

export interface StoredRun {
  companyId: number;
  status: ResearchStatus;
  fetchedAt: Date;
  pageCount: number;
  error: string | null;
}

export interface StoredPage {
  id: number;
  url: string;
  kind: ResearchPageKind;
  title: string | null;
  text: string;
  emails: string[];
  fetchedAt: Date;
}

export interface PageToStore {
  url: string;
  kind: ResearchPageKind;
  title: string | null;
  text: string;
  emails: string[];
}

/** Run `work` in one transaction. */
export async function inResearchTransaction<T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> {
  return getDb().transaction(work);
}

/** Held until the transaction ends: one read of a company's site at a time. */
export async function lockCompanyResearch(tx: DbOrTx, companyId: number): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${`research:company:${companyId}`}, 0))`,
  );
}

export async function loadRun(companyId: number, tx: DbOrTx = getDb()): Promise<StoredRun | null> {
  const [row] = await tx
    .select({
      companyId: companyResearchRuns.companyId,
      status: companyResearchRuns.status,
      fetchedAt: companyResearchRuns.fetchedAt,
      pageCount: companyResearchRuns.pageCount,
      error: companyResearchRuns.error,
    })
    .from(companyResearchRuns)
    .where(eq(companyResearchRuns.companyId, companyId))
    .limit(1);
  return row ?? null;
}

/** The company's live pages, oldest row first. */
export async function loadPages(companyId: number, tx: DbOrTx = getDb()): Promise<StoredPage[]> {
  return tx
    .select({
      id: companyResearchPages.id,
      url: companyResearchPages.url,
      kind: companyResearchPages.kind,
      title: companyResearchPages.title,
      text: companyResearchPages.text,
      emails: companyResearchPages.contactEmails,
      fetchedAt: companyResearchPages.fetchedAt,
    })
    .from(companyResearchPages)
    .where(
      and(eq(companyResearchPages.companyId, companyId), isNull(companyResearchPages.deletedAt)),
    )
    .orderBy(asc(companyResearchPages.id));
}

/**
 * Record one read: the run row is rewritten, each page is added or refreshed in place,
 * and live pages that are not in this read are soft-deleted (unless the read could not
 * reach the site at all, when they are kept).
 * Call inside a transaction that holds `lockCompanyResearch`.
 */
export async function saveResearch(
  tx: DbOrTx,
  input: {
    companyId: number;
    status: ResearchStatus;
    fetchedAt: Date;
    error: string | null;
    pages: PageToStore[];
    /** For a read that could not reach the site: the live pages stay as they are. */
    keepEarlierPages?: boolean;
  },
): Promise<void> {
  const { companyId, status, fetchedAt, pages } = input;
  const error = input.error?.slice(0, 200) ?? null;

  for (const page of pages) {
    const values = {
      kind: page.kind,
      title: page.title,
      text: page.text,
      contactEmails: page.emails,
      fetchedAt,
    };
    await tx
      .insert(companyResearchPages)
      .values({ companyId, url: page.url, ...values })
      .onConflictDoUpdate({
        target: [companyResearchPages.companyId, companyResearchPages.url],
        targetWhere: isNull(companyResearchPages.deletedAt),
        set: { ...values, updatedAt: fetchedAt },
      });
  }

  const live = and(
    eq(companyResearchPages.companyId, companyId),
    isNull(companyResearchPages.deletedAt),
  );
  let pageCount = pages.length;
  if (input.keepEarlierPages) {
    pageCount = await tx.$count(companyResearchPages, live);
  } else {
    const urls = pages.map((page) => page.url);
    await tx
      .update(companyResearchPages)
      .set({ deletedAt: fetchedAt, updatedAt: fetchedAt })
      .where(and(live, urls.length > 0 ? notInArray(companyResearchPages.url, urls) : undefined));
  }

  const run = { status, fetchedAt, pageCount, error };
  await tx
    .insert(companyResearchRuns)
    .values({ companyId, ...run })
    .onConflictDoUpdate({
      target: companyResearchRuns.companyId,
      set: { ...run, updatedAt: fetchedAt },
    });
}
