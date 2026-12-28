(() => {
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
// Follow-up mails with fixed sentences. No AI: the same answers always give the same mail.

const SITUATIONS = {
  interviewed: { label: 'I had an interview and have heard nothing', date: 'Date of the interview', wait: 5, why: 'five working days after the interview' },
  applied: { label: 'I applied and have heard nothing', date: 'Date you applied', wait: 7, why: 'seven working days after you applied' },
  promised: { label: 'HR gave me a date and it has passed', date: 'Date they gave you', wait: 1, why: 'one working day after the date they gave' },
  offer: { label: 'They said an offer letter is coming', date: 'Date they said it would come', wait: 1, why: 'one working day after the date they gave' },
  second: { label: 'My first follow-up got no reply', date: 'Date of your first follow-up', wait: 5, why: 'five working days after your first follow-up' },
};

const day = (d) => `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${sayDay(d).split(' ')[1]}`;
const clean = (text, most = 80) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const article = (words) => words.replace(/^(about|on)\s+/i, '').replace(/[.!?,;:]+$/, '');

/** Gives { subject, body, sendOn, why }. Missing answers become [gaps in brackets], so nothing false is ever said. */
function writeFollowUp({ situation, theirName, yourName, role, company, date, topic, otherOffer = false, otherDeadline }) {
  const s = SITUATIONS[situation] ?? SITUATIONS.interviewed;
  const on = date instanceof Date ? date : readDay(date);
  const deadline = otherDeadline instanceof Date ? otherDeadline : readDay(otherDeadline);
  const who = clean(theirName) || '[name]';
  const me = clean(yourName) || '[Your name]';
  const job = clean(role) || '[role]';
  const place = clean(company);
  const at = place ? ` at ${place}` : '';
  const when = on ? day(on) : '[date]';
  const about = article(clean(topic, 120));
  const subject = {
    interviewed: `${job} interview, ${on ? `${on.getUTCDate()} ${sayDay(on).split(' ')[1]}` : '[date]'}: any update?`,
    applied: `My application for ${job}`,
    promised: `${job}: checking on the decision`,
    offer: `${job}: checking on the offer letter`,
    second: `${job}: one last check`,
  }[situation] ?? `${job}: any update?`;
  const open = {
    interviewed: `Thank you for the ${job} interview on ${when}.${about ? ` I enjoyed talking about ${about}.` : ''} I am still keen on the role.`,
    applied: `I applied for the ${job} role${at} on ${when}.${about ? ` I have worked on ${about}, which is close to this role.` : ''} I am still interested.`,
    promised: `You had said I would hear about the ${job} role by ${when}, so I am checking in.${about ? ` I am still keen, more so after we spoke about ${about}.` : ' I am still keen on it.'}`,
    offer: `You had said the offer letter for the ${job} role would come by ${when}. I have not received it yet.${about ? ` I am looking forward to working on ${about}.` : ''}`,
    second: `I wrote on ${when} about the ${job} role${at}.${about ? ` I am still interested, mainly for the work on ${about}.` : ' I am still interested.'}`,
  }[SITUATIONS[situation] ? situation : 'interviewed'];
  const hurry = otherOffer
    ? `I also have another offer and must reply ${deadline ? `by ${day(deadline)}` : 'by [date]'}. I would like to hear from you first.`
    : '';
  const ask = {
    interviewed: 'Is there any update, or a date by which I should expect one?',
    applied: 'Is the role still open? I can send anything else you need.',
    promised: 'Is there a new date I should keep in mind?',
    offer: 'Is anything pending from my side, or is there a new date?',
    second: 'If the role is filled or on hold, a one-line reply is enough and I will close it at my end.',
  }[SITUATIONS[situation] ? situation : 'interviewed'];
  return {
    subject,
    body: [`Hi ${who},`, open, hurry, ask, `Thank you,\n${me}`].filter(Boolean).join('\n\n'),
    sendOn: on ? addWorkingDays(on, s.wait) : null,
    why: s.why,
  };
}
const wordCount = (text) => text.split(/\s+/).filter(Boolean).length;
/** The suggested day, or the next working day from today when that has passed. */
const sendDay = (suggested, today) => (suggested > today ? suggested : toWeekday(today));
const mailLink = ({ subject, body }) => `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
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

const tell = announcer(byId('said'), 1400);
// The words asked for depend on what happened, so that the sentence they go into stays true.
const topics = {
  interviewed: ['One thing you talked about (optional)', 'the monthly stock report', 'It goes after "I enjoyed talking about", so start with a small letter.'],
  applied: ['Work you have done that is close to this role (optional)', 'sales reports for store teams', 'It goes after "I have worked on", so start with a small letter.'],
  promised: ['One thing you talked about (optional)', 'the new stores in Nagpur', 'It goes after "after we spoke about", so start with a small letter.'],
  offer: ['Work you will do there (optional)', 'the billing project', 'It goes after "looking forward to working on", so start with a small letter.'],
  second: ['The part of the work you want most (optional)', 'store reports', 'It goes after "mainly for the work on", so start with a small letter.'],
};
const work = () => {
  const situation = byId('situation').value, s = SITUATIONS[situation];
  byId('dateL').textContent = s.date;
  const [label, example, hint] = topics[situation];
  byId('topicL').textContent = label; byId('topic').placeholder = example; byId('topicH').textContent = hint;
  byId('companyF').hidden = !['applied', 'second'].includes(situation);
  byId('deadlineF').hidden = !byId('other').checked;
  const typed = byId('date').value, date = readDay(typed), today = todayHere();
  const early = date && date > today;
  complain(byId('date'), early ? (situation === 'promised' || situation === 'offer' ? 'This date has not passed yet. Wait for it.' : 'This date is in the future. Check it.') : '');
  const mail = writeFollowUp({ situation, theirName: byId('their').value, yourName: byId('me').value, role: byId('role').value, company: byId('company').value, date, topic: byId('topic').value, otherOffer: byId('other').checked, otherDeadline: byId('deadline').value });
  putWords(byId('f-interviewed-s'), mail.subject);
  putWords(byId('f-interviewed-b'), mail.body);
  byId('open').href = mailLink(mail);
  if (!date) byId('send').textContent = 'Add the date to see which day to send it.';
  else {
    const day = sendDay(mail.sendOn, today), late = +day !== +mail.sendOn;
    byId('send').textContent = +day === +today ? `You can send it today. The usual wait is ${mail.why.replace(/^(\w+ working days?) .*/, '$1')}.`
      : late ? `The usual wait is over. Send it on ${sayFullDay(day)}, the next working day.`
      : `Send it on ${sayFullDay(day)}: ${mail.why}. We skip weekends, but not public holidays.`;
  }
  const gaps = (mail.subject + mail.body).match(/\[[^\]]+\]/g);
  tell(`Mail updated.${gaps ? ` Still to fill: ${[...new Set(gaps)].join(', ').replace(/[[\]]/g, '')}.` : ' Nothing left to fill.'} ${byId('send').textContent}`);
};
const form = document.querySelector('#follow form');
form.addEventListener('input', work);
form.addEventListener('submit', (e) => { e.preventDefault(); work(); });
addEventListener('pageshow', (e) => { if (e.persisted) work(); });
work();
})();
