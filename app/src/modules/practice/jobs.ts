import { z } from 'zod';
import { inSqlTransaction } from '@/lib/db/tx';
import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { getLogger } from '@/lib/logger';
import { hasAiBudgetFor } from '@/modules/ai-spend';
import { profileSourceText } from '@/modules/pitch';
import { getConfirmedProfile } from '@/modules/profile';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { PRACTICE_REVIEW_JOB, REVIEW_TASK, REVIEW_TRIES } from './index';
import { loadForReview, saveReviews } from './queries';
import { aiReviewSchema, answersText, cleanReviews, REVIEW_PROMPT, REVIEW_SYSTEM } from './review';

/** Background work for practice interviews. Imported once by the worker. */

/** About 350 for each answer, follow-ups included: at most 16. */
const MAX_OUTPUT_TOKENS = 7000;

/**
 * Read the answers that were not read yet, all in one cheap call. When it fails the report
 * still stands on what can be counted, and says that the rest is missing.
 */
export async function reviewSession(
  sessionId: number,
  { isLastTry = true }: { isLastTry?: boolean } = {},
): Promise<void> {
  const found = await loadForReview(sessionId);
  if (found?.session.status !== 'reviewing') return;
  const { userId, session } = found;
  const waiting = session.answers.filter((answer) => answer.body && !answer.review);
  const finish = (reviews: Parameters<typeof saveReviews>[2], status: 'ready' | 'failed') =>
    inSqlTransaction((tx) => saveReviews(tx, sessionId, reviews, status));
  if (waiting.length === 0) return finish([], 'ready');
  try {
    if (!(await hasAiBudgetFor(REVIEW_TASK))) return await finish([], 'failed');
    const profile = await getConfirmedProfile(userId);
    const resume = profile ? profileSourceText(profile) : '';
    const written = await getPorts().llm.generateStructured({
      task: REVIEW_TASK,
      quality: 'fast',
      system: REVIEW_SYSTEM,
      prompt: REVIEW_PROMPT,
      data: [
        { label: 'answers', text: answersText(waiting) },
        { label: 'resume', text: resume || '(No resume was confirmed.)' },
        {
          label: 'job',
          text: [session.roleTitle, session.companyName].filter(Boolean).join(' at ') || '(None.)',
        },
      ],
      schema: aiReviewSchema,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    });
    const reviews = cleanReviews(written, waiting, resume);
    await finish(reviews, reviews.length > 0 ? 'ready' : 'failed');
  } catch (error) {
    const kind = error instanceof LlmError ? error.kind : 'internal';
    if (kind === 'internal') getLogger().error('practice.review_failed', { sessionId, err: error });
    const isWorthAnother =
      kind !== 'rejected_input' && kind !== 'not_authorised' && kind !== 'over_budget';
    if (isWorthAnother && !isLastTry) throw error;
    await finish([], 'failed');
  }
}

const payloadSchema = z.object({ sessionId: z.number().int().positive() });
if (!registeredHandlers()[PRACTICE_REVIEW_JOB]) {
  registerJobHandler(
    PRACTICE_REVIEW_JOB,
    async (payload, { attempt }) =>
      reviewSession(payloadSchema.parse(payload).sessionId, { isLastTry: attempt >= REVIEW_TRIES }),
    { timeoutMs: 3 * 60_000 },
  );
}
