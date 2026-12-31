import { expect, it } from 'vitest';
import { placesText } from './places-text';

it('says several places so that nobody takes one for two', () => {
  expect(placesText([])).toBe('');
  expect(placesText(['Bengaluru', 'Pune'])).toBe('Bengaluru, Pune');
  expect(placesText(['Hosur, Tamil Nadu'])).toBe('Hosur, Tamil Nadu');
  expect(placesText(['Dubai, United Arab Emirates', 'Abu Dhabi, United Arab Emirates'])).toBe(
    'Dubai or Abu Dhabi, United Arab Emirates',
  );
  expect(placesText(['Pune', 'Hosur, Tamil Nadu'])).toBe('Pune or Hosur, Tamil Nadu');
});
