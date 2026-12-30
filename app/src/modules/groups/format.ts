/** Dates on group screens, in India's time, the same on the server and in the browser. */
const day = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});
const dayTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});
const shortDay = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
});
/** For a phone: "30 Dec". */
export const formatShortDay = (date: Date | string) => shortDay.format(new Date(date));
export const formatDay = (date: Date | string) => day.format(new Date(date));
export const formatDayTime = (date: Date | string) => dayTime.format(new Date(date));
