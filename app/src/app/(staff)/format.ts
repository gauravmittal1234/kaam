import { parseId } from '@/lib/http/api';

const dayTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});

/** India time, whatever the server's zone. */
export const formatWhen = (date: Date): string => dayTime.format(date);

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
