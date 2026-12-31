import { describe, expect, it } from 'vitest';
import { certain, type Seen } from '../panel/apply/certain';

const fields = {
  fullName: 'Meera Sample',
  firstName: 'Meera',
  lastName: 'Sample',
  email: 'meera@example.com',
  phone: '+919876543210',
  city: 'Bengaluru',
  noticePeriodDays: '30',
  currentPayInr: '2450000',
  expectedPayInr: '3000000',
  totalExperience: '6 years',
  workPermission: 'Indian citizen',
  relocation: 'Yes',
  coverNote: 'I would like to help.',
};
const text = (label: string, more: Partial<Seen> = {}): Seen => ({
  ...{ label, kind: 'text', options: [], type: 'text', hint: label },
  ...more,
});
const list = (label: string, options: string[]) =>
  text(label, { kind: 'one', type: 'select', options });
const put = (seen: Seen, answers: { question: string; answer: string }[] = []) =>
  certain(seen, fields, answers)?.[0] ?? null;

describe('what goes into a form that is not known', () => {
  it.each([
    ['Full name *', 'Meera Sample'],
    ['Current location', 'Bengaluru'],
    ['Notice period', '30 days'],
    ['Notice period (in days)', '30'],
    ['Current CTC (in lakhs)', '24.5'],
    ['Expected CTC (LPA)', '30'],
    ['Expected CTC in INR', '3000000'],
    ['Current annual salary (₹)', '2450000'],
    ['Total experience (years)', '6'],
  ])('%s', (label, value) => expect(put(text(label))).toBe(value));

  it.each([
    'Current CTC',
    'Expected salary (₹)',
    'Expected salary (INR per month)',
    'Current CTC in USD',
    'Total experience',
    'Experience in years and months',
    'Years of experience with SQL',
    'Reference name',
    'Father’s name',
    'Company name',
    'Gender',
    'Are you allowed to work in India?',
    'Willing to relocate?',
    'Date of birth',
  ])('leaves "%s" alone', (label) => expect(put(text(label))).toBeNull());

  it('needs the kind of field to fit too', () => {
    expect(put(text('Email', { type: 'email' }))).toBe('meera@example.com');
    expect(put(text('Email', { type: 'number' }))).toBeNull();
    expect(put(text('Cover letter'))).toBeNull();
    expect(put(text('Cover letter', { type: 'textarea' }))).toBe('I would like to help.');
    expect(put(text('Notice period', { type: 'number' }))).toBeNull();
  });
  it('leaves the dialling code away where the form has one', () => {
    expect(put(text('Mobile number', { type: 'tel' }))).toBe('+919876543210');
    expect(put(text('Mobile number', { type: 'tel', hint: '+91 Mobile number' }))).toBe(
      '9876543210',
    );
  });
  it('picks from a list only what says the same', () => {
    const notice = ['Immediate', '15 days', '1 month', '2 months'];
    expect(put(list('Notice period', notice))).toBe('1 month');
    expect(put(list('Notice period', ['0-15 days', '15-30 days', 'More']))).toBeNull();
    expect(put(list('Notice period', ['30 days', '1 month']))).toBeNull();
    expect(put(list('Total experience', ['5 years', '6 years']))).toBe('6 years');
    expect(put(list('Total experience', ['3-6 years', '6-9 years']))).toBeNull();
  });
  it('takes a rounded pay for wrong', () => {
    const exact = { ...fields, currentPayInr: '2455555' };
    expect(certain(text('Current CTC (in lakhs)'), exact, [])).toBeNull();
  });
  it('uses a saved answer to that very question first, also for what is private', () => {
    const answers = [
      { question: 'Gender', answer: 'Woman' },
      { question: 'Current CTC', answer: '24.5 lakh' },
    ];
    expect(put(list('Gender', ['Man', 'Woman']), answers)).toBe('Woman');
    expect(put(text('Current CTC'), answers)).toBe('24.5 lakh');
  });
});
