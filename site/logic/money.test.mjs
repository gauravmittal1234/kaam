import test from 'node:test';
import assert from 'node:assert/strict';
import { groupIndian, inWords, readRupees, rupees } from './money.mjs';

test('rupees are grouped the Indian way', () => {
  for (const [n, text] of [[0, '0'], [999, '999'], [1000, '1,000'], [99999, '99,999'], [100000, '1,00,000'], [1234567, '12,34,567'], [123456789, '12,34,56,789']]) assert.equal(groupIndian(n), text);
  assert.equal(rupees(-41500.4), '-₹41,500');
  assert.equal(rupees(-0.2), '₹0');
  assert.equal(inWords(1250000), '₹12.5 lakh');
  assert.equal(inWords(12000000), '₹1.2 crore');
});
test('amounts are read the way people type them', () => {
  for (const [text, n] of [['12,00,000', 1200000], ['₹ 12 lakh', 1200000], ['12.5L', 1250000], ['1.2 cr', 12000000], ['80k', 80000], ['18 LPA', 1800000], ['Rs. 45000', 45000], ['0', 0]]) assert.equal(readRupees(text), n, text);
  for (const text of ['', 'abc', '-5', '12 lakh 50', '1.2.3', null, undefined]) assert.equal(readRupees(text), null, String(text));
});
