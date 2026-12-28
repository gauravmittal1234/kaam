import test from 'node:test';
import assert from 'node:assert/strict';
import { iso, readDay } from './notice.mjs';
import { mailLink, sendDay, SITUATIONS, wordCount, writeFollowUp } from './followup.mjs';

const full = { theirName: 'Neha Kulkarni', yourName: 'Rohit Verma', role: 'Senior Business Development Executive', company: 'Sample Logistics Private Limited', date: '2027-01-05', topic: 'reducing late deliveries in the Pune and Nashik region' };

test('every mail is under 90 words, with and without an offer', () => {
  for (const situation of Object.keys(SITUATIONS)) for (const otherOffer of [true, false]) {
    const { body, subject } = writeFollowUp({ ...full, situation, otherOffer, otherDeadline: '2027-01-15' });
    assert.ok(wordCount(body) < 90, `${situation} is ${wordCount(body)} words`);
    assert.ok(subject.length <= 80, subject);
    assert.doesNotMatch(body + subject, /undefined|null|NaN|—|\.\./);
  }
});
test('another offer is mentioned only when there is one', () => {
  for (const situation of Object.keys(SITUATIONS)) {
    assert.doesNotMatch(writeFollowUp({ ...full, situation, otherDeadline: '2027-01-15' }).body, /another offer/);
    assert.match(writeFollowUp({ ...full, situation, otherOffer: true, otherDeadline: '2027-01-15' }).body, /another offer and must reply by Friday, 15 January/);
  }
});
test('missing answers become gaps to fill, never guesses', () => {
  const { body, subject, sendOn } = writeFollowUp({ situation: 'interviewed' });
  assert.match(body, /^Hi \[name\],/); assert.match(body, /\[role\]/); assert.match(body, /\[date\]/); assert.match(body, /\[Your name\]$/);
  assert.match(subject, /\[role\]/); assert.equal(sendOn, null);
  assert.doesNotMatch(body, /enjoyed talking/);
});
test('the day to send it', () => {
  const on = (situation, date) => iso(writeFollowUp({ situation, date }).sendOn);
  assert.equal(on('interviewed', '2027-01-05'), '2027-01-12');
  assert.equal(on('promised', '2027-01-08'), '2027-01-11'); // a Friday, so Monday
  assert.equal(on('applied', '2027-01-05'), '2027-01-14');
  assert.equal(on('second', '2027-01-09'), '2027-01-15'); // from a Saturday
  assert.equal(iso(sendDay(readDay('2027-01-12'), readDay('2027-01-16'))), '2027-01-18'); // passed, and today is a Saturday
  assert.equal(iso(sendDay(readDay('2027-01-12'), readDay('2027-01-06'))), '2027-01-12');
});
test('the link for a mail app keeps every sign', () => {
  assert.equal(mailLink({ subject: 'A & B?', body: 'Hi,\nR&D' }), 'mailto:?subject=A%20%26%20B%3F&body=Hi%2C%0D%0AR%26D');
});
