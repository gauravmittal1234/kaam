import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { problemOf, type Checked } from './field-problem';

const control = (failed: string | null, rest: Partial<Checked> = {}): Checked => ({
  type: 'text',
  validity: { valid: failed === null, ...(failed ? { [failed]: true } : {}) } as ValidityState,
  ...rest,
});

describe('what is wrong with a field, in our own words', () => {
  it('says nothing about a good answer', () => {
    expect(problemOf(control(null))).toBeNull();
  });

  it.each([
    ['text', 'Fill this in.'],
    ['textarea', 'Fill this in.'],
    ['select-one', 'Choose one.'],
    ['radio', 'Choose one.'],
    ['checkbox', 'Tick this to go on.'],
    ['email', 'Enter an email address.'],
    ['url', 'Enter a link.'],
    ['number', 'Enter a number.'],
    ['date', 'Choose a date.'],
    ['datetime-local', 'Choose a day and a time.'],
  ])('asks for a missing %s', (type, words) => {
    expect(problemOf(control('valueMissing', { type }))).toBe(words);
  });

  it('uses the words of the form for a missing answer, where it has them', () => {
    expect(problemOf(control('valueMissing'), 'Name the role.')).toBe('Name the role.');
    expect(problemOf(control('typeMismatch', { type: 'email' }), 'Name the role.')).toBe(
      'Enter a full email address, like name@company.com.',
    );
  });

  it.each([
    [control('typeMismatch', { type: 'url' }), 'Enter a full link, starting with https://'],
    [control('badInput', { type: 'number' }), 'Enter a number.'],
    [control('badInput', { type: 'date' }), 'Choose a full date.'],
    [control('stepMismatch', { type: 'number' }), 'Enter a whole number.'],
    [control('rangeUnderflow', { type: 'number', min: '1' }), 'Enter 1 or more.'],
    [control('rangeOverflow', { type: 'number', max: '50' }), 'Enter 50 or less.'],
    [control('rangeUnderflow', { type: 'date', min: '2026-12-30' }), 'Choose a later date.'],
    [control('rangeOverflow', { type: 'date', max: '2026-12-30' }), 'Choose an earlier date.'],
    [control('tooShort', { minLength: 3 }), 'Enter at least 3 characters.'],
    [control('patternMismatch'), 'Check this and try again.'],
  ])('names the rule that was broken', (field, words) => {
    expect(problemOf(field)).toBe(words);
  });
});

it('no form leaves an error to the browser: whatever can be refused stands in a part that says why', () => {
  const root = path.resolve(process.cwd(), 'src');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) files.push(full);
    }
  };
  walk(root);
  const left = files.filter((file) => {
    const text = readFileSync(file, 'utf8');
    // The attributes of plain controls. Field, SelectField and TextAreaField see to themselves.
    const plain = [...text.matchAll(/<(?:input|textarea|select)\b([^<]*?)\/?>\s/gs)].some(
      ([, attributes = '']) =>
        /^\s*(required|minLength|pattern)\b/m.test(attributes) || /\srequired\b/.test(attributes),
    );
    return plain && !/<Fieldset\b|useFieldProblem\(|noValidate/.test(text);
  });
  expect(left.map((file) => path.relative(root, file))).toEqual([]);
});
