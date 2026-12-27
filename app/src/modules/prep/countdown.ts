import { indiaDate } from '@/lib/india-time';

const DAY = 24 * 60 * 60 * 1000;

/** How far off an interview is, by the calendar in India: "Today", "Tomorrow", "In 3 days". */
export function countdown(startsAt: Date, now: Date): string {
  const days = Math.round((Date.parse(indiaDate(startsAt)) - Date.parse(indiaDate(now))) / DAY);
  if (days < 0 || (days === 0 && startsAt < now)) return 'Done';
  if (days === 0) return 'Today';
  return days === 1 ? 'Tomorrow' : `In ${days} days`;
}
