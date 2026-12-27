import { getLogger } from '@/lib/logger';
import { enqueueIn } from '@/lib/jobs/queue';
import { profileSourceText } from '@/modules/pitch';
import { getConfirmedProfile } from '@/modules/profile';
import { LlmError } from '@/ports/llm';
import { PREP_WRITE_JOB } from './index';
import {
  inTransaction,
  isAnybodyWaiting,
  loadBrief,
  loadPrepById,
  lockKey,
  moveWaiting,
  updateBrief,
  updatePrep,
} from './queries';
import { researchCompanyOnline } from './research';
import { briefSchema, sourcesSchema } from './types';
import { writePack } from './write';

/** The background work: look the company up once, then write the pack of everyone waiting. */

const FAILURES = {
  aiDown: 'The AI service did not answer. Try again in a few minutes.',
  limit: 'Rolish has reached its limit of AI work for today. Try again after midnight.',
  declined: 'The AI declined to work on this one.',
  bad: 'What came back could not be used. Try again.',
  thin: 'Too little could be backed by your resume, the job or a source, so nothing was kept. Add the job description and try again.',
  noProfile: 'Your profile is no longer available, so this could not be written.',
  generic: 'Preparing this did not work. Try again.',
} as const;

/** Fewer than this and the page would be padding. */
const MIN_QUESTIONS = 6;

function publicMessage(error: unknown): string {
  if (!(error instanceof LlmError)) return FAILURES.generic;
  if (error.kind === 'over_budget') return FAILURES.limit;
  if (error.kind === 'invalid_output') return FAILURES.bad;
  if (error.kind === 'rejected_input') return FAILURES.declined;
  return FAILURES.aiDown;
}

export interface RunOptions {
  now?: Date;
  signal?: AbortSignal;
}

/** Safe to run twice: a brief that is ready or failed is left alone. */
export async function runBrief(briefId: number, options: RunOptions = {}): Promise<void> {
  const brief = await loadBrief(briefId);
  if (!brief || brief.status === 'ready' || brief.status === 'failed') return;
  if (!(await isAnybodyWaiting(briefId))) {
    // Deleted, or asked for again since: do not pay to look it up for nobody.
    await inTransaction((tx) => updateBrief(tx, briefId, { status: 'failed' }));
    return;
  }
  const now = options.now ?? new Date();
  const { companyKey, companyName: name, websiteDomain } = brief;
  try {
    await inTransaction((tx) => updateBrief(tx, briefId, { status: 'running' }));
    const found = await researchCompanyOnline(
      { name, websiteDomain },
      { now, ...(options.signal ? { signal: options.signal } : {}) },
    );
    await inTransaction(async (tx) => {
      // The same lock as asking for a brief, so nobody starts waiting after this has looked.
      await lockKey(tx, `prep-brief:${companyKey}`);
      await updateBrief(tx, briefId, {
        status: 'ready',
        content: found.brief,
        sources: found.sources,
        isPartial: found.isPartial,
        researchedAt: now,
      });
      for (const prepId of await moveWaiting(tx, briefId, { status: 'writing' })) {
        await enqueueIn(tx, PREP_WRITE_JOB, { prepId, briefId }, { maxAttempts: 2 });
      }
    });
  } catch (error) {
    getLogger().warn('prep.research_failed', { briefId, err: error });
    await inTransaction(async (tx) => {
      await lockKey(tx, `prep-brief:${companyKey}`);
      await updateBrief(tx, briefId, { status: 'failed' });
      await moveWaiting(tx, briefId, { status: 'failed', failure: publicMessage(error) });
    });
  }
}

/** Safe to run twice: it acts only on a pack that is still to be written from this brief. */
export async function runPrepWriting(
  prepId: number,
  briefId: number,
  options: RunOptions = {},
): Promise<void> {
  const prep = await loadPrepById(prepId);
  if (!prep || prep.status !== 'writing' || prep.briefId !== briefId) return;
  const now = options.now ?? new Date();
  /** Only if the pack is still waiting for this very run. */
  const finish = (values: Parameters<typeof updatePrep>[2]) =>
    inTransaction(async (tx) => {
      await lockKey(tx, `prep-runs:${prep.userId}`);
      const latest = await loadPrepById(prepId, tx);
      if (latest?.status !== 'writing' || latest.briefId !== briefId) return;
      await updatePrep(tx, prepId, values);
    });
  try {
    const [brief, profile] = await Promise.all([
      loadBrief(briefId),
      getConfirmedProfile(prep.userId),
    ]);
    if (!profile) return await finish({ status: 'failed', failure: FAILURES.noProfile });
    const pack = await writePack({
      cv: profileSourceText(profile),
      job: prep.jobText,
      brief: briefSchema.parse(brief?.content),
      sources: sourcesSchema.parse(brief?.sources),
      companyName: prep.companyName,
      roleTitle: prep.roleTitle,
      aboutInterview: prep.aboutInterview,
      now,
    });
    if (pack.questions.length < MIN_QUESTIONS || pack.start.essentials.length === 0) {
      return await finish({ status: 'failed', failure: FAILURES.thin });
    }
    await finish({
      status: 'ready',
      failure: null,
      content: pack,
      contentBriefId: briefId,
      writtenAt: now,
    });
  } catch (error) {
    getLogger().warn('prep.writing_failed', { prepId, err: error });
    await finish({ status: 'failed', failure: publicMessage(error) });
  }
}
