import { describe, expect, it } from 'vitest';
import { firstNameOf, inboxOf, isCode, isSomebodyNew, newCode, yearStart } from './rules';
import { lineProblem, saysName } from './vouch-rules';

describe('who is somebody new', () => {
  it('sees one inbox behind different spellings', () => {
    expect(inboxOf('A.sha+jobs@googlemail.com')).toBe('asha@gmail.com');
    expect(inboxOf('a.sha+jobs@example.test')).toBe('a.sha@example.test');
  });
  it('is not the inviter, nor anybody who was here', () => {
    const known = { inviter: 'asha@gmail.com', others: ['ben@example.test'] };
    expect(isSomebodyNew('a.sha@gmail.com', known)).toBe(false);
    expect(isSomebodyNew('ben+2@example.test', known)).toBe(false);
    expect(isSomebodyNew('b.en@example.test', known)).toBe(true);
    expect(isSomebodyNew('asha@example.test', known)).toBe(true);
  });
});

it('makes codes that are long, different and safe in an address', () => {
  const codes = new Set(Array.from({ length: 200 }, newCode));
  expect(codes.size).toBe(200);
  expect([...codes].every(isCode)).toBe(true);
  expect(['', 'a', '../../etc/passwd/000000/', null, 7].some(isCode)).toBe(false);
});

it('counts the year by the calendar in India', () => {
  expect(yearStart(new Date('2027-12-31T18:29:00Z')).toISOString()).toBe(
    '2026-12-31T18:30:00.000Z',
  );
  expect(yearStart(new Date('2027-12-31T18:31:00Z')).toISOString()).toBe(
    '2027-12-31T18:30:00.000Z',
  );
});

it('says a first name only', () => {
  expect(firstNameOf('  Asha   Sample ')).toBe('Asha');
  expect(firstNameOf('')).toBeNull();
  expect(firstNameOf(null)).toBeNull();
});

describe('a line that vouches', () => {
  const about = { candidateName: 'Asha Rao', companyName: 'Tidewater Pay', mayNameCompany: false };
  it('lets a plain sentence through', () => {
    expect(lineProblem('A plan we could have started on the next day.', about)).toBeNull();
  });
  it('stops names, contact details and the company', () => {
    for (const line of [
      'Rao had the clearest plan of anybody we met.',
      'Call them on 98765 43210, they are very good.',
      'See linkedin for more, they are very good.',
      'The clearest plan anybody sent to Tidewater.',
    ]) {
      expect(lineProblem(line, about), line).not.toBeNull();
    }
    expect(
      lineProblem('The clearest plan anybody sent to Tidewater.', {
        ...about,
        mayNameCompany: true,
      }),
    ).toBeNull();
  });
  it('knows a name in a text only as whole words', () => {
    expect(saysName('They stripe the data by day.', 'Strip')).toBe(false);
    expect(saysName('They worked at Acme.', 'Acme Labs')).toBe(false);
    expect(saysName('They worked at Acme Labs.', 'Acme Labs')).toBe(true);
  });
});
