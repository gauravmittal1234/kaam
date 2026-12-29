(() => {
// Rupees the Indian way: 12,34,567. Shared by the pages and by the build.
function groupIndian(n) {
  const whole = Math.round(Math.abs(n)).toString();
  const last = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (Math.round(n) < 0 ? '-' : '') + (rest ? rest + ',' : '') + last;
}
function rupees(n) {
  const text = groupIndian(n);
  return text.startsWith('-') ? '-₹' + text.slice(1) : '₹' + text;
}
/** "₹12 lakh", "₹1.5 crore": the way people say it. */
function inWords(n) {
  const tidy = (x) => String(Math.round(x * 100) / 100);
  if (n >= 1e7) return `₹${tidy(n / 1e7)} crore`;
  if (n >= 1e5) return `₹${tidy(n / 1e5)} lakh`;
  return rupees(n);
}
/** Reads what a person types: "12,00,000", "₹ 12 lakh", "12.5L", "1.2 cr", "80k". Null when it is not an amount. */
function readRupees(text) {
  const m = String(text ?? '').trim().toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, '')
    .match(/^(\d+(?:\.\d+)?|\.\d+)(lakhs?|lacs?|lpa|l|crores?|cr|k|thousand)?$/);
  if (!m) return null;
  const unit = m[2] || '';
  const times = unit.startsWith('l') ? 1e5 : unit.startsWith('c') ? 1e7 : unit ? 1e3 : 1;
  return Math.round(Number(m[1]) * times);
}
// Notice period dates. Every date is a plain calendar day kept in UTC, so a time zone can never move it.
const DAY = 86400000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2027-01-05" to a day, or null when there is no such day (31 February, or a half-typed year). */
function readDay(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text ?? '').trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const day = new Date(Date.UTC(y, mo, d));
  return y >= 1990 && y <= 2100 && day.getUTCMonth() === mo && day.getUTCDate() === d ? day : null;
}
const iso = (day) => day.toISOString().slice(0, 10);
const addDays = (day, n) => new Date(day.getTime() + n * DAY);
const daysBetween = (a, b) => Math.round((b - a) / DAY);
const isWeekend = (day) => day.getUTCDay() === 0 || day.getUTCDay() === 6;
const sayDay = (day) => `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
const sayFullDay = (day) => `${WEEKDAYS[day.getUTCDay()]}, ${sayDay(day)}`;
/** The day itself, or the next Monday when it falls on a Saturday or Sunday. */
function toWeekday(day) {
  while (isWeekend(day)) day = addDays(day, 1);
  return day;
}
function addWorkingDays(day, n) {
  while (n > 0) { day = addDays(day, 1); if (!isWeekend(day)) n -= 1; }
  return day;
}

/** The same date `n` months on. A month without that date gives its last day: 31 December and 2 months is 28 February. */
function addMonths(day, n) {
  const y = day.getUTCFullYear(), m = day.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day.getUTCDate(), last)));
}

/**
 * The last day of a notice of `length` days or calendar months.
 * `countsFirstDay`: the day of resigning is itself day 1. It ends one day sooner, except where the
 * last month is too short to hold the date: notice that starts on 31 December for 2 months ends on 28 February either way.
 */
function noticeEnds(resigned, { length, unit }, countsFirstDay) {
  if (unit === 'days') return addDays(resigned, countsFirstDay ? length - 1 : length);
  const same = addMonths(resigned, length);
  return countsFirstDay && same.getUTCDate() === resigned.getUTCDate() ? addDays(same, -1) : same;
}

/** Everything the page shows. `today` is passed in, so the result can be tested. */
function workOutNotice({ resigned, length, unit = 'days', countsFirstDay = false, leaveDays = 0, buyoutDays = 0, monthlyPay = 0, today }) {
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

function confirmMail({ resigned, lastDay, length, unit, leaveDays = 0, buyoutDays = 0 }) {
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
function calendarFile(lastDay, stamp) {
  const flat = (day) => iso(day).replaceAll('-', '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rolish//Notice period calculator//EN', 'BEGIN:VEVENT',
    `UID:last-working-day-${flat(lastDay)}@rolish.in`, `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    `DTSTART;VALUE=DATE:${flat(lastDay)}`, `DTEND;VALUE=DATE:${flat(addDays(lastDay, 1))}`,
    'SUMMARY:Last working day', 'DESCRIPTION:Worked out from your notice period. Check that HR has confirmed this date in writing.',
    'TRANSP:TRANSPARENT', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
// Small helpers for the forms of the tools. Nothing here is sent or saved.
const byId = (id) => document.getElementById(id);
function complain(input, words) {
  const field = input.closest('.field'), box = byId(`${input.id}E`);
  field.classList.toggle('bad', Boolean(words));
  if (words) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  if (box) box.textContent = words || '';
  return !words;
}
/** Reads the result out once typing has stopped, not at every key. */
function announcer(box, wait = 900) {
  let timer, last = '';
  return (words) => { clearTimeout(timer); timer = setTimeout(() => { if (words !== last) box.textContent = last = words; }, wait); };
}
/** Puts words into a box; [words in brackets] are marked as the parts to change. */
function putWords(box, text) {
  const parts = (line) => line.split(/(\[[^\]]+\])/).filter(Boolean).map((part) => {
    if (!/^\[.+\]$/.test(part)) return document.createTextNode(part);
    const mark = document.createElement('mark'); mark.textContent = part; return mark;
  });
  if (box.classList.contains('letter-b')) {
    box.replaceChildren(...text.split('\n\n').map((para) => {
      const p = document.createElement('p');
      para.split('\n').forEach((line, i) => { if (i) p.append(document.createElement('br')); p.append(...parts(line)); });
      return p;
    }));
  } else box.replaceChildren(...parts(text));
}
function printTool() {
  const root = document.documentElement;
  root.classList.add('print-tool');
  addEventListener('afterprint', () => root.classList.remove('print-tool'), { once: true });
  print();
}
function todayHere() {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

const tell = announcer(byId('said'));
const whole = (input, least, most, words) => {
  const text = input.value.trim() || '0';
  return complain(input, /^\d+$/.test(text) && +text >= least && +text <= most ? '' : words) ? +text : null;
};
let shown = null;

const work = () => {
  const own = byId('notice-is').value === 'own';
  byId('ownF').hidden = !own;
  const resigned = readDay(byId('resigned').value);
  complain(byId('resigned'), resigned ? '' : 'Enter the full date you resigned.');
  const length = own ? whole(byId('own'), 1, 365, 'Enter a number of days from 1 to 365.') : parseInt(byId('notice-is').value, 10);
  const unit = own ? 'days' : byId('notice-is').value.split(' ')[1];
  const leaveDays = whole(byId('leave'), 0, 365, 'Enter a whole number of days, or 0.');
  const buyoutDays = whole(byId('buyout'), 0, 365, 'Enter a whole number of days, or 0.');
  const typedPay = byId('pay').value.trim();
  const pay = typedPay ? readRupees(typedPay) : 0;
  complain(byId('pay'), pay === null ? 'Enter an amount like 60,000.' : '');
  if (!resigned || length === null || leaveDays === null || buyoutDays === null || pay === null) return blank();

  const countsFirstDay = byId('first').checked;
  const n = workOutNotice({ resigned, length, unit, countsFirstDay, leaveDays, buyoutDays, monthlyPay: pay, today: todayHere() });
  if (n.error) {
    complain(byId(buyoutDays ? 'buyout' : 'leave'), `Your notice is ${n.noticeDays} days. Leave and buyout together cannot be more than that.`);
    return blank();
  }
  shown = n;
  const day = sayFullDay(n.lastDay);
  byId('last').textContent = day;
  const isOver = +n.lastDay < +todayHere();
  byId('weekend').textContent = isOver ? 'This day has passed. Check the date you resigned.' : n.weekend ? `This is a ${day.split(',')[0]}. If your office is shut, ask HR if the letter will say ${sayFullDay(n.fridayBefore)} or ${sayFullDay(n.mondayAfter)}.` : '';
  byId('weekend').hidden = !isOver && !n.weekend;
  byId('otherL').textContent = countsFirstDay ? 'If the next day is day 1' : 'If the day you resigned is day 1';
  byId('other').textContent = +n.otherWay === +n.lastDay ? 'The same date' : sayFullDay(n.otherWay);
  byId('joinDay').textContent = sayFullDay(n.joinFrom);
  byId('leftRow').hidden = false;
  byId('leftL').textContent = n.daysLeft < 0 ? 'Since your last day' : 'Days left from today';
  byId('left').textContent = n.daysLeft === 0 ? 'Today is the last day' : `${Math.abs(n.daysLeft)} ${Math.abs(n.daysLeft) === 1 ? 'day' : 'days'}`;
  byId('costRow').hidden = !buyoutDays;
  byId('cost').textContent = n.buyout ? rupees(n.buyout) : 'Enter your monthly pay';
  const mail = confirmMail({ resigned, lastDay: n.lastDay, length, unit, leaveDays, buyoutDays });
  putWords(byId('f-notice-mail-s'), mail.subject);
  putWords(byId('f-notice-mail-b'), mail.body);
  byId('cal').disabled = byId('print').disabled = false;
  tell(`Last working day: ${day}.${n.buyout ? ` Buyout about ${rupees(n.buyout)}.` : ''}`);
};
const blank = () => {
  shown = null;
  byId('last').textContent = 'Check the marked box';
  byId('weekend').hidden = byId('leftRow').hidden = byId('costRow').hidden = true;
  byId('other').textContent = byId('joinDay').textContent = 'Not worked out';
  byId('cal').disabled = byId('print').disabled = true;
  tell('Check the marked box.');
};

// The page starts on its worked example; a visitor starts from today.
byId('resigned').value = iso(todayHere());
const form = document.querySelector('#notice form');
form.addEventListener('input', work);
form.addEventListener('submit', (e) => { e.preventDefault(); work(); });
addEventListener('pageshow', (e) => { if (e.persisted) work(); });
byId('cal').addEventListener('click', () => {
  if (!shown) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([calendarFile(shown.lastDay, new Date())], { type: 'text/calendar' }));
  a.download = 'last-working-day.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
});
byId('print').addEventListener('click', printTool);
work();
})();
