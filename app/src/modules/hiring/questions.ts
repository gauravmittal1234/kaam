import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, type DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import {
  ANSWER_LIMIT,
  LARGEST_NUMBER,
  MAX_QUESTIONS,
  QUESTION_KINDS,
  questionProblem,
  tidyQuestion,
  type QuestionInput,
  type QuestionKind,
} from './question-rules';
import { applicationAnswers, applications, roleQuestions, roles } from '@/lib/db/schema';

/**
 * Questions a team asks with a role, and the answers that came with each application. An answer
 * is only ever read: nothing here, and nothing anywhere else, turns anybody away because of one.
 */

export interface RoleQuestion extends QuestionInput {
  id: number;
}

export const questionsSchema = z
  .array(
    z.object({
      kind: z.enum(QUESTION_KINDS, { message: 'Choose how the question is answered.' }),
      prompt: z.string().max(1000),
      options: z.array(z.string().max(1000)).max(20).default([]),
      isRequired: z.boolean().default(true),
    }),
  )
  .max(MAX_QUESTIONS, `Ask at most ${MAX_QUESTIONS} questions.`)
  .superRefine((questions, context) => {
    questions.forEach((question, index) => {
      const problem = questionProblem(question);
      if (problem) {
        context.addIssue({ code: 'custom', message: `Question ${index + 1}: ${problem}` });
      }
    });
    const prompts = questions.map((question) => tidyQuestion(question).prompt.toLowerCase());
    if (new Set(prompts).size < prompts.length) {
      context.addIssue({ code: 'custom', message: 'Two of your questions are the same.' });
    }
  })
  .transform((questions) => questions.map(tidyQuestion));

const columns = {
  id: roleQuestions.id,
  kind: roleQuestions.kind,
  prompt: roleQuestions.prompt,
  options: roleQuestions.options,
  isRequired: roleQuestions.isRequired,
};

const isSame = (a: QuestionInput, b: QuestionInput) =>
  a.kind === b.kind &&
  a.prompt === b.prompt &&
  a.isRequired === b.isRequired &&
  a.options.length === b.options.length &&
  a.options.every((option, index) => option === b.options[index]);

/** The questions a role asks now. What a role asks is public to candidates. */
export async function loadRoleQuestions(
  roleId: number,
  tx: DbOrTx = getDb(),
): Promise<RoleQuestion[]> {
  return tx
    .select(columns)
    .from(roleQuestions)
    .where(and(eq(roleQuestions.roleId, roleId), isNull(roleQuestions.deletedAt)))
    .orderBy(asc(roleQuestions.position));
}

/**
 * Save them with the role. The caller has checked whose role it is and holds its lock. A question
 * that reads the same stays the same one, so the answers to it stay together; any other is
 * retired, and the applications that answered it keep it.
 */
export async function saveRoleQuestions(
  tx: DbOrTx,
  roleId: number,
  questions: QuestionInput[],
  now: Date,
): Promise<void> {
  const before = await loadRoleQuestions(roleId, tx);
  const kept = questions.map((question) => before.find((old) => isSame(old, question)) ?? null);
  if (before.length > 0) {
    // All leave their places first: the order can change without two in one place.
    await tx
      .update(roleQuestions)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        inArray(
          roleQuestions.id,
          before.map((old) => old.id),
        ),
      );
  }
  for (const [position, question] of questions.entries()) {
    const old = kept[position];
    if (old) {
      await tx
        .update(roleQuestions)
        .set({ position, deletedAt: null })
        .where(eq(roleQuestions.id, old.id));
    } else {
      await tx
        .insert(roleQuestions)
        .values({ roleId, position, ...question, createdAt: now, updatedAt: now });
    }
  }
}

// --- answers -----------------------------------------------------------------------------------

export interface GivenAnswer {
  questionId: number;
  answer: string;
}
const QUESTIONS_CHANGED =
  'The team changed its questions just now. Reload the page and answer them as they are.';

function checkAnswer(question: RoleQuestion, typed: string): string {
  const which = `“${question.prompt}”`;
  const answer = typed
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .trim();
  if (!answer) {
    if (question.isRequired) throw errors.validation(`Answer ${which}`);
    return '';
  }
  switch (question.kind) {
    case 'yes_no':
      if (answer !== 'yes' && answer !== 'no')
        throw errors.validation(`Choose yes or no: ${which}`);
      return answer;
    case 'choice':
      if (!question.options.includes(answer)) {
        throw errors.validation(`Choose one of the answers: ${which}`);
      }
      return answer;
    case 'number': {
      if (!/^\d{1,7}(\.\d)?$/.test(answer) || Number(answer) > LARGEST_NUMBER) {
        throw errors.validation(`Answer with a number: ${which}`);
      }
      return String(Number(answer));
    }
    case 'text':
      if (answer.length > ANSWER_LIMIT) {
        throw errors.validation(`Keep the answer under ${ANSWER_LIMIT} characters: ${which}`);
      }
      return answer;
  }
}

/** Check the answers against the questions as they are now. Under the role's lock. */
export async function checkAnswers(
  tx: DbOrTx,
  roleId: number,
  given: GivenAnswer[],
): Promise<GivenAnswer[]> {
  const questions = await loadRoleQuestions(roleId, tx);
  if (given.some(({ questionId }) => !questions.some(({ id }) => id === questionId))) {
    throw errors.conflict(QUESTIONS_CHANGED);
  }
  const answered = new Map(given.map(({ questionId, answer }) => [questionId, answer]));
  // One they were never shown: they are told to look again, not that they forgot it.
  if (questions.some(({ id, isRequired }) => isRequired && !answered.has(id))) {
    throw errors.conflict(QUESTIONS_CHANGED);
  }
  return questions
    .map((question) => ({
      questionId: question.id,
      answer: checkAnswer(question, answered.get(question.id) ?? ''),
    }))
    .filter(({ answer }) => answer !== '');
}

export async function insertAnswers(
  tx: DbOrTx,
  applicationId: number,
  answers: GivenAnswer[],
  now: Date,
): Promise<void> {
  if (answers.length === 0) return;
  await tx.insert(applicationAnswers).values(
    answers.map(({ questionId, answer }) => ({
      applicationId,
      roleQuestionId: questionId,
      answer,
      createdAt: now,
    })),
  );
}

export interface AnswerView {
  questionId: number;
  kind: QuestionKind;
  prompt: string;
  answer: string;
}

/** What these applications answered, by application. Only those of this company are read. */
export async function loadAnswers(
  side: { companyId: number } | { candidateUserId: number },
  applicationIds: number[],
): Promise<Map<number, AnswerView[]>> {
  const found = new Map<number, AnswerView[]>();
  if (applicationIds.length === 0) return found;
  const rows = await getDb()
    .select({
      applicationId: applicationAnswers.applicationId,
      questionId: roleQuestions.id,
      kind: roleQuestions.kind,
      prompt: roleQuestions.prompt,
      answer: applicationAnswers.answer,
    })
    .from(applicationAnswers)
    .innerJoin(applications, eq(applications.id, applicationAnswers.applicationId))
    .innerJoin(roleQuestions, eq(roleQuestions.id, applicationAnswers.roleQuestionId))
    .where(
      and(
        inArray(applicationAnswers.applicationId, applicationIds),
        'companyId' in side
          ? eq(applications.companyId, side.companyId)
          : eq(applications.candidateUserId, side.candidateUserId),
      ),
    )
    .orderBy(asc(roleQuestions.position), asc(roleQuestions.id));
  for (const { applicationId, ...answer } of rows) {
    found.set(applicationId, [...(found.get(applicationId) ?? []), answer]);
  }
  return found;
}

/** Which of the role's questions were asked, for the filter: only of a role of this company. */
export async function loadCompanyQuestions(
  companyId: number,
  roleId: number,
): Promise<RoleQuestion[]> {
  return getDb()
    .select(columns)
    .from(roleQuestions)
    .innerJoin(roles, eq(roles.id, roleQuestions.roleId))
    .where(
      and(
        eq(roleQuestions.roleId, roleId),
        eq(roles.companyId, companyId),
        isNull(roleQuestions.deletedAt),
      ),
    )
    .orderBy(asc(roleQuestions.position));
}
