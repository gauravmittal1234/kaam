import { loadRoleQuestions } from '@/modules/hiring';
import { suggestAnswer } from './suggest-answer';
import type { AskedQuestion } from '@/modules/hiring/components';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';

/** What the role asks this candidate, each with what their own profile already says to it. */
export async function askedQuestions(
  userId: number,
  role: { id: number; title: string },
): Promise<AskedQuestion[]> {
  const questions = await loadRoleQuestions(role.id);
  if (questions.length === 0) return [];
  const [profile, preferences] = await Promise.all([
    getConfirmedProfile(userId),
    getPreferences(userId),
  ]);
  return questions.map((question) => ({
    ...question,
    suggestion: profile ? suggestAnswer(question, role.title, { profile, preferences }) : null,
  }));
}
