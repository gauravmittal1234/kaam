/** The count of open jobs on the first page. Figures older than this are not shown: see site/logic/make-jobs.ts. */
export const KEEP_DAYS = 21;
/** Whole days since the day of the count, "2026-12-30". A day that cannot be read is old. */
export const isOld = (counted, now = Date.now()) => !(Math.floor((now - Date.parse(`${counted}T00:00:00+05:30`)) / 864e5) <= KEEP_DAYS);
