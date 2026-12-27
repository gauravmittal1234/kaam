import { parseId } from '@/lib/http/api';
import { indiaDate } from '@/lib/india-time';

const dayTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});

const time = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});
const longDay = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Asia/Kolkata',
});

/** India time, whatever the server's zone. */
export const formatWhen = (date: Date): string => dayTime.format(date);
export const formatTime = (date: Date): string => time.format(date);

/** How long something has waited, in one unit: "3 days", "5 h". */
export function formatAge(since: Date, now: Date): string {
  const minutes = Math.max(1, Math.floor((now.getTime() - since.getTime()) / 60_000));
  if (minutes >= 1440) {
    const days = Math.floor(minutes / 1440);
    return `${days} ${days === 1 ? 'day' : 'days'}`;
  }
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h` : `${minutes} min`;
}

/** Newest first, in parts of one day each, as days are in India. */
export function groupByDay<Item extends { createdAt: Date }>(
  items: Item[],
  now: Date,
): { day: string; label: string; items: Item[] }[] {
  const today = indiaDate(now);
  const yesterday = indiaDate(new Date(now.getTime() - 86_400_000));
  const days = new Map<string, Item[]>();
  for (const item of items) {
    const day = indiaDate(item.createdAt);
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return [...days].map(([day, inIt]) => ({
    day,
    label:
      day === today
        ? 'Today'
        : day === yesterday
          ? 'Yesterday'
          : longDay.format((inIt[0] as Item).createdAt),
    items: inIt,
  }));
}

function duration(ms: number): string {
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `${days} ${days === 1 ? 'day' : 'days'}${hours ? ` ${hours} h` : ''}`;
  if (hours > 0) return `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
  return `${minutes} min`;
}

/** A time limit in words: "1 h 35 min left", "Overdue by 2 days". */
export function formatClock(dueAt: Date, now: Date): { text: string; isLate: boolean } {
  const left = dueAt.getTime() - now.getTime();
  return left < 0
    ? { text: `Overdue by ${duration(-left)}`, isLate: true }
    : { text: `${duration(left)} left`, isLate: false };
}

/** An id from an address or a search box. */
export const parsePageId = (value: string | string[] | undefined): number | null =>
  typeof value === 'string' ? parseId(value) : null;
