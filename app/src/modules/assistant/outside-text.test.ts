import { describe, expect, it } from 'vitest';
import { outsideText, withoutContacts } from './outside-text';

describe('withoutContacts', () => {
  it.each([
    'priya@tidewater.example',
    'priya.k+jobs@mail.tidewater.co.in',
    "o'brien@tidewater.example",
    'प्रिया@उदाहरण.भारत',
    'priya＠tidewater.example',
    'priya [at] tidewater [dot] example',
    'priya(at)tidewater.example',
  ])('hides the address %s', (address) => {
    expect(withoutContacts(`Write to ${address}, please.`)).toBe(
      'Write to (address hidden), please.',
    );
  });

  it.each([
    '9876543210',
    '98765 43210',
    '98765-43210',
    '+91 98765 43210',
    '+91-9876543210',
    '0091 98765 43210',
    '080-4123 4567',
    '(080) 41234567',
    '+44 20 7946 0958',
    '(415) 555-0134',
    '1800 123 4567',
    '९८७६५ ४३२१०',
  ])('hides the number %s', (number) => {
    expect(withoutContacts(`Call ${number}, please.`)).toBe('Call (number hidden), please.');
  });

  it('hides two numbers side by side, and one inside a link', () => {
    expect(withoutContacts('9876543210 9876501234')).not.toMatch(/\d/);
    expect(withoutContacts('https://wa.me/919876543210')).toBe('https://wa.me/(number hidden)');
  });

  it.each([
    'We pay ₹25,00,000 to ₹40,00,000 a year.',
    'We pay 2500000 - 4000000 INR.',
    'A stipend of 60000 - 80000 a month.',
    'Between 2019 and 2021, or 2019 2020 2021.',
    'Posted 2026-12-26 10:30, closes 26-12-2026 18:00.',
    'Cut drop-off from 31% to 22% for 12,000 merchants, 24/7.',
    'Follow @tidewater, or meet @ the office.',
  ])('leaves this alone: %s', (text) => {
    expect(withoutContacts(text)).toBe(text);
  });

  it('takes no longer than the text is long', () => {
    const started = performance.now();
    for (const unit of ['x', '1 ', '1', '(', 'a.', 'a@', '+']) withoutContacts(unit.repeat(50_000));
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

it('hides before it cuts, so no part shows an end of an address', () => {
  const text = `${'a'.repeat(95)} priya@tidewater.example and more`;
  const one = outsideText('Written by them', text, 100);
  const two = outsideText('Written by them', text, 100, one.continue_from!);
  expect(one.text + two.text).toBe(`${'a'.repeat(95)} (address hidden) and more`);
});
