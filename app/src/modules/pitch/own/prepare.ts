import { getDb } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import { loadContext } from '../context';
import { discoverRecipients } from '../people';
import {
  FAILURE_MESSAGES,
  PitchFailure,
  publicMessage,
  readResearch,
  type RunOptions,
} from '../pipeline';
import {
  inTransaction,
  loadPitchById,
  loadRecipients,
  loadRun,
  replaceRecipient,
  updatePitch,
  updateRun,
} from '../queries';
import { tierForSizeBand } from '../recipients';

/**
 * Everything of a pitch but the writing, for a candidate whose own AI writes it: the company's
 * site is read and the people are looked up. It makes no AI call. The pitch then waits.
 */
export async function runPitchPrepare(
  pitchId: number,
  runId: number,
  options: RunOptions = {},
): Promise<void> {
  const log = getLogger().child({ pitchId, runId });
  const [pitch, run] = await Promise.all([loadPitchById(pitchId), loadRun(runId)]);
  if (!pitch || !run || run.pitchId !== pitchId || run.kind !== 'prepare') return;
  if (pitch.status !== 'drafting' || pitch.writer !== 'own_ai') return;
  if (run.status === 'done' || run.status === 'failed') return;
  const db = getDb();
  try {
    await updateRun(db, runId, { status: 'running' });
    await updatePitch(db, pitchId, { stage: 'research' });
    const research = await readResearch(pitch.companyId, options.signal);
    const context = await loadContext(pitch, research);
    if (!context) throw new PitchFailure(FAILURE_MESSAGES.gone);
    if (context.role.isDirect && !context.sources.some((source) => source.kind === 'web_page')) {
      throw new PitchFailure(FAILURE_MESSAGES.nothingRead);
    }
    const tier = pitch.sizeTier ?? tierForSizeBand(context.company?.facts.sizeBand.value ?? null);
    const found =
      (await loadRecipients(pitchId)).length === 0
        ? await discoverRecipients(context.role, context.company, context.research, {
            tier,
            signal: options.signal,
          })
        : [];
    const now = options.now ?? new Date();
    await inTransaction(async (tx) => {
      const fresh = await loadPitchById(pitchId, tx);
      if (fresh?.status !== 'drafting' || fresh.writer !== 'own_ai') return;
      for (const recipient of found) await replaceRecipient(tx, pitchId, recipient, now);
      await updatePitch(tx, pitchId, {
        stage: 'waiting',
        ...(fresh.sizeTier === null && tier ? { sizeTier: tier, sizeTierSource: 'company' } : {}),
      });
      await updateRun(tx, runId, { status: 'done', finishedAt: now });
    });
  } catch (error) {
    const message = publicMessage(error, FAILURE_MESSAGES.generic);
    if (error instanceof PitchFailure) log.warn('pitch.prepare_failed', { reason: 'unusable' });
    else log.error('pitch.prepare_failed', { err: error });
    await inTransaction(async (tx) => {
      const fresh = await loadPitchById(pitchId, tx);
      if (fresh?.status === 'drafting' && fresh.writer === 'own_ai') {
        await updatePitch(tx, pitchId, { status: 'failed', failure: message });
      }
      await updateRun(tx, runId, { status: 'failed', finishedAt: new Date(), error: message });
    });
  }
}
