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
})();
