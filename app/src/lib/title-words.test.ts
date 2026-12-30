import { describe, expect, it } from 'vitest';
import { levelOf, roleFamilyOf } from './title-kind';
import { familyByName, isSameWork, otherSearches } from './title-words';

describe('jobs at banks, call centres and warehouses', () => {
  it.each([
    ['Personal Banker-Inbound', 'sales'],
    ['Premier Acquisition Manager - CASA', 'sales'],
    ['Branch Sales Officer', 'sales'],
    ['Assistant Branch Manager', 'sales'],
    ['Gold Loan Officer', 'sales'],
    ['Teller', 'customer'],
    ['Contact Centre Associate', 'customer'],
    ['Collections Officer', 'finance'],
    ['Credit Manager', 'finance'],
    ['Warehouse Picker', 'operations'],
    ['Delivery Partner', 'operations'],
    ['Production Specialist L1', 'operations'],
    ['SeniorAdministrator - Linux, Red Hat', 'engineering'],
    ['Techno Functional Consultant L1', 'engineering'],
    ['Office Administrator', null],
    ['Device Driver', null],
  ])('%s is %s', (title, family) => expect(roleFamilyOf(title)).toBe(family));

  it('finds one by the name of another', () => {
    expect(isSameWork('Teller', 'Branch Service Officer')).toBe(true);
    expect(isSameWork('Teller', 'Branch Manager')).toBe(false);
    expect(levelOf('Campus-Beginner')).toBe(1);
  });
});

describe('health care', () => {
  it.each([
    ['Staff Nurse - ICU', 'health'],
    ['Pool Nurse- Jharkhand', 'health'],
    ['Phlebotomist - Jamui', 'health'],
    ['Pharmacist- Bamanala', 'health'],
    ['Lab Technician', 'health'],
    ['Patient Care Attendant', 'health'],
    ['Medical Billing Executive', 'health'],
    ['Medical Coder (Fresher)', 'health'],
    ['Physiotherapist', 'health'],
    ['Associate, Prior Authorization', 'health'],
    ['Professional, Coding - Denials', 'health'],
    ['Community Health Officer', 'health'],
    ['RCM Bihar', null],
    ['Coding Teacher', null],
    // What another rule knows stays as it was.
    ['Pharma Sales Leader - Raipur', 'sales'],
    ['Hospital Operations Manager', 'operations'],
    ['Nurse Recruiter', 'people'],
    ['Software Engineer, Pharmacy', 'engineering'],
    ['Medical Billing Analyst', 'data'],
    ['Billing Executive', 'finance'],
    ['Nursery Teacher', null],
  ])('%s is %s', (title, family) => expect(roleFamilyOf(title)).toBe(family));

  it('finds a job by its other names, and keeps each qualification apart', () => {
    expect(isSameWork('Staff Nurse', 'GNM Nurse')).toBe(true);
    expect(isSameWork('Medical Coder', 'AR Caller')).toBe(false);
    expect(isSameWork('Nurse', 'Pharmacist')).toBe(false);
    expect(levelOf('Staff Nurse')).toBe(2);
    expect(levelOf('Senior Staff Nurse')).toBe(3);
    expect(levelOf('Staff Engineer')).toBe(4);
  });
});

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
