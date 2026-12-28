import { groupIndian, inWords, readRupees, rupees } from '../../logic/money.mjs';
import { eachPf } from '../../logic/salary.mjs';
import { announcer, byId, complain, printTool } from '../../logic/form.mjs';

const tell = announcer(byId('said'));
const lakh = 100000;

// The second offer is a copy of the first form, so the two always ask the same things.
const first = document.querySelector('[data-offer=a]');
const second = first.cloneNode(true);
second.dataset.offer = 'b';
second.querySelector('legend').id = 'legB';
second.querySelector('legend').textContent = 'Offer 2';
for (const el of second.querySelectorAll('[id], [for], [aria-describedby]')) {
  for (const name of ['id', 'for', 'aria-describedby']) if (el.hasAttribute(name)) el.setAttribute(name, el.getAttribute(name).replace(/\ba-/g, 'b-'));
}
byId('offerB').append(second);
let comparing = false;

const amount = (id, check) => {
  const input = byId(id), n = input.value.trim() === '' && !id.endsWith('ctc') ? 0 : readRupees(input.value);
  const wrong = n === null ? 'Enter an amount like 12,00,000 or 12 lakh.' : check(n);
  return complain(input, wrong) ? n : null;
};
const read = (o) => {
  const typed = readRupees(byId(`${o}-ctc`).value);
  byId(`${o}-ctcH`).textContent = typed >= lakh ? inWords(typed) : '';
  const ctc = amount(`${o}-ctc`, (n) => (n > 0 && n < 1000 ? `That is ${rupees(n)} a year. For ${n} lakh, type ${groupIndian(n * lakh)} or "${n} lakh".` : n < lakh ? 'Enter a yearly CTC of ₹1 lakh or more.' : n > 1e8 ? 'This page works up to ₹10 crore.' : ''));
  const variable = amount(`${o}-var`, (n) => (ctc !== null && n >= ctc ? 'Variable pay must be less than the CTC.' : ''));
  const professionalTax = amount(`${o}-pt`, (n) => (n > 2500 ? 'Professional tax is never more than ₹2,500 a year.' : ''));
  const share = Number(byId(`${o}-basic`).value.trim().replace('%', '') || NaN);
  const shareOk = complain(byId(`${o}-basic`), share >= 10 && share <= 100 ? '' : 'Enter a share from 10 to 100.');
  if (ctc === null || variable === null || professionalTax === null || !shareOk) {
    // A wrong answer inside a closed part must be seen.
    const bad = document.querySelector(`[data-offer=${o}] details .bad`);
    if (bad) bad.closest('details').open = true;
    return null;
  }
  const each = eachPf({ ctc, variable, professionalTax, basicShare: share / 100, gratuityInCtc: byId(`${o}-grat`).checked });
  const pf = byId(`${o}-pf`).value;
  return { each, pf, p: each[pf], share };
};

const make = (tag, text, more = {}) => Object.assign(document.createElement(tag), { textContent: text }, more);
const lines = (p) => [
  ['CTC', p.ctc], p.variable && ['Variable pay, shown below', -p.variable], p.employerPf && ['Employer PF', -p.employerPf], p.gratuity && ['Gratuity', -p.gratuity],
  p.employeePf && ['Your PF', -p.employeePf], p.professionalTax && ['Professional tax', -p.professionalTax], ['Income tax', -p.tax.total], ['In-hand', p.year],
].filter(Boolean);
const table = (heads, rows) => {
  const t = document.createElement('table'), head = t.createTHead().insertRow(), body = t.createTBody();
  t.createCaption().textContent = 'Where the CTC goes'; t.caption.className = 'sr';
  heads.forEach((h) => head.append(make('th', h, { scope: 'col' })));
  rows.forEach(([name, ...cells], i) => {
    const row = body.insertRow();
    if (i === rows.length - 1) row.className = 'sum';
    row.append(make('th', name, { scope: 'row' }), ...cells.map((c) => make('td', c)));
  });
  const box = make('div', '', { className: 'table nums' }); box.append(t);
  byId('split').replaceChildren(box);
};
const list = (rows) => {
  const dl = make('dl', '', { className: 'lines' });
  rows.forEach(([a, b]) => { const div = document.createElement('div'); div.append(make('dt', a), make('dd', b)); dl.append(div); });
  return dl;
};
const bonusLine = (p) => `${rupees(p.variable)} variable pay is about ${rupees(p.variableAfterTax)} after tax, if all of it is paid.`;
const careFor = ({ p, pf, share }) => [
  pf === 'none' && p.basicMonth <= 25000 && 'At a basic of ₹25,000 a month or less, PF is compulsory at employers covered by the scheme. "No PF" fits only an employer outside it.',
  share < 50 && 'Your basic is under 50%. The wage rule may make PF and gratuity count on more than basic, so in-hand can be a little lower than this. Ask HR for your "PF wages".',
].filter(Boolean);
const cases = [['PF up to the ₹25,000 limit', 'limit'], ['PF on full basic', 'full'], ['No PF', 'none']];

const work = () => {
  const a = read('a'), b = comparing ? read('b') : null;
  const ready = a && (!comparing || b);
  for (const id of ['split', 'cases']) byId(id).hidden = !ready;
  byId('print').disabled = !ready;
  byId('headB').hidden = !comparing;
  byId('inA').textContent = comparing ? 'Offer 1 a month' : 'In-hand a month';
  byId('legA').textContent = comparing ? 'Offer 1' : 'Your offer';
  byId('outA').textContent = a ? rupees(a.p.month) : '–';
  byId('outB').textContent = b ? rupees(b.p.month) : '–';
  byId('bonus').hidden = byId('care').hidden = true;
  if (!ready) { byId('note').textContent = 'Check the marked box.'; tell('Check the marked box.'); return; }

  const gap = b ? Math.round(b.p.month) - Math.round(a.p.month) : 0;
  const verdict = !b ? '' : gap === 0 ? 'Both pay the same each month.' : `Offer ${gap > 0 ? 2 : 1} pays ${rupees(Math.abs(gap))} more in hand each month.`;
  byId('note').textContent = `${verdict ? verdict + ' ' : ''}After PF, professional tax and income tax. Variable pay is not in ${b ? 'these figures' : 'this figure'}.`;
  if (b) {
    const names = [...new Set([...lines(a.p), ...lines(b.p)].map(([name]) => name))], order = ['CTC', 'Variable pay, shown below', 'Employer PF', 'Gratuity', 'Your PF', 'Professional tax', 'Income tax', 'In-hand'];
    const value = (p, name) => rupees((lines(p).find(([n]) => n === name)?.[1] ?? 0) / 12);
    table(['A month', 'Offer 1', 'Offer 2'], order.filter((n) => names.includes(n)).map((n) => [n, value(a.p, n), value(b.p, n)]));
  } else table([`CTC of ${inWords(a.p.ctc)}`, 'A month', 'A year'], lines(a.p).map(([name, year]) => [name, rupees(year / 12), rupees(year)]));

  const bonuses = [a, b].map((o, i) => o && o.p.variable ? (b ? `Offer ${i + 1}: ` : '') + bonusLine(o.p) : '').filter(Boolean);
  byId('bonus').textContent = bonuses.join(' '); byId('bonus').hidden = !bonuses.length;
  byId('cases').hidden = Boolean(b);
  if (!b) byId('cases').querySelector('dl').replaceWith(list(cases.map(([label, pf]) => [label, rupees(a.each[pf].month)])));
  const care = [...new Set([...careFor(a), ...(b ? careFor(b) : [])])];
  byId('care').replaceChildren(...care.map((words) => make('span', words))); byId('care').hidden = !care.length;
  tell(b ? `Offer 1, ${rupees(a.p.month)} a month. Offer 2, ${rupees(b.p.month)} a month. ${verdict}` : `In-hand ${rupees(a.p.month)} a month.`);
};

const form = document.querySelector('#salary form');
form.addEventListener('input', work);
form.addEventListener('submit', (e) => { e.preventDefault(); work(); });
// Tidy an amount once the person leaves the box: "12 lakh" becomes 12,00,000.
form.addEventListener('focusout', (e) => {
  if (!/-(ctc|var|pt)$/.test(e.target.id)) return;
  const n = readRupees(e.target.value);
  if (n !== null && !e.target.closest('.bad')) e.target.value = groupIndian(n);
});
byId('compare').addEventListener('click', () => {
  comparing = !comparing;
  byId('offerB').hidden = !comparing;
  byId('compare').setAttribute('aria-expanded', comparing);
  byId('compare').textContent = comparing ? 'Remove the second offer' : 'Compare with another offer';
  if (comparing) for (const part of ['ctc', 'var', 'pf', 'basic', 'pt']) byId(`b-${part}`).value = byId(`a-${part}`).value;
  if (comparing) byId('b-grat').checked = byId('a-grat').checked;
  work();
  if (comparing) { byId('b-ctc').focus(); byId('b-ctc').select(); }
});
addEventListener('pageshow', (e) => { if (e.persisted) work(); });
byId('print').addEventListener('click', printTool);
work();
