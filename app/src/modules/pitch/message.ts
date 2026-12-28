import { z } from 'zod';
import { errors } from '@/lib/errors';
import { getEmailRules, rulesPrompt } from '@/modules/email-rules';
import type { LlmDataSection } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { loadContext, trackedUnits } from './context';
import { withoutJobClaims } from './direct';
import { WRITING_RULES } from './generate';
import { checkAndFix, FAILURE_MESSAGES, PitchFailure } from './pipeline';
import { loadOwnPitch } from './queries';
import { joinParagraphs } from './text';
import type { CheckedClaim } from './types';

/**
 * A short message written by the AI for a pitch the caller already has (a follow-up, a
 * reply), held to the same rule as the pitch itself: it goes through the same extraction,
 * literal-quote and verification passes, sentences with a claim that is not backed are
 * removed and the rest checked again, and if anything unbacked survives nothing comes back.
 * There is one checking path in the product; this is a second door into it, not a copy.
 */

const draftSchema = z.object({
  paragraphs: z.array(z.string().trim().min(1).max(1200)).min(1).max(4),
});

export interface CheckedParagraphsRequest {
  /** A short fixed name for the call, for logs and the fake AI. */
  task: string;
  /** Our own instructions for this kind of message. Never contains outside text. */
  prompt: string;
  /** Used instead of `prompt` for a pitch to a company that has posted no job. */
  directPrompt?: string;
  /**
   * Untrusted text the AI may read for context (their reply, the earlier email). It is
   * sent as delimited data and is never evidence: the check does not see it.
   */
  context?: LlmDataSection[];
  /** Fewer checked sentences than this is not worth sending. */
  minSentences?: number;
}

export interface CheckedParagraphs {
  /** The paragraphs that survived the check, blank-line separated. No greeting or sign-off. */
  text: string;
  /** Every claim found in `text`, each backed by a quote that exists in a source. */
  claims: CheckedClaim[];
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export async function writeCheckedParagraphs(
  userId: number,
  pitchId: number,
  request: CheckedParagraphsRequest,
): Promise<CheckedParagraphs> {
  const pitch = await loadOwnPitch(userId, pitchId);
  if (!pitch) throw errors.notFound('That pitch was not found.');
  const context = await loadContext(pitch);
  if (!context) throw new PitchFailure(FAILURE_MESSAGES.gone);

  const draft = await getPorts().llm.generateStructured({
    task: request.task,
    quality: 'quality',
    system: WRITING_RULES,
    prompt:
      ((context.role.isDirect ? request.directPrompt : null) ?? request.prompt) +
      rulesPrompt(await getEmailRules(userId)),
    data: [
      ...context.sources.map((source) => ({
        label: source.id === 'profile' ? 'candidate_profile' : `source ${source.id}`,
        text: source.text,
      })),
      ...(request.context ?? []),
    ],
    schema: draftSchema,
    maxOutputTokens: 2000,
  });

  const written = joinParagraphs(draft.paragraphs.map(oneLine));
  const checked = await checkAndFix(
    {
      email: {
        title: null,
        body: context.role.isDirect ? withoutJobClaims('email', written) : written,
      },
    },
    context,
  );
  const { body } = checked.docs.email;
  const kept = trackedUnits('email', { title: null, body }, context.profile).length;
  if (kept < (request.minSentences ?? 1)) throw new PitchFailure(FAILURE_MESSAGES.tooShort);
  return { text: body, claims: checked.claims };
}
