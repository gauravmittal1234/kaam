import { describe, expect, it } from 'vitest';
import { signsIn } from './posting-signs';

describe('signs that nobody should be shown a posting', () => {
  it.each([
    ['Pay a registration fee of Rs. 499 to confirm your seat.', 'money'],
    ['A refundable security deposit of ₹2,000 before joining.', 'money'],
    ['Send a photo of your Aadhaar card to apply.', 'identity'],
  ])('%s', (line, kind) => {
    expect(signsIn(`Data entry from home.\n${line}\nApply today.`)).toEqual([{ kind, line }]);
  });

  it.each([
    'We never charge a registration fee to join.',
    'You will reconcile bank accounts and process security deposits for tenants.',
    'Build KYC flows for Aadhaar and PAN cards.',
    '',
  ])('leaves alone: %s', (line) => expect(signsIn(line)).toEqual([]));
});
