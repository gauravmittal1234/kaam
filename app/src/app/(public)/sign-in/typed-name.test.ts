import { describe, expect, it } from 'vitest';
import { companyIn, nameIn } from './typed-name';

describe('the name in an address', () => {
  it.each([
    ['asha.rao@example.com', 'Asha'],
    ['KABIR99@example.com', 'Kabir'],
    ['meena', 'Meena'],
    ['अनिता@example.com', null],
    ['ab@example.com', null],
    ['careers@example.com', null],
    ['123@example.com', null],
    ['averyveryverylongone@example.com', null],
    ['', null],
  ])('%s is %s', (email, name) => expect(nameIn(email)).toBe(name));
});

describe('the company in an address', () => {
  it.each([
    ['priya@tidewater.example', 'Tidewater'],
    ['priya@lantern-labs.co.in', 'Lantern Labs'],
    ['priya@gmail.com', null],
    ['priya@yahoo.co.in', null],
    ['priya@tidewater', null],
    ['priya@', null],
    ['priya', null],
  ])('%s is %s', (email, company) => expect(companyIn(email)).toBe(company));
});
