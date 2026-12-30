import { listOwnInterviews } from '@/modules/interviews';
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
  return (
    choices.find((each) => own.pitchId !== null && each.id === `int_${own.pitchId}`)?.id ??
    choices.find((each) => each.id === `booked_${own.id}`)?.id ??
    null
  );
}
