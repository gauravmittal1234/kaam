import { describe, expect, it } from 'vitest';
import { clean } from '../panel/apply/details';
import { fieldOf, nationalNumber } from '../panel/apply/match';
import { fileNameFor } from '../panel/apply/recipe';

describe('the details of a form', () => {
  const own = ['Meera Sample', 'Northwind Bazaar', 'Bengaluru'];
  it.each([
    ['How long at Northwind Bazaar?', 'How long at …?'],
    ['Send to meera@example.com', 'Send to …'],
    ['Call +91 98765 43210 today', 'Call … today'],
    ['Meera-Sample-Resume.pdf', '…'],
    ['Old resume.PDF', 'Old …'],
    ['Years with Java, 0 to 99', 'Years with Java, 0 to 99'],
    ['SAMPLES of work', 'SAMPLES of work'],
  ])('%s', (text, expected) => expect(clean(text, own)).toBe(expected));
});

it.each([
  ['+91 98765 43210', 'India (+91)', '9876543210'],
  ['+919876543210', 'United States (+1)', '+919876543210'],
  ['9198765432', 'India (+91)', '9198765432'],
  ['+919876543210', '', '+919876543210'],
])('%s beside %s', (phone, country, expected) =>
  expect(nationalNumber(phone, country)).toBe(expected),
);

it('the name of the file tells for which company it is', () => {
  expect(fileNameFor('Meera-Sample-Resume.pdf', 'Brindlecart & Sons')).toBe(
    'Meera-Sample-Resume-Brindlecart-Sons.pdf',
  );
  expect(fileNameFor('Meera-Brindlecart.pdf', 'Brindlecart')).toBe('Meera-Brindlecart.pdf');
});

it.each([
  ['Email address', 'email'],
  ['Mobile phone number', 'phone'],
  ['Phone country code', null],
  ['City', 'city'],
])('%s', (label, key) => expect(fieldOf(label)).toBe(key));
