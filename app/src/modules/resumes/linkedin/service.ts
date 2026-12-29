import { createHash } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { indiaDate } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import { hasAiBudgetFor } from '@/modules/ai-spend';
import { takeOne, whyNoneLeft } from '@/modules/plans';
import { LlmError } from '@/ports/llm';
import { linkedinMakeovers } from '../schema';
import { getResumeSource } from '../settings';
import type { ResumeSource } from '../types';
import { profileText } from './check';
import {
  choicesSchema,
  NO_CHOICES,
  RUNS_PER_DAY,
  writtenSchema,
  type Demand,
  type Makeover,
  type Wanted,
} from './types';
import { TASK, writeProfile } from './write';

/** The texts a person prepares for LinkedIn. Nothing here ever connects to LinkedIn. */

export const isLinkedInWriterOn = () => getConfig().adapters.llm !== 'off';

const sourceKey = (source: ResumeSource, wanted: Wanted) =>
  createHash('sha256')
    .update(`${profileText(source)}\n${wanted.roles.join('\n')}`)
    .digest('hex');

export async function getMakeover(
  userId: number,
  source: ResumeSource,
  wanted: Wanted,
  now = new Date(),
): Promise<Makeover> {
  const [row] = await getDb()
    .select()
    .from(linkedinMakeovers)
    .where(eq(linkedinMakeovers.userId, userId));
  const choices = choicesSchema.safeParse(row?.choices ?? {});
  const written = writtenSchema.safeParse(row?.written);
  const used = row?.askedOn === indiaDate(now) ? row.askedCount : 0;
  return {
    choices: choices.success ? choices.data : NO_CHOICES,
    written: written.success ? written.data : null,
    isOld: written.success && written.data.source !== sourceKey(source, wanted),
    runsLeft: Math.max(0, RUNS_PER_DAY - used),
  };
}

export async function saveMakeoverChoices(userId: number, input: unknown): Promise<void> {
  const parsed = choicesSchema.safeParse(input);
  if (!parsed.success) throw errors.validation('One of the texts is too long.');
  const now = new Date();
  await getDb()
    .insert(linkedinMakeovers)
    .values({ userId, choices: parsed.data, updatedAt: now })
    .onConflictDoUpdate({
      target: linkedinMakeovers.userId,
      set: { choices: parsed.data, updatedAt: now },
    });
}

const spent = () =>
  errors.rateLimited('Rolish has used its AI for today. Your own words below are ready to copy.');

/** Ask once. Counted before the call, so that many presses at once cannot pass the limit. */
export async function writeMakeover(
  userId: number,
  { wanted, demand }: { wanted: Wanted; demand: Demand },
  now = new Date(),
): Promise<Makeover> {
  const source = await getResumeSource(userId);
  if (!source) throw errors.conflict('Set up your profile first.');
  if (!isLinkedInWriterOn() || !(await hasAiBudgetFor(TASK))) throw spent();
  const noneLeft = await whyNoneLeft({ userId }, 'linkedin_rewrite', { now });
  if (noneLeft) throw errors.rateLimited(noneLeft);
  const today = indiaDate(now);
  const claimed = await getDb()
    .insert(linkedinMakeovers)
    .values({ userId, askedOn: today, askedCount: 1, updatedAt: now })
    .onConflictDoUpdate({
      target: linkedinMakeovers.userId,
      set: {
        askedOn: today,
        askedCount: sql`CASE WHEN ${linkedinMakeovers.askedOn} = ${today} THEN ${linkedinMakeovers.askedCount} + 1 ELSE 1 END`,
        updatedAt: now,
      },
      setWhere: sql`${linkedinMakeovers.askedOn} IS DISTINCT FROM ${today} OR ${linkedinMakeovers.askedCount} < ${RUNS_PER_DAY}`,
    })
    .returning({ id: linkedinMakeovers.id });
  if (claimed.length === 0) {
    throw errors.rateLimited(`You can ask ${RUNS_PER_DAY} times a day. Come back tomorrow.`);
  }
  let written;
  try {
    written = await writeProfile(source, wanted, demand);
  } catch (error) {
    if (!(error instanceof LlmError)) throw error;
    getLogger().warn('linkedin.not_written', { userId, kind: error.kind });
    if (error.kind === 'over_budget') throw spent();
    throw errors.conflict('The AI could not write it just now. Try again in a minute.');
  }
  const before = await getMakeover(userId, source, wanted, now);
  // Counted with the words, so that an AI that fails costs nobody their free one.
  await getDb().transaction(async (tx) => {
    const reference = `linkedin:${now.getTime()}`;
    await takeOne(tx, { userId }, 'linkedin_rewrite', reference, { now, mayGoOver: true });
    await tx
      .update(linkedinMakeovers)
      .set({
        written: { ...written, source: sourceKey(source, wanted) },
        // The new words are what they asked for. What they pasted and ticked stays.
        choices: {
          ...before.choices,
          headline: 0,
          headlineText: null,
          aboutText: null,
          jobTexts: {},
        },
        updatedAt: now,
      })
      .where(eq(linkedinMakeovers.userId, userId));
  });
  return getMakeover(userId, source, wanted, now);
}
