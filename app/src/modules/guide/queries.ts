import { and, count, eq, isNull, like, or, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { users, type AccountKind } from '@/lib/db/schema';
import { guideMarks, guideTours } from './schema';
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

// --- the guided tour ------------------------------------------------------------------------

export type TourRow = Pick<typeof guideTours.$inferSelect, 'status' | 'stop'>;

export async function loadTour(userId: number): Promise<TourRow | null> {
  const [row] = await getDb()
    .select({ status: guideTours.status, stop: guideTours.stop })
    .from(guideTours)
    .where(eq(guideTours.userId, userId));
  return row ?? null;
}

/** From its first stop, also for somebody who has seen it. The first start stays the first. */
export async function startTour(userId: number, stop: string): Promise<void> {
  const now = new Date();
  await getDb()
    .insert(guideTours)
    .values({ userId, status: 'running', stop, startedAt: now })
    .onConflictDoUpdate({
      target: guideTours.userId,
      set: {
        status: 'running',
        stop,
        startedAt: sql`COALESCE(${guideTours.startedAt}, ${now})`,
        updatedAt: now,
      },
    });
}

/** False when the tour was ended meanwhile, on another device: a late step does not revive it. */
export async function moveTour(userId: number, stop: string): Promise<boolean> {
  const moved = await getDb()
    .update(guideTours)
    .set({ stop, updatedAt: new Date() })
    .where(and(eq(guideTours.userId, userId), eq(guideTours.status, 'running')))
    .returning({ userId: guideTours.userId });
  return moved.length > 0;
}

export async function closeTour(userId: number, stop: string): Promise<void> {
  await getDb()
    .insert(guideTours)
    .values({ userId, status: 'closed', stop })
    .onConflictDoUpdate({
      target: guideTours.userId,
      set: { status: 'closed', stop, updatedAt: new Date() },
      // One that was finished stays finished.
      setWhere: eq(guideTours.status, 'running'),
    });
}

export async function finishTour(userId: number, stop: string): Promise<void> {
  const now = new Date();
  await getDb()
    .update(guideTours)
    .set({
      status: 'finished',
      stop,
      finishedAt: sql`COALESCE(${guideTours.finishedAt}, ${now})`,
      updatedAt: now,
    })
    .where(and(eq(guideTours.userId, userId), eq(guideTours.status, 'running')));
}

export interface TourTotals {
  started: number;
  finished: number;
  /** People who ended it early and never finished it, by where. */
  closedAt: Map<string, number>;
}

/** People counted, never named: each one once, however often they take the tour. */
export async function countTours(): Promise<Record<AccountKind, TourTotals>> {
  const db = getDb();
  const [sums, closed] = await Promise.all([
    db
      .select({
        kind: users.kind,
        started: count(guideTours.startedAt),
        finished: count(guideTours.finishedAt),
      })
      .from(guideTours)
      .innerJoin(users, eq(users.id, guideTours.userId))
      .groupBy(users.kind),
    db
      .select({ kind: users.kind, stop: guideTours.stop, people: count() })
      .from(guideTours)
      .innerJoin(users, eq(users.id, guideTours.userId))
      .where(and(eq(guideTours.status, 'closed'), isNull(guideTours.finishedAt)))
      .groupBy(users.kind, guideTours.stop),
  ]);
  const of = (kind: AccountKind): TourTotals => ({
    started: sums.find((row) => row.kind === kind)?.started ?? 0,
    finished: sums.find((row) => row.kind === kind)?.finished ?? 0,
    closedAt: new Map(
      closed.filter((row) => row.kind === kind).map((row) => [row.stop, row.people]),
    ),
  });
  return { candidate: of('candidate'), hiring: of('hiring') };
}
