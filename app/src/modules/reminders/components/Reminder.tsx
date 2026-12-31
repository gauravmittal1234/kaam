import { indiaDate, writeNearDay } from '@/lib/india-time';
import { getReminder, listChoices } from '../index';
import { dayLimits } from '../when';
import { RemindMe } from './RemindMe';

/** The reminder on one application of the signed-in candidate. */
export async function ApplicationReminder({
  userId,
  pitchId,
  about,
}: {
  userId: number;
  pitchId: number;
  about: string;
}) {
  const now = new Date();
  const [reminder, options] = await Promise.all([
    getReminder(userId, pitchId, { now }),
    listChoices(userId, pitchId, { now }),
  ]);
  return (
    <RemindMe
      pitchId={pitchId}
      about={about}
      reminder={
        reminder && {
          day: writeNearDay(indiaDate(reminder.remindAt)),
          date: indiaDate(reminder.remindAt),
          note: reminder.note,
          isDue: reminder.isDue,
        }
      }
      options={options}
      limits={dayLimits(now)}
    />
  );
}
