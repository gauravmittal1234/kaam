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
// CTC to in-hand pay for the tax year 2026-27, new tax regime, for a person living in India under
// the default regime with no income but salary. Sources are listed on the page.
const RULES = {
  year: '2026-27',
  // Income-tax Act 2025, section 202(1): the part of income up to `to` is taxed at `rate`.
  slabs: [[400000, 0], [800000, 0.05], [1200000, 0.1], [1600000, 0.15], [2000000, 0.2], [2400000, 0.25], [Infinity, 0.3]],
  standardDeduction: 75000, // section 19(1), serial 2
  rebateUpTo: 1200000, rebateMost: 60000, // section 156(2)
  surcharge: [[5000000, 0.1], [10000000, 0.15], [20000000, 0.25]], // above each limit
  cess: 0.04,
  pfRate: 0.12, pfWageLimit: 25000, pfWageLimitBefore: 15000, // the limit is a month's wages
  employerFundsUntaxed: 750000, // section 17(1)(h)
  gratuity: 15 / 26 / 12, // 15 days' wages a year, a month being 26 days: 4.81% of basic
};

const slabTax = (income) => {
  let tax = 0, from = 0;
  for (const [to, rate] of RULES.slabs) {
    if (income > from) tax += (Math.min(income, to) - from) * rate;
    from = to;
  }
  return tax;
};
const surchargeRate = (income) => RULES.surcharge.reduce((rate, [above, r]) => (income > above ? r : rate), 0);

/** Income tax for a year on taxable income, that is, after the standard deduction. */
function incomeTax(income) {
  income = Math.max(0, income);
  let tax = slabTax(income);
  let relief = 0;
  if (income <= RULES.rebateUpTo) relief = Math.min(tax, RULES.rebateMost);
  // Just above the limit, the tax is never more than the income above the limit.
  else relief = Math.max(0, tax - (income - RULES.rebateUpTo));
  tax -= relief;
  let surcharge = tax * surchargeRate(income);
  // The same idea at each surcharge limit.
  const limit = RULES.surcharge.map(([above]) => above).filter((above) => income > above).pop();
  if (limit) {
    const atLimit = slabTax(limit) * (1 + surchargeRate(limit));
    surcharge = Math.min(surcharge, Math.max(0, atLimit + (income - limit) - tax));
  }
  const cess = (tax + surcharge) * RULES.cess;
  return { relief, tax, surcharge, cess, total: tax + surcharge + cess };
}

/**
 * `pf`: 'limit' counts 12% of basic up to the wage limit, 'full' 12% of all of basic, 'none' no PF.
 * `basicShare` is a share of the fixed part of the CTC. Amounts are for a year unless the name says month.
 */
function inHand({ ctc, variable = 0, basicShare = 0.5, pf = 'limit', gratuityInCtc = true, professionalTax = 0 }, rules = RULES) {
  const fixed = ctc - variable;
  const basic = fixed * basicShare;
  const pfWages = pf === 'none' ? 0 : pf === 'full' ? basic : Math.min(basic, rules.pfWageLimit * 12);
  const employerPf = pfWages * rules.pfRate;
  const employeePf = employerPf;
  const gratuity = gratuityInCtc ? basic * rules.gratuity : 0;
  const gross = fixed - employerPf - gratuity;
  const taxedPf = Math.max(0, employerPf - rules.employerFundsUntaxed);
  // Professional tax is not taken off here: section 202(2) does not allow it in the new regime.
  const taxable = Math.max(0, gross + taxedPf - rules.standardDeduction);
  const taxableWithVariable = Math.max(0, gross + variable + taxedPf - rules.standardDeduction);
  const tax = incomeTax(taxable);
  const taxOnAll = incomeTax(taxableWithVariable);
  const year = gross - employeePf - professionalTax - tax.total;
  return {
    ctc, variable, fixed, basic, employerPf, employeePf, gratuity, gross, taxable, taxableWithVariable, tax, taxOnAll,
    professionalTax, year, month: year / 12,
    variableTax: taxOnAll.total - tax.total,
    variableAfterTax: variable - (taxOnAll.total - tax.total),
    basicMonth: basic / 12,
  };
}
const PF_CHOICES = ['limit', 'full', 'none'];
const eachPf = (offer) => Object.fromEntries(PF_CHOICES.map((pf) => [pf, inHand({ ...offer, pf })]));
// "Before you resign": the notice and in-hand calculators joined. Dates and pay are worked out there, not here.

/**
 * `joinBy` is the joining date in the offer, or null. When it comes before the notice ends, the days between are
 * what a buyout or an early release has to cover. `monthlyPay` is the pay the buyout is counted on, 0 when not given.
 */
function beforeYouResign({ resigned, length, unit, countsFirstDay = false, leaveDays = 0, monthlyPay = 0, joinBy = null, ctc = 0, variable = 0, basicShare = 0.5, pf = 'limit', today }) {
  const notice = workOutNotice({ resigned, length, unit, countsFirstDay, leaveDays, today });
  if (notice.error) return { error: notice.error, noticeDays: notice.noticeDays };
  if (joinBy && joinBy <= resigned) return { error: 'joins-too-soon' };
  const short = joinBy ? Math.max(0, daysBetween(addDays(joinBy, -1), notice.lastDay)) : 0;
  const perDay = monthlyPay / 30;
  return {
    ...notice, joinBy, short, perDay,
    spare: joinBy ? Math.max(0, daysBetween(notice.lastDay, joinBy) - 1) : 0,
    lastDayToJoin: joinBy ? addDays(joinBy, -1) : null,
    buyout: Math.round(perDay * short),
    pay: ctc ? inHand({ ctc, variable, basicShare, pf, professionalTax: 2500 }) : null,
  };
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

const tell = announcer(byId('said')), lakh = 100000;
const whole = (input, least, most, words) => {
  const text = input.value.trim() || '0';
  return complain(input, /^\d+$/.test(text) && +text >= least && +text <= most ? '' : words) ? +text : null;
};
const money = (id, check) => {
  const input = byId(id), n = input.value.trim() === '' ? 0 : readRupees(input.value);
  return complain(input, n === null ? 'Enter an amount like 60,000 or 12 lakh.' : check(n)) ? n : null;
};
const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

const work = () => {
  const own = byId('notice-is').value === 'own';
  byId('ownF').hidden = !own;
  const resigned = readDay(byId('resigned').value);
  complain(byId('resigned'), resigned ? '' : 'Enter a full date.');
  const length = own ? whole(byId('own'), 1, 365, 'Enter a number of days from 1 to 365.') : parseInt(byId('notice-is').value, 10);
  const unit = own ? 'days' : byId('notice-is').value.split(' ')[1];
  const leaveDays = whole(byId('leave'), 0, 365, 'Enter a whole number of days, or 0.');
  const monthlyPay = money('pay', (n) => (n > 0 && n < 1000 ? 'Enter a month’s pay in full, like 60,000.' : n > 1e7 ? 'Enter a month’s pay, not a year’s.' : ''));
  const typed = readRupees(byId('ctc').value);
  byId('ctcH').textContent = typed >= lakh ? inWords(typed) : '';
  const ctc = money('ctc', (n) => (n > 0 && n < 1000 ? `For ${n} lakh, type ${groupIndian(n * lakh)} or "${n} lakh".` : n > 0 && n < lakh ? 'Enter a yearly CTC of ₹1 lakh or more.' : n > 1e8 ? 'This page works up to ₹10 crore.' : ''));
  const variable = money('variable', (n) => (n > 0 && ctc && n >= ctc ? 'Variable pay must be less than the CTC.' : ''));
  const wants = byId('joinDate').value, joinBy = wants ? readDay(wants) : null;
  complain(byId('joinDate'), (wants || byId('joinDate').validity.badInput) && !joinBy ? 'Enter a full date.' : '');
  const bad = [length, leaveDays, monthlyPay, ctc, variable].includes(null) || !resigned || (wants && !joinBy);
  const r = bad ? null : beforeYouResign({ resigned, length, unit, countsFirstDay: byId('first').checked, leaveDays, monthlyPay, joinBy, ctc, variable, pf: byId('pf').value });
  if (r?.error === 'too-many') complain(byId('leave'), `Your notice is ${days(r.noticeDays)}. Leave cannot be more than that.`);
  if (r?.error === 'joins-too-soon') complain(byId('joinDate'), 'This is on or before the day you resign.');
  if (!r || r.error) return blank();

  byId('last').textContent = sayFullDay(r.lastDay);
  byId('shortRow').hidden = !r.short;
  byId('short').textContent = days(r.short);
  byId('fit').textContent = !joinBy ? `You can join from ${sayFullDay(r.joinFrom)}, the first weekday after.`
    : r.short ? `They want you on ${sayDay(joinBy)}. Your notice runs ${days(r.short)} past that, so you need a later date, an early release or a buyout.`
      : r.spare ? `It fits. You would have ${days(r.spare)} free before joining on ${sayDay(joinBy)}.` : `It fits. You would join on ${sayDay(joinBy)}, the very next day.`;
  byId('hand').textContent = r.pay ? rupees(r.pay.month) : 'Add the new CTC';
  byId('handN').textContent = r.pay ? `After PF, professional tax and income tax for 2026-27.${variable ? ` The ${rupees(variable)} variable is not in it.` : ''}` : 'Then you see what reaches your bank each month.';
  byId('costL').textContent = r.short ? `Buyout of ${days(r.short)}, rough estimate` : 'Buyout, rough estimate';
  byId('cost').textContent = !monthlyPay ? 'Add your monthly pay' : r.short ? rupees(r.buyout) : joinBy ? 'None needed' : `${rupees(r.perDay)} for each day`;
  byId('other').textContent = +r.otherWay === +r.lastDay ? 'The same date' : sayFullDay(r.otherWay);
  byId('joinSay').textContent = r.short ? `They want ${sayDay(joinBy)}. Without a release, yours is ${sayFullDay(r.joinFrom)} or later.` : joinBy ? `They want ${sayDay(joinBy)}, and your notice allows it.` : `With the dates above, that is ${sayFullDay(r.joinFrom)} or later.`;
  byId('print').disabled = false;
  tell(`Last working day ${sayFullDay(r.lastDay)}. ${byId('fit').textContent}${r.pay ? ` New in-hand pay ${rupees(r.pay.month)} a month.` : ''}${r.buyout ? ` Buyout about ${rupees(r.buyout)}.` : ''}`);
};
function blank() {
  // A wrong answer inside the closed part must be seen.
  const hidden = document.querySelector('#resign details .bad');
  if (hidden) hidden.closest('details').open = true;
  byId('last').textContent = 'Check the marked box';
  byId('fit').textContent = byId('handN').textContent = '';
  byId('hand').textContent = byId('cost').textContent = byId('other').textContent = 'Not worked out';
  byId('shortRow').hidden = true;
  byId('costL').textContent = 'Buyout, rough estimate';
  byId('joinSay').textContent = 'One that leaves room for your full notice.';
  byId('print').disabled = true;
  tell('Check the marked box.');
}

byId('resigned').value = iso(todayHere());
const form = document.querySelector('#resign form');
form.addEventListener('input', work);
form.addEventListener('submit', (e) => { e.preventDefault(); work(); });
form.addEventListener('focusout', (e) => {
  if (!['pay', 'ctc', 'variable'].includes(e.target.id)) return;
  const n = readRupees(e.target.value);
  if (n !== null && !e.target.closest('.bad')) e.target.value = groupIndian(n);
});
const list = byId('list'), first = list.querySelector('fieldset'), ticks = [...first.querySelectorAll('input')], start = byId('ticked').textContent;
list.addEventListener('change', () => {
  const n = ticks.filter((t) => t.checked).length;
  byId('ticked').textContent = n === 0 ? start : n < ticks.length ? `${n} of ${ticks.length} in hand. Do not resign yet.` : `All ${ticks.length} in hand. Talk to your manager, then send the mail.`;
});
byId('print').addEventListener('click', printTool);
addEventListener('pageshow', (e) => { if (e.persisted) work(); });
work();
})();
