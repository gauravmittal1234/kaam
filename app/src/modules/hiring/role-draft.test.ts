import { describe, expect, it } from 'vitest';
import {
  editDraftName,
  isRoleDraft,
  readTypedRole,
  roleDraftHref,
  roleDraftName,
  startFrom,
  valuesFromListed,
  wrongAsTyped,
} from './role-draft';

const LISTED = {
  title: 'Data Engineer',
  places: ['Bengaluru (Hybrid)', 'Pune'],
  descriptionText: 'Build the tables the whole company reads.',
  engagement: 'full_time' as const,
  contractMonths: null,
  pay: { min: 3_000_000, max: 4_500_000, currency: 'INR', interval: 'year' as const },
};

describe('a role form kept in the browser', () => {
  it('comes back as it was typed, also half done', () => {
    const typed = { ...startFrom(undefined), title: 'Half a ro', skills: ['SQL'], lakhFrom: '12' };
    expect(readTypedRole(JSON.parse(JSON.stringify(typed)))).toEqual(typed);
  });
  it('comes back from before there were several places and currencies', () => {
    const { morePlaces, payCurrency, isCurrencyChosen, ...old } = startFrom(undefined);
    expect(readTypedRole(old)).toEqual({ ...old, morePlaces, payCurrency, isCurrencyChosen });
    expect(readTypedRole({ ...old, payCurrency: 'XXX' })).toBeNull();
  });
  it('keeps its marks on what was typed wrong, and none on what is still empty', () => {
    const blank = startFrom(undefined);
    expect(wrongAsTyped(blank)).toEqual([]);
    expect(wrongAsTyped({ ...blank, title: 'He', description: 'You will' })).toEqual([]);
    expect(wrongAsTyped({ ...blank, yearsFrom: '9', yearsTo: '4' })).toEqual(['yearsTo']);
    expect(wrongAsTyped({ ...blank, lakhFrom: '45', lakhTo: '3000000' })).toEqual(['payTo']);
    expect(wrongAsTyped({ ...blank, applyMethod: 'link', applyLink: 'jobs' })).toEqual([
      'applyLink',
    ]);
  });
  it('is found again by its name', () => {
    expect(roleDraftHref(roleDraftName())).toBe('/hiring/roles/new');
    expect(roleDraftHref(roleDraftName(9))).toBe('/hiring/roles/new?from=9');
    expect([roleDraftName(), roleDraftName(9), 'pitch-9'].map(isRoleDraft)).toEqual([
      true,
      true,
      false,
    ]);
  });
  it('is left when it is not a role form, or one of another day', () => {
    const typed = startFrom(undefined);
    expect(readTypedRole(null)).toBeNull();
    expect(readTypedRole('text')).toBeNull();
    expect(readTypedRole({ title: 'Only this' })).toBeNull();
    expect(readTypedRole({ ...typed, engagement: 'internship' })).toBeNull();
    expect(readTypedRole({ ...typed, payPeriod: 'day' })).toBeNull();
    expect(readTypedRole({ ...typed, skills: [1] })).toBeNull();
  });
});

describe('a listed role as a start for posting it here', () => {
  it('takes the title, place, words, kind of work and pay', () => {
    expect(valuesFromListed(LISTED)).toMatchObject({
      title: 'Data Engineer',
      location: 'Bengaluru (Hybrid)',
      workMode: 'hybrid',
      description: LISTED.descriptionText,
      engagement: 'full_time',
      payPeriod: 'year',
      payMinInr: 3_000_000,
      payMaxInr: 4_500_000,
      applyMethod: 'kaam',
    });
  });
  it('keeps every place, and pay in the currency the board gives', () => {
    const pay = { min: 90_000, max: 120_000, currency: 'USD', interval: 'year' as const };
    const places = ['New York', 'Bangalore', 'New York'];
    expect(valuesFromListed({ ...LISTED, places, pay })).toMatchObject({
      location: 'New York, United States',
      morePlaces: ['Bengaluru'],
      payCurrency: 'USD',
      payMinInr: 90_000,
      payMaxInr: 120_000,
    });
  });
  it('leaves out pay it cannot say as it is', () => {
    const nothing = { payMinInr: null, payMaxInr: null };
    const pay = { min: 40, max: 60, currency: 'USD', interval: 'hour' as const };
    expect(valuesFromListed({ ...LISTED, pay })).toMatchObject(nothing);
    expect(valuesFromListed({ ...LISTED, pay: null })).toMatchObject(nothing);
  });
});

describe('changes to a posted role', () => {
  it('are kept apart from new roles, and under what the role says now', () => {
    const saved = valuesFromListed(LISTED);
    const name = editDraftName(12, saved);
    expect(name).toBe(editDraftName(12, { ...saved }));
    expect(isRoleDraft(name)).toBe(false);
    // A colleague saved other words meanwhile: the older draft is not put over them.
    expect(editDraftName(12, { ...saved, title: 'Data Engineer, Risk' })).not.toBe(name);
    expect(editDraftName(13, saved)).not.toBe(name);
  });
});
