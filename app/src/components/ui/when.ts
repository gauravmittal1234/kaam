const zone = { timeZone: 'Asia/Kolkata' } as const;
const dayOf = new Intl.DateTimeFormat('en-CA', { ...zone, dateStyle: 'short' });
const time = new Intl.DateTimeFormat('en-IN', {
  ...zone,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const thisYear = new Intl.DateTimeFormat('en-IN', { ...zone, day: 'numeric', month: 'short' });
const otherYear = new Intl.DateTimeFormat('en-IN', { ...zone, month: 'short', year: 'numeric' });

/**
 * A moment for the edge of a row, in India time: the time today, "Yesterday", the day this year,
 * the month before that. For the server: in the browser it could differ from what was drawn.
 */
export function shortWhen(at: Date, now: Date = new Date()): string {
  const day = dayOf.format(at);
  if (day === dayOf.format(now)) return time.format(at);
  if (day === dayOf.format(new Date(now.getTime() - 86_400_000))) return 'Yesterday';
  return day.slice(0, 4) === dayOf.format(now).slice(0, 4)
    ? thisYear.format(at)
    : otherYear.format(at);
}
