import { describe, expect, it } from 'vitest';
import {
  fieldOf,
  fieldValue,
  isSensitive,
  normal,
  pick,
  pickDialCode,
  pickPlace,
  planFor,
  toAsk,
  type Asked,
} from '../panel/apply/match';

const FIELDS = {
  fullName: 'Meera Sample',
  firstName: 'Meera',
  lastName: 'Sample',
  email: 'meera@example.com',
  phone: '+91 98765 43210',
  city: 'Bengaluru',
  currentCompany: 'Brindlecart',
  linkedin: 'https://www.linkedin.com/in/meera-sample',
  noticePeriodDays: '30',
  currentPayInr: '3600000',
  expectedPayInr: '4200000',
  workPermission: 'Indian citizen',
  coverNote: 'I would like to work on returns.',
  why: 'I have run returns for four years.',
};
const text = (label: string, isRequired = true): Asked => ({
  ...{ label, isRequired, kind: 'text', options: [] },
});
const one = (label: string, options: string[], isRequired = true): Asked => ({
  ...{ label, isRequired, kind: 'one', options },
});

describe('the words of a question', () => {
  it.each([
    ['Notice Period (In days)✱', 'notice period in days'],
    ['  What’s your   name? * ', 'whats your name'],
    ['Résumé (optional)', 'resume'],
    ['C++', 'c++'],
    ['क्या आप तैयार हैं?', 'कय आप तयर ह'],
  ])('%s', (label, plain) => expect(normal(label)).toBe(plain));
});

describe('fields that everybody asks for', () => {
  it.each([
    ['Full name✱', 'full'],
    ['First Name*', 'first'],
    ['Email', 'email'],
    ['Phone number', 'phone'],
    ['Location (City)*', 'city'],
    ['Current company ✱', 'company'],
    ['LinkedIn Profile Link', 'linkedin'],
    ['LinkedIn URL', 'linkedin'],
    ['What is your current company?', 'company'],
    ['What is your current team?', null],
    ['What is your current salary?', null],
    ['Cover letter', 'cover'],
    ['Why do you want to work at Brindlecart?', 'why'],
    ['Name of your referee', null],
    ['Email of your manager', null],
    ['Company size you prefer', null],
    ['Preferred location', null],
  ])('%s', (label, key) => expect(fieldOf(label)).toBe(key));

  it('are found however their name is written', () => {
    expect(fieldValue('full', { full_name: 'Meera Sample' })).toBe('Meera Sample');
    expect(fieldValue('first', { name: 'Meera Sample' })).toBe('Meera');
    expect(fieldValue('last', { name: 'Meera Sample' })).toBe('Sample');
  });
  it('split a name only when there is nothing to guess', () => {
    expect(fieldValue('last', { name: 'Meera' })).toBeNull();
    expect(fieldValue('last', { name: 'Meera K Sample' })).toBeNull();
  });
});

describe('what only the person can say', () => {
  it.each([
    'Notice period',
    'What is the notice period in your current employment?',
    'Current CTC',
    'Expected Compensation (Yearly)',
    'Are you authorised to work in India?',
    'Will you need visa sponsorship?',
    'Please select your gender',
    'Do you have a disability?',
    'Caste category',
    'Date of birth',
  ])('%s: never from the fields, asked when it is required', (label) => {
    expect(isSensitive(label)).toBe(true);
    expect(planFor(text(label), FIELDS, [])).toEqual({ do: 'ask' });
    expect(planFor(text(label, false), FIELDS, [])).toEqual({ do: 'skip' });
    // Also when the site calls it by the name of a field we know.
    expect(planFor({ ...text(label), field: 'title' }, FIELDS, [])).toEqual({ do: 'ask' });
  });
  it('is filled from an answer to that very question', () => {
    const answers = [{ question: 'Notice period (in days)', answer: '30' }];
    expect(planFor(text('Notice Period (In days)✱'), {}, answers)).toEqual({
      ...{ do: 'fill', values: ['30'] },
    });
    // Months are not days.
    expect(planFor(text('Notice period in months'), {}, answers)).toEqual({ do: 'ask' });
  });
});

describe('saved answers', () => {
  const answers = [
    { question: 'Are you based out of Bangalore?', answer: 'Yes' },
    { question: 'Languages', answer: 'Hindi, English' },
    { question: 'Are you based out of Bangalore ?', answer: 'No' },
  ];
  it('match the whole question, and the first one wins', () => {
    expect(planFor(one('Are you based out of Bangalore ?✱', ['Yes', 'No']), {}, answers)).toEqual({
      ...{ do: 'fill', values: ['Yes'] },
    });
    expect(planFor(one('Are you based out of Bangalore or Pune?', ['Yes', 'No']), {}, answers)) //
      .toEqual({ do: 'ask' });
  });
  it('must be one of the options, not nearly one', () => {
    const asked = one('Are you based out of Bangalore?', ['Yes, I am', 'No']);
    expect(planFor(asked, {}, answers)).toEqual({ do: 'ask' });
    expect(pick('Yes', { kind: 'one', options: ['Yes', 'yes'] })).toBeNull();
  });
  it('may name several options where several are allowed', () => {
    const options = ['English', 'Hindi', 'Tamil'];
    expect(pick('Hindi, English', { kind: 'many', options })).toEqual(['Hindi', 'English']);
    expect(pick('Hindi, Odia', { kind: 'many', options })).toBeNull();
    expect(pick('Hindi, English', { kind: 'one', options })).toBeNull();
  });
  it('match a question that the contract had to cut', () => {
    const long = `${'We ask everybody this. '.repeat(40)}What is it?`;
    const cut = toAsk({ label: long, options: [] }).question;
    expect(cut.length).toBeLessThanOrEqual(500);
    const plan = planFor(text(long), {}, [{ question: cut, answer: 'This' }]);
    expect(plan).toEqual({ do: 'fill', values: ['This'] });
  });
});

describe('a question for the person', () => {
  it('has its options, or none when there are too many to list', () => {
    expect(toAsk(one('Pick one *', ['A', 'A', ' B ']))).toEqual({
      ...{ question: 'Pick one', options: ['A', 'B'] },
    });
    const many = Array.from({ length: 61 }, (_, index) => `Option ${index}`);
    expect(toAsk(one('Pick one', many))).toEqual({ question: 'Pick one' });
  });
});

describe('places and numbers in lists', () => {
  const places = [
    'Bengaluru, Karnataka, India',
    'Hyderabad, Telangana, India',
    'Hyderabad, Sindh, Pakistan',
  ];
  it('takes a place only when one alone is meant', () => {
    expect(pickPlace('Bengaluru', places)).toBe('Bengaluru, Karnataka, India');
    expect(pickPlace('Hyderabad', places)).toBeNull();
    expect(pickPlace('Hyderabad, India', places)).toBe('Hyderabad, Telangana, India');
    expect(pickPlace('Bangalore', places)).toBeNull();
  });
  it('reads the country from the number, not from thin air', () => {
    const codes = ['India +91', 'United States +1', 'Canada +1', 'Bahamas +1242'];
    expect(pickDialCode('+91 98765 43210', codes)).toBe('India +91');
    expect(pickDialCode('98765 43210', codes)).toBeNull();
    expect(pickDialCode('+1 415 555 0100', codes)).toBeNull();
  });
});
