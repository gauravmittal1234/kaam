import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { resumePageAddresses, resumePages, resumeSettings } from './schema';

export type PageRow = typeof resumePages.$inferSelect;

export async function lockPerson(tx: DbOrTx, userId: number): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${`resume-page:user:${userId}`}, 0))`,
  );
}

export async function loadSettings(userId: number): Promise<unknown> {
  const [row] = await getDb()
    .select({ settings: resumeSettings.settings })
    .from(resumeSettings)
    .where(eq(resumeSettings.userId, userId))
    .limit(1);
  return row?.settings ?? null;
}

export async function loadSignInEmail(userId: number): Promise<string | null> {
  const [row] = await getDb()
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.email ?? null;
}

export async function storeSettings(tx: DbOrTx, userId: number, settings: unknown): Promise<void> {
  await tx
    .insert(resumeSettings)
    .values({ userId, settings })
    .onConflictDoUpdate({
      target: resumeSettings.userId,
      set: { settings, updatedAt: new Date() },
    });
}

/** A person's own page with the address in use. */
export async function loadOwnPage(
  userId: number,
  tx: DbOrTx = getDb(),
): Promise<{ page: PageRow; address: string | null } | null> {
  const [row] = await tx
    .select({ page: resumePages, address: resumePageAddresses.address })
    .from(resumePages)
    .leftJoin(
      resumePageAddresses,
      and(eq(resumePageAddresses.pageId, resumePages.id), isNull(resumePageAddresses.retiredAt)),
    )
    .where(eq(resumePages.userId, userId))
    .limit(1);
  return row ?? null;
}

/** What is public at an address. Nothing for a page that is down or an account that is closed. */
export async function loadPublicPage(address: string): Promise<PageRow | null> {
  const [row] = await getDb()
    .select({ page: resumePages })
    .from(resumePageAddresses)
    .innerJoin(resumePages, eq(resumePages.id, resumePageAddresses.pageId))
    .innerJoin(users, eq(users.id, resumePages.userId))
    .where(
      and(
        eq(resumePageAddresses.address, address),
        isNull(resumePageAddresses.retiredAt),
        isNotNull(resumePages.publishedAt),
        isNull(resumePages.blockedAt),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);
  return row?.page ?? null;
}

/** Whose an address is, in use or retired. */
export async function findAddress(
  tx: DbOrTx,
  address: string,
): Promise<{ id: number; pageId: number; retiredAt: Date | null } | null> {
  const [row] = await tx
    .select({
      id: resumePageAddresses.id,
      pageId: resumePageAddresses.pageId,
      retiredAt: resumePageAddresses.retiredAt,
    })
    .from(resumePageAddresses)
    .where(eq(resumePageAddresses.address, address))
    .limit(1);
  return row ?? null;
}

export async function countAddresses(tx: DbOrTx, pageId: number): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(resumePageAddresses)
    .where(eq(resumePageAddresses.pageId, pageId));
  return row?.n ?? 0;
}

/** Make `address` the one in use. Any other address of the page stops working. */
export async function useAddress(
  tx: DbOrTx,
  pageId: number,
  address: string,
  known: { id: number } | null,
): Promise<void> {
  const now = new Date();
  await tx
    .update(resumePageAddresses)
    .set({ retiredAt: now, updatedAt: now })
    .where(and(eq(resumePageAddresses.pageId, pageId), isNull(resumePageAddresses.retiredAt)));
  if (known) {
    await tx
      .update(resumePageAddresses)
      .set({ retiredAt: null, updatedAt: now })
      .where(eq(resumePageAddresses.id, known.id));
  } else await tx.insert(resumePageAddresses).values({ pageId, address });
}

/**
 * The person's page row, made if they have none, and held until the end of the transaction: staff
 * taking it down at the same moment wait their turn, or are seen.
 */
export async function ensurePage(tx: DbOrTx, userId: number): Promise<PageRow> {
  await tx.insert(resumePages).values({ userId }).onConflictDoNothing();
  const [row] = await tx
    .select()
    .from(resumePages)
    .where(eq(resumePages.userId, userId))
    .for('update')
    .limit(1);
  if (!row) throw new Error('The page row was not made.');
  return row;
}

export async function updatePage(
  tx: DbOrTx,
  id: number,
  values: Partial<typeof resumePages.$inferInsert>,
): Promise<void> {
  await tx
    .update(resumePages)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(resumePages.id, id));
}

export const DOWN = {
  publishedAt: null,
  content: null,
  contentHash: null,
  fileKey: null,
  photoKey: null,
  pictureKeys: [] as string[],
};

export async function lockPage(tx: DbOrTx, id: number): Promise<PageRow | null> {
  const [row] = await tx
    .select()
    .from(resumePages)
    .where(eq(resumePages.id, id))
    .for('update')
    .limit(1);
  return row ?? null;
}

const STAFF_COLUMNS = {
  pageId: resumePages.id,
  address: resumePageAddresses.address,
  publishedAt: resumePages.publishedAt,
  blockedAt: resumePages.blockedAt,
  blockedReason: resumePages.blockedReason,
};

/** For staff: only where the page is and whether it is up. Never what it says. */
export async function findPageForStaff(address: string) {
  const [row] = await getDb()
    .select(STAFF_COLUMNS)
    .from(resumePages)
    .innerJoin(resumePageAddresses, eq(resumePageAddresses.pageId, resumePages.id))
    .innerJoin(users, eq(users.id, resumePages.userId))
    .where(
      and(
        eq(resumePageAddresses.address, address),
        isNull(resumePageAddresses.retiredAt),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function listBlockedPages(limit: number) {
  return getDb()
    .select(STAFF_COLUMNS)
    .from(resumePages)
    .innerJoin(
      resumePageAddresses,
      and(eq(resumePageAddresses.pageId, resumePages.id), isNull(resumePageAddresses.retiredAt)),
    )
    .where(isNotNull(resumePages.blockedAt))
    .orderBy(desc(resumePages.blockedAt))
    .limit(limit);
}

export type PhotoColumn = 'photoKey' | 'webPhotoKey';

export async function loadPhotoKey(
  userId: number,
  column: PhotoColumn,
  tx: DbOrTx = getDb(),
): Promise<string | null> {
  const [row] = await tx
    .select({ key: resumeSettings[column] })
    .from(resumeSettings)
    .where(eq(resumeSettings.userId, userId))
    .limit(1);
  return row?.key ?? null;
}

/** Point at another photo, or none. The answer is the one before. */
export async function storePhotoKey(
  tx: DbOrTx,
  userId: number,
  column: PhotoColumn,
  key: string | null,
  settings: unknown,
): Promise<string | null> {
  const [before] = await tx
    .select({ key: resumeSettings[column] })
    .from(resumeSettings)
    .where(eq(resumeSettings.userId, userId))
    .for('update');
  await tx
    .insert(resumeSettings)
    .values({ userId, settings, [column]: key })
    .onConflictDoUpdate({
      target: resumeSettings.userId,
      set: { [column]: key, updatedAt: new Date() },
    });
  return before?.key ?? null;
}

export async function loadPictureKeys(userId: number, tx: DbOrTx = getDb()): Promise<string[]> {
  const [row] = await tx
    .select({ keys: resumeSettings.pictureKeys })
    .from(resumeSettings)
    .where(eq(resumeSettings.userId, userId))
    .limit(1);
  return row?.keys ?? [];
}

/** The same, held until the end of the transaction. */
export async function lockPictureKeys(tx: DbOrTx, userId: number): Promise<string[]> {
  const [row] = await tx
    .select({ keys: resumeSettings.pictureKeys })
    .from(resumeSettings)
    .where(eq(resumeSettings.userId, userId))
    .for('update');
  return row?.keys ?? [];
}

/** `settings`: what to begin with, for someone who never changed any. */
export async function storePictureKeys(
  tx: DbOrTx,
  userId: number,
  pictureKeys: string[],
  settings: unknown,
): Promise<void> {
  await tx
    .insert(resumeSettings)
    .values({ userId, settings: settings ?? {}, pictureKeys })
    .onConflictDoUpdate({
      target: resumeSettings.userId,
      set: { pictureKeys, updatedAt: new Date() },
    });
}

/** Every stored file of a person's resume: the public PDF, the photos and the pictures. */
export async function listFileKeys(userId: number): Promise<string[]> {
  const db = getDb();
  const rows = [
    ...(await db
      .select({
        one: resumePages.fileKey,
        two: resumePages.photoKey,
        more: resumePages.pictureKeys,
      })
      .from(resumePages)
      .where(eq(resumePages.userId, userId))),
    ...(await db
      .select({
        one: resumeSettings.photoKey,
        two: resumeSettings.webPhotoKey,
        more: resumeSettings.pictureKeys,
      })
      .from(resumeSettings)
      .where(eq(resumeSettings.userId, userId))),
  ];
  return rows.flatMap((row) => [row.one, row.two, ...row.more]).filter((key) => key !== null);
}
