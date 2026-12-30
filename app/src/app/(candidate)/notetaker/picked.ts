import { indiaDate } from '@/lib/india-time';
import { listBookedInterviews, listOwnInterviews } from '@/modules/interviews';
import type { InterviewChoice } from '@/modules/notetaker';

/**
 * Which of the person's own interviews a link means: by the recorder's id, or by the number of
 * an interview on their calendar. Any other id picks nothing.
 */
export async function pickedFrom(
  userId: number,
  choices: InterviewChoice[],
  { choice, interview }: { choice?: string | string[]; interview?: string | string[] },
): Promise<string | null> {
  if (interview === undefined) return choices.find((each) => each.id === choice)?.id ?? null;
  const own = (await listOwnInterviews(userId)).find((each) => String(each.id) === interview);
  if (!own) return null;
  return choiceOf(own, choices);
}

const choiceOf = (own: { id: number; pitchId: number | null }, choices: InterviewChoice[]) =>
  choices.find((each) => own.pitchId !== null && each.id === `int_${own.pitchId}`)?.id ??
  choices.find((each) => each.id === `booked_${own.id}`)?.id ??
  null;

const DAY_MS = 86_400_000;

/**
 * The interview somebody most likely means when no link said which: the one that is going on, or
 * the only one today. With two to choose from, the choice is theirs.
 */
export async function likelyNow(
  userId: number,
  choices: InterviewChoice[],
  now = new Date(),
): Promise<string | null> {
  const near = await listBookedInterviews(userId, {
    from: new Date(now.getTime() - DAY_MS),
    to: new Date(now.getTime() + DAY_MS),
  });
  const going = near.filter((each) => each.startsAt <= now && each.endsAt > now);
  const today = near.filter((each) => indiaDate(each.startsAt) === indiaDate(now));
  const [only, ...others] = going.length > 0 ? going : today;
  return only && others.length === 0 ? choiceOf(only, choices) : null;
}
