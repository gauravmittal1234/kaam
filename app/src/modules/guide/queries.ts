import { and, eq, like, or } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { guideMarks } from './schema';
import { PATH_HIDDEN, TIPS_AGAIN } from './types';

export async function loadMarks(userId: number): Promise<Set<string>> {
  const rows = await getDb()
    .select({ mark: guideMarks.mark })
    .from(guideMarks)
    .where(eq(guideMarks.userId, userId));
  return new Set(rows.map((row) => row.mark));
}

export async function addMark(userId: number, mark: string): Promise<void> {
  await getDb().insert(guideMarks).values({ userId, mark }).onConflictDoNothing();
}

export async function removeMark(userId: number, mark: string): Promise<void> {
  await getDb()
    .delete(guideMarks)
    .where(and(eq(guideMarks.userId, userId), eq(guideMarks.mark, mark)));
}

/** The tips come back, and the path if it was put away. A finished path stays finished. */
export async function startOver(userId: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx
      .delete(guideMarks)
      .where(
        and(
          eq(guideMarks.userId, userId),
          or(like(guideMarks.mark, 'tip:%'), eq(guideMarks.mark, PATH_HIDDEN)),
        ),
      );
    await tx.insert(guideMarks).values({ userId, mark: TIPS_AGAIN }).onConflictDoNothing();
  });
}
