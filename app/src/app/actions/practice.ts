'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  correctWords,
  deleteAnswer,
  deletePractice,
  finishPractice,
  readAgain,
  skipQuestion,
  startPractice,
} from '@/modules/practice';
import { stageOf, type StageView } from '@/modules/practice/stage';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for practice interviews. The session says whose it is; an id from the browser
 * only picks one of theirs. Anyone else's and a missing one get the same answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That practice was not found.');
  return id.data;
}
const refresh = () => revalidatePath('/prep', 'layout');

export async function startPracticeAction(
  input: unknown,
): Promise<ActionResult<{ sessionId: number }>> {
  return asCandidate('practice.start_failed', async (user) => {
    const started = await startPractice(user.id, input);
    refresh();
    return started;
  });
}

export async function skipQuestionAction(
  sessionId: unknown,
  answerId: unknown,
): Promise<ActionResult<{ stage: StageView }>> {
  return asCandidate('practice.skip_failed', async (user) => ({
    stage: stageOf(await skipQuestion(user.id, idOf(sessionId), idOf(answerId))),
  }));
}

export async function finishPracticeAction(
  sessionId: unknown,
): Promise<ActionResult<{ isKept: boolean }>> {
  return asCandidate('practice.finish_failed', async (user) => {
    const finished = await finishPractice(user.id, idOf(sessionId));
    refresh();
    return finished;
  });
}

export async function readAgainAction(sessionId: unknown): Promise<ActionResult> {
  return asCandidate('practice.read_failed', async (user) => {
    await readAgain(user.id, idOf(sessionId));
    refresh();
    return {};
  });
}

export async function correctWordsAction(
  sessionId: unknown,
  answerId: unknown,
  words: unknown,
): Promise<ActionResult> {
  return asCandidate('practice.correct_failed', async (user) => {
    await correctWords(user.id, idOf(sessionId), idOf(answerId), words);
    refresh();
    return {};
  });
}

export async function deleteAnswerAction(
  sessionId: unknown,
  answerId: unknown,
): Promise<ActionResult> {
  return asCandidate('practice.delete_answer_failed', async (user) => {
    await deleteAnswer(user.id, idOf(sessionId), idOf(answerId));
    refresh();
    return {};
  });
}

export async function deletePracticeAction(sessionId: unknown): Promise<ActionResult> {
  return asCandidate('practice.delete_failed', async (user) => {
    await deletePractice(user.id, idOf(sessionId));
    refresh();
    return {};
  });
}
