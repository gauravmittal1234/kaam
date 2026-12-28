import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rupees } from './money.mjs';
import { iso, readDay, sayFullDay } from './notice.mjs';
import { beforeYouResign } from './resign.mjs';
import { inHand } from './salary.mjs';
const from = (more = {}) => beforeYouResign({ resigned: readDay('2027-01-05'), length: 60, unit: 'days', ctc: 1200000, today: readDay('2027-01-05'), ...more });

test('the sample on the page is worked out', () => {
  const r = from(), page = readFileSync(new URL('../content/tools/before-you-resign.md', import.meta.url), 'utf8');
  for (const words of [sayFullDay(r.lastDay), sayFullDay(r.joinFrom), sayFullDay(r.otherWay), rupees(r.pay.month)]) assert.ok(page.includes(words), words);
});
test('days to cover run from the joining date to the last day', () => {
  const r = from({ joinBy: readDay('2027-02-15'), monthlyPay: 85000 });
  assert.equal(iso(r.lastDay), '2027-03-06');
  assert.equal(r.short, 20);
  assert.equal(r.buyout, Math.round((85000 / 30) * 20));
});
test('the very next day needs no buyout, one day less does', () => {
  const next = from({ joinBy: readDay('2027-03-07'), monthlyPay: 60000 });
  assert.deepEqual([next.short, next.spare, next.buyout], [0, 0, 0]);
  assert.equal(from({ joinBy: readDay('2027-03-06') }).short, 1);
  assert.equal(from({ joinBy: readDay('2027-03-10') }).spare, 3);
});
test('leave shortens the days to cover', () => {
  assert.equal(from({ joinBy: readDay('2027-02-15'), leaveDays: 5 }).short, 15);
  assert.equal(from({ leaveDays: 99 }).error, 'too-many');
});
test('joining on or before the day of resigning is refused', () => {
  assert.equal(from({ joinBy: readDay('2027-01-05') }).error, 'joins-too-soon');
});
test('pay is that of the in-hand calculator, and may be left out', () => {
  assert.equal(from().pay.month, inHand({ ctc: 1200000, professionalTax: 2500 }).month);
  assert.equal(from({ ctc: 0 }).pay, null);
});
test('the hub shows what its tools give', () => {
  const hub = readFileSync(new URL('../content/tools.md', import.meta.url), 'utf8'), p = inHand({ ctc: 1200000, professionalTax: 2500 });
  for (const n of [p.month, 100000, (p.employerPf + p.employeePf + p.gratuity) / 12, (p.tax.total + p.professionalTax) / 12]) assert.ok(hub.includes(rupees(n)), rupees(n));
  const pay = readFileSync(new URL('../content/tools/in-hand-salary-calculator.md', import.meta.url), 'utf8');
  assert.ok(pay.includes(`peek: CTC of ₹15 lakh | About ${rupees(inHand({ ctc: 1500000, professionalTax: 2500 }).month)} a month`));
  assert.match(readFileSync(new URL('../content/tools/before-you-resign.md', import.meta.url), 'utf8'), /peek: Resign 5 January, 60 days \| Free to join from 8 March/);
});
