import test from 'node:test';
import assert from 'node:assert/strict';
import { eachPf, incomeTax, inHand, RULES } from './salary.mjs';

const near = (a, b, by = 0.51) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const lakh = 100000;

test('tax at each edge of the slabs', () => {
  assert.equal(incomeTax(0).total, 0);
  assert.equal(incomeTax(4 * lakh).total, 0);
  assert.equal(incomeTax(12 * lakh).total, 0);
  // Slabs added by hand: 20,000 + 40,000 + 60,000 + 80,000 + 1,00,000, then 4% cess.
  near(incomeTax(16 * lakh).total, 120000 * 1.04);
  near(incomeTax(20 * lakh).total, 200000 * 1.04);
  near(incomeTax(24 * lakh).total, 300000 * 1.04);
  near(incomeTax(30 * lakh).total, 480000 * 1.04);
});
test('just above 12 lakh the tax is never more than the income above it', () => {
  near(incomeTax(12 * lakh + 1).tax, 1);
  near(incomeTax(12.1 * lakh).tax, 10000); // the Income Tax Department's own example
  near(incomeTax(12.1 * lakh).total, 10400);
  near(incomeTax(12.7 * lakh).tax, 70000);
  // 60,000 + 15% of x is less than x once x passes 70,588.
  near(incomeTax(1270588).tax, 70588, 1);
  near(incomeTax(12.75 * lakh).tax, 71250);
  assert.equal(incomeTax(12.75 * lakh).relief, 0);
});
test('surcharge and its relief', () => {
  assert.equal(incomeTax(50 * lakh).surcharge, 0);
  const at50 = incomeTax(50 * lakh).tax; // 3,00,000 + 30% of 26 lakh
  near(at50, 1080000);
  const over = incomeTax(50.1 * lakh);
  near(over.tax + over.surcharge, at50 + 10000);
  near(incomeTax(60 * lakh).surcharge, 138000); // 10% of 13,80,000
  near(incomeTax(150 * lakh).surcharge, 0.15 * (300000 + 0.3 * 12600000));
  near(incomeTax(400 * lakh).surcharge, 0.25 * (300000 + 0.3 * 37600000));
  let last = 0;
  for (let income = 0; income < 250 * lakh; income += 7919) { const { total } = incomeTax(income); assert.ok(total >= last, `tax falls at ${income}`); last = total; }
});
test('the filled table: 50% basic, gratuity inside, professional tax 2,500', () => {
  const table = { 6: [42590, 42590], 8: [58856, 56856], 10: [75122, 71122], 12: [91388, 85388], 15: [108599, 100301], 20: [141876, 129332], 25: [172657, 156127] };
  for (const [ctc, [limit, full]] of Object.entries(table)) {
    const each = eachPf({ ctc: ctc * lakh, professionalTax: 2500 });
    near(each.limit.month, limit); near(each.full.month, full);
  }
});
test('provident fund cases', () => {
  const each = eachPf({ ctc: 12 * lakh });
  near(each.limit.employeePf, 36000); // 3,000 a month
  near(each.full.employeePf, 72000);
  assert.equal(each.none.employeePf, 0);
  assert.ok(each.none.month > each.limit.month && each.limit.month > each.full.month);
  const small = eachPf({ ctc: 6 * lakh }); // basic is exactly 25,000 a month
  assert.equal(small.limit.month, small.full.month);
  near(inHand({ ctc: 12 * lakh }, { ...RULES, pfWageLimit: RULES.pfWageLimitBefore }).employeePf, 21600); // 1,800 a month before
  // Above 7.5 lakh a year from the employer, the extra is taxed.
  const big = inHand({ ctc: 200 * lakh, pf: 'full' });
  near(big.taxable, big.gross + (1200000 - 750000) - 75000);
});
test('every rupee of the CTC goes somewhere', () => {
  for (const offer of [{ ctc: 9 * lakh }, { ctc: 18 * lakh, variable: 3 * lakh, basicShare: 0.4, professionalTax: 2400 }, { ctc: 70 * lakh, variable: 20 * lakh, pf: 'full' }, { ctc: 12 * lakh, gratuityInCtc: false, pf: 'none' }]) {
    const p = inHand(offer);
    near(p.year + p.variableAfterTax + p.taxOnAll.total + p.employerPf + p.employeePf + p.gratuity + p.professionalTax, offer.ctc);
  }
});
test('variable pay is kept apart from the monthly figure', () => {
  const p = inHand({ ctc: 15 * lakh, variable: 1.5 * lakh });
  near(p.fixed, 13.5 * lakh);
  near(p.month, inHand({ ctc: 13.5 * lakh }).month);
  assert.ok(p.variableTax > 0 && p.variableAfterTax < 1.5 * lakh);
});
