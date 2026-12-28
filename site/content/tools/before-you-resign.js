import { groupIndian, inWords, readRupees, rupees } from '../../logic/money.mjs';
import { iso, readDay, sayDay, sayFullDay } from '../../logic/notice.mjs';
import { beforeYouResign } from '../../logic/resign.mjs';
import { announcer, byId, complain, printTool, todayHere } from '../../logic/form.mjs';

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
