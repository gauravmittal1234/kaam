import { rupees, readRupees } from '../../logic/money.mjs';
import { calendarFile, confirmMail, iso, readDay, sayFullDay, workOutNotice } from '../../logic/notice.mjs';
import { announcer, byId, complain, printTool, putWords, todayHere } from '../../logic/form.mjs';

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
