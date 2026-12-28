import test from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, addWorkingDays, calendarFile, confirmMail, iso, noticeEnds, readDay, sayFullDay, workOutNotice } from './notice.mjs';

const end = (from, length, unit, first) => iso(noticeEnds(readDay(from), { length, unit }, first));

test('the examples in the strategy', () => {
  assert.equal(sayFullDay(noticeEnds(readDay('2027-01-05'), { length: 60, unit: 'days' })), 'Saturday, 6 March 2027');
  assert.equal(sayFullDay(noticeEnds(readDay('2027-01-05'), { length: 60, unit: 'days' }, true)), 'Friday, 5 March 2027');
  assert.equal(end('2027-01-05', 2, 'months'), '2027-03-05');
  assert.equal(end('2026-12-31', 2, 'months'), '2027-02-28');
});
test('month ends and leap years', () => {
  assert.equal(end('2027-12-31', 2, 'months'), '2028-02-29');
  assert.equal(end('2027-12-30', 2, 'months'), '2028-02-29');
  assert.equal(end('2028-02-29', 1, 'months'), '2028-03-29');
  assert.equal(end('2027-01-31', 1, 'months'), '2027-02-28');
  assert.equal(end('2027-01-31', 3, 'months'), '2027-04-30');
  assert.equal(end('2028-01-30', 30, 'days'), '2028-02-29');
  assert.equal(end('2027-01-30', 30, 'days'), '2027-03-01');
  assert.equal(end('2026-11-15', 3, 'months'), '2027-02-15');
  assert.equal(iso(addMonths(readDay('2026-11-30'), 15)), '2028-02-29');
});
test('counting the day of resigning as day 1', () => {
  assert.equal(end('2027-01-05', 2, 'months', true), '2027-03-04');
  assert.equal(end('2027-03-01', 1, 'months', true), '2027-03-31'); // all of March
  assert.equal(end('2026-12-31', 2, 'months', true), '2027-02-28'); // February has no 31st
  assert.equal(end('2027-01-01', 30, 'days', true), '2027-01-30');
  assert.equal(end('2027-01-01', 1, 'days', true), '2027-01-01');
});
test('no such day, or a half-typed one', () => {
  for (const text of ['', '2027-02-29', '2027-02-31', '0202-01-05', '2027-13-01', 'soon', null]) assert.equal(readDay(text), null);
  assert.ok(readDay('2028-02-29'));
});
test('leave, buyout, joining day and days left', () => {
  const n = workOutNotice({ resigned: readDay('2027-01-05'), length: 60, leaveDays: 5, buyoutDays: 15, monthlyPay: 60000, today: readDay('2027-01-10') });
  assert.equal(iso(n.lastDay), '2027-02-14'); // Sunday
  assert.equal(iso(n.otherWay), '2027-02-13');
  assert.equal(iso(n.joinFrom), '2027-02-15');
  assert.equal(iso(n.fridayBefore), '2027-02-12');
  assert.equal(iso(n.mondayAfter), '2027-02-15');
  assert.equal(n.daysLeft, 35);
  assert.equal(n.buyout, 30000);
  assert.equal(workOutNotice({ resigned: readDay('2027-01-05'), length: 60 }).noticeDays, 60);
  assert.equal(workOutNotice({ resigned: readDay('2027-01-05'), length: 60, countsFirstDay: true }).noticeDays, 60);
  assert.deepEqual(workOutNotice({ resigned: readDay('2027-01-05'), length: 30, leaveDays: 20, buyoutDays: 15 }), { error: 'too-many', noticeDays: 30 });
  assert.equal(iso(workOutNotice({ resigned: readDay('2027-01-05'), length: 30, buyoutDays: 30 }).lastDay), '2027-01-05');
  assert.equal(iso(workOutNotice({ resigned: readDay('2027-02-05'), length: 28 }).joinFrom), '2027-03-08'); // Friday, then Monday
});
test('the working days skip weekends', () => {
  assert.equal(iso(addWorkingDays(readDay('2027-01-08'), 1)), '2027-01-11');
  assert.equal(iso(addWorkingDays(readDay('2027-01-05'), 5)), '2027-01-12');
});
test('the mail and the calendar file', () => {
  const lastDay = readDay('2027-03-06');
  const mail = confirmMail({ resigned: readDay('2027-01-05'), lastDay, length: 60, unit: 'days' });
  assert.match(mail.body, /resigned on 5 January 2027\. My notice period is 60 days, so by my count my last working day is Saturday, 6 March 2027\./);
  assert.match(confirmMail({ resigned: lastDay, lastDay, length: 1, unit: 'months', leaveDays: 1, buyoutDays: 10 }).body, /1 month, with 1 day of leave adjusted and 10 days of buyout, so/);
  const file = calendarFile(readDay('2026-12-31'), new Date('2026-12-29T06:00:00.123Z'));
  assert.match(file, /DTSTAMP:20261229T060000Z\r\nDTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n/);
  assert.ok(file.split('\r\n').every((line) => line.length <= 150));
});
