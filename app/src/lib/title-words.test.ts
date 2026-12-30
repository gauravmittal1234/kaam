import { describe, expect, it } from 'vitest';
import { familyByName, isSameWork, otherSearches } from './title-words';

describe('the many names of one job', () => {
  it.each([
    ['Telecaller', 'Tele Sales Executive'],
    ['Field Sales Executive', 'Sales Officer - Pune'],
    ['Accounts Executive', 'Junior Accountant'],
    ['HR Executive', 'HR Generalist'],
    ['Store Manager', 'Outlet Manager (Phoenix Mall)'],
    ['Customer Support Associate', 'Customer Care Executive – Hindi'],
    ['Graduate Engineer Trainee', 'Trainee Engineer, Production'],
    ['Relationship Managers', 'Senior Relationship Officer'],
  ])('%s is %s', (one, other) => {
    expect(isSameWork(one, other)).toBe(true);
    expect(isSameWork(other, one)).toBe(true);
  });

  it.each([
    ['Accounts Executive', 'Account Executive'],
    ['Store Manager', 'Product Manager'],
    ['Sales Executive', 'HR Executive'],
    ['Steward', 'Data Steward'],
    ['Backend Engineer', 'Backend Engineer'],
  ])('%s is not %s', (one, other) => expect(isSameWork(one, other)).toBe(false));

  it('goes by what stands before the dash', () => {
    expect(familyByName('Staff Product Manager - Finance (RTR)')).toBeNull();
    expect(familyByName('Store Manager - Sales Executive hiring too')).toBe('retail');
    expect(familyByName('People Operations Associate')).toBeNull();
    expect(familyByName('Senior Operations Executive')).toBe('operations');
  });

  it('searches with the other names, and keeps the rest of the words', () => {
    expect(otherSearches('telecaller pune')).toContain('tele sales pune');
    expect(otherSearches('F&B executive goa')).toContain('steward goa');
    expect(otherSearches('react developer')).toEqual([]);
    expect(otherSearches('')).toEqual([]);
  });
});
