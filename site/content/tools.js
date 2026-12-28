import { groupIndian, inWords, readRupees, rupees } from '../logic/money.mjs';
import { inHand } from '../logic/salary.mjs';
import { announcer, byId, complain } from '../logic/form.mjs';

const tell = announcer(byId('said')), box = byId('ctc'), lakh = 100000;
const picks = [...document.querySelectorAll('[data-ctc]')];
function work() {
  const n = readRupees(box.value);
  const wrong = n === null ? 'Enter an amount like 12,00,000 or 12 lakh.' : n > 0 && n < 1000 ? `For ${n} lakh, type ${groupIndian(n * lakh)} or "${n} lakh".` : n < lakh ? 'Enter a yearly CTC of ₹1 lakh or more.' : n > 1e8 ? 'This page works up to ₹10 crore.' : '';
  complain(box, wrong);
  picks.forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.ctc === n)));
  byId('ctcH').textContent = wrong ? '' : inWords(n);
  if (wrong) { for (const id of ['hand', 'half', 'pfs', 'tax']) byId(id).textContent = '–'; tell('Check the marked box.'); return; }
  const p = inHand({ ctc: n, professionalTax: 2500 });
  byId('hand').textContent = rupees(p.month);
  byId('half').textContent = rupees(n / 12);
  byId('pfs').textContent = rupees((p.employerPf + p.employeePf + p.gratuity) / 12);
  byId('tax').textContent = rupees((p.tax.total + p.professionalTax) / 12);
  tell(`In-hand ${rupees(p.month)} a month.`);
}
box.addEventListener('input', work);
box.addEventListener('focusout', () => { const n = readRupees(box.value); if (n >= lakh) box.value = groupIndian(n); });
picks.forEach((b) => b.addEventListener('click', () => { box.value = groupIndian(+b.dataset.ctc); work(); }));
document.querySelector('#quick form').addEventListener('submit', (e) => { e.preventDefault(); work(); });
addEventListener('pageshow', (e) => { if (e.persisted) work(); });
