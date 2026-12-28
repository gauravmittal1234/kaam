// The list of companies that raised money and have open jobs: how old it is, and what the filters show.
// Days are written 2026-12-29 and counted in the reader's own calendar.
export const OLD_AFTER = 90;
export const STALE_AFTER = 14;
export const daysSince = (day, today) => Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
export const isOld = (raisedOn, today) => daysSince(raisedOn, today) > OLD_AFTER;
export const isStale = (checkedOn, today) => daysSince(checkedOn, today) > STALE_AFTER;

/** Which rows to show, in which order. A row is { name, cities, work, date, jobs }. */
export const choose = (rows, { city = '', work = '', sort = 'date' }) => rows
  .filter((r) => (!city || r.cities.includes(city)) && (!work || r.work.includes(work)))
  .sort((a, b) => (sort === 'jobs' ? b.jobs - a.jobs : 0) || b.date.localeCompare(a.date) || b.name.localeCompare(a.name));

export const sayCount = (shown, all) => (shown === all ? `${all} companies` : `${shown} of ${all} companies`);
