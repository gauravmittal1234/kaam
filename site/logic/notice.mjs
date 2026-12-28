// Notice period dates. Every date is a plain calendar day kept in UTC, so a time zone can never move it.
export const DAY = 86400000;
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2027-01-05" to a day, or null when there is no such day (31 February, or a half-typed year). */
export function readDay(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text ?? '').trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const day = new Date(Date.UTC(y, mo, d));
  return y >= 1990 && y <= 2100 && day.getUTCMonth() === mo && day.getUTCDate() === d ? day : null;
}
export const iso = (day) => day.toISOString().slice(0, 10);
export const addDays = (day, n) => new Date(day.getTime() + n * DAY);
export const daysBetween = (a, b) => Math.round((b - a) / DAY);
export const isWeekend = (day) => day.getUTCDay() === 0 || day.getUTCDay() === 6;
export const sayDay = (day) => `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
export const sayFullDay = (day) => `${WEEKDAYS[day.getUTCDay()]}, ${sayDay(day)}`;
/** The day itself, or the next Monday when it falls on a Saturday or Sunday. */
export function toWeekday(day) {
  while (isWeekend(day)) day = addDays(day, 1);
  return day;
}
export function addWorkingDays(day, n) {
  while (n > 0) { day = addDays(day, 1); if (!isWeekend(day)) n -= 1; }
  return day;
}

/** The same date `n` months on. A month without that date gives its last day: 31 December and 2 months is 28 February. */
export function addMonths(day, n) {
  const y = day.getUTCFullYear(), m = day.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day.getUTCDate(), last)));
}

/**
 * The last day of a notice of `length` days or calendar months.
 * `countsFirstDay`: the day of resigning is itself day 1. It ends one day sooner, except where the
 * last month is too short to hold the date: notice that starts on 31 December for 2 months ends on 28 February either way.
 */
export function noticeEnds(resigned, { length, unit }, countsFirstDay) {
  if (unit === 'days') return addDays(resigned, countsFirstDay ? length - 1 : length);
  const same = addMonths(resigned, length);
  return countsFirstDay && same.getUTCDate() === resigned.getUTCDate() ? addDays(same, -1) : same;
}

/** Everything the page shows. `today` is passed in, so the result can be tested. */
export function workOutNotice({ resigned, length, unit = 'days', countsFirstDay = false, leaveDays = 0, buyoutDays = 0, monthlyPay = 0, today }) {
  const full = noticeEnds(resigned, { length, unit }, countsFirstDay);
  const noticeDays = daysBetween(resigned, full) + (countsFirstDay ? 1 : 0);
  const fewer = leaveDays + buyoutDays;
  if (fewer > noticeDays) return { error: 'too-many', noticeDays };
  const lastDay = addDays(full, -fewer);
  const otherWay = addDays(noticeEnds(resigned, { length, unit }, !countsFirstDay), -fewer);
  return {
    noticeDays, full, lastDay, otherWay,
    joinFrom: toWeekday(addDays(lastDay, 1)),
    weekend: isWeekend(lastDay),
    fridayBefore: isWeekend(lastDay) ? addDays(lastDay, lastDay.getUTCDay() === 6 ? -1 : -2) : null,
    mondayAfter: isWeekend(lastDay) ? toWeekday(lastDay) : null,
    daysLeft: today ? daysBetween(today, lastDay) : null,
    buyout: buyoutDays > 0 && monthlyPay > 0 ? (monthlyPay / 30) * buyoutDays : 0,
  };
}

export function confirmMail({ resigned, lastDay, length, unit, leaveDays = 0, buyoutDays = 0 }) {
  const word = unit === 'days' ? 'day' : 'month';
  const less = [leaveDays && `${leaveDays} ${leaveDays === 1 ? 'day' : 'days'} of leave adjusted`, buyoutDays && `${buyoutDays} ${buyoutDays === 1 ? 'day' : 'days'} of buyout`].filter(Boolean).join(' and ');
  return {
    subject: `Confirming my last working day: ${sayDay(lastDay)}`,
    body: `Hi [HR name],

I resigned on ${sayDay(resigned)}. My notice period is ${length} ${word}${length === 1 ? '' : 's'}${less ? `, with ${less}` : ''}, so by my count my last working day is ${sayFullDay(lastDay)}.

Please confirm this date by reply. If your count is different, tell me the date you have and how it was worked out.

Please also tell me what I need to finish or return before then.

Thank you,
[Your name]
[Employee ID]`,
  };
}

/** A calendar file with one all-day entry. Lines end in CRLF, as the format asks. */
export function calendarFile(lastDay, stamp) {
  const flat = (day) => iso(day).replaceAll('-', '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rolish//Notice period calculator//EN', 'BEGIN:VEVENT',
    `UID:last-working-day-${flat(lastDay)}@rolish.in`, `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    `DTSTART;VALUE=DATE:${flat(lastDay)}`, `DTEND;VALUE=DATE:${flat(addDays(lastDay, 1))}`,
    'SUMMARY:Last working day', 'DESCRIPTION:Worked out from your notice period. Check that HR has confirmed this date in writing.',
    'TRANSP:TRANSPARENT', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
