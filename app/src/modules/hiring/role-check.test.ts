import { describe, expect, it } from 'vitest';
import { checkRole, type TypedAnswers } from './role-check';

const GOOD: TypedAnswers = {
  title: 'Product Manager, Refunds',
  engagement: 'full_time',
  contractMonths: '',
  location: 'Bengaluru',
  description: 'Run our refunds desk and talk to customers each week.',
  skills: ['SQL'],
  yearsFrom: '3',
  yearsTo: '6',
  payPeriod: 'year',
  payFrom: '18',
  payTo: '22',
  applyMethod: 'kaam',
  applyLink: '',
  questions: [],
};
const wrong = (change: Partial<TypedAnswers>) => checkRole({ ...GOOD, ...change });

describe('what is still wrong with a role as typed', () => {
  it('is nothing for a full one, and years and pay may stay empty', () => {
    expect(wrong({})).toEqual({});
    expect(wrong({ yearsFrom: '', yearsTo: '', payFrom: '', payTo: '', skills: [] })).toEqual({});
  });

  it('names every empty answer of a new form, in the order of the page', () => {
    const found = wrong({ title: ' ', location: '', description: '' });
    expect(Object.keys(found)).toEqual(['title', 'location', 'description']);
    expect(found.title).toBe('Give the role a title of 3 to 200 characters.');
  });

  it.each([
    [{ engagement: 'contract' as const }, 'contractMonths'],
    [{ engagement: 'contract' as const, contractMonths: '0' }, 'contractMonths'],
    [{ yearsFrom: '4.5' }, 'yearsFrom'],
    [{ yearsTo: '60' }, 'yearsTo'],
    [{ yearsFrom: '7' }, 'yearsTo'],
    [{ payFrom: 'lots' }, 'payFrom'],
    [{ payFrom: '30' }, 'payTo'],
    [{ description: 'Too short.' }, 'description'],
    [{ applyMethod: 'link' as const }, 'applyLink'],
    [{ applyMethod: 'link' as const, applyLink: 'http://tidewater.example/jobs' }, 'applyLink'],
    [{ applyMethod: 'link' as const, applyLink: 'not a link' }, 'applyLink'],
  ])('%j is said at its own place', (change, place) => {
    expect(Object.keys(wrong(change))).toEqual([place]);
  });

  it('takes the length of a contract only when it is one', () => {
    expect(wrong({ contractMonths: '99' })).toEqual({});
    expect(wrong({ engagement: 'contract', contractMonths: '6' })).toEqual({});
  });
});
