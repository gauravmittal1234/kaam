import { eq } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { pitchOwnDrafts } from '../schema';
import type { OwnDraft, OwnProblem } from './shape';

export type OwnDraftRow = typeof pitchOwnDrafts.$inferSelect;

export async function loadHeldDraft(
  pitchId: number,
  db: DbOrTx = getDb(),
): Promise<OwnDraftRow | null> {
  const [row] = await db
    .select()
    .from(pitchOwnDrafts)
    .where(eq(pitchOwnDrafts.pitchId, pitchId))
    .limit(1);
  return row ?? null;
}

export async function holdDraft(
  tx: DbOrTx,
  pitchId: number,
  draft: OwnDraft,
  problems: OwnProblem[],
  now: Date,
): Promise<void> {
  await tx
    .insert(pitchOwnDrafts)
    .values({ pitchId, draft, problems, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: pitchOwnDrafts.pitchId,
      set: { draft, problems, updatedAt: now },
    });
}

export async function dropHeldDraft(tx: DbOrTx, pitchId: number): Promise<void> {
  await tx.delete(pitchOwnDrafts).where(eq(pitchOwnDrafts.pitchId, pitchId));
}
