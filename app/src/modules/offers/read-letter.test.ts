import { describe, expect, it } from 'vitest';
import { readLetter as read, sayLetter } from './read-letter';

const TODAY = '2026-12-29';
const readLetter = (text: string) => read(text, TODAY);

describe('the figures', () => {
  it('reads the ones that say what they are', () => {
    expect(
      readLetter(
        'Fixed pay: ₹42,00,000 per annum\nVariable pay up to 6 LPA\nJoining bonus of Rs. 2.5 lakh',
      ),
    ).toEqual({ fixedYearly: 4_200_000, variableYearly: 600_000, joiningBonus: 250_000 });
    expect(readLetter('Base salary INR 1.2 crore, sign-on bonus ₹5,00,000')).toEqual({
      fixedYearly: 12_000_000,
      joiningBonus: 500_000,
    });
    expect(readLetter('Fixed pay (per annum): Rs 42,00,000/- (₹3,50,000 per month)')).toEqual({
      fixedYearly: 4_200_000,
    });
  });

  it('reads the figure that stands before its name', () => {
    expect(readLetter('We offer 36 LPA fixed + 4 LPA variable')).toEqual({
      fixedYearly: 3_600_000,
      variableYearly: 400_000,
    });
    expect(readLetter('Total CTC 40 LPA (36 LPA fixed and 4 LPA variable)')).toEqual({
      ctcYearly: 4_000_000,
      fixedYearly: 3_600_000,
      variableYearly: 400_000,
    });
  });

  it('never takes a CTC for fixed pay', () => {
    for (const text of [
      'CTC: Rs 48,00,000',
      'Total CTC of ₹48 lakh',
      'Your cost to company (CTC) will be INR 48 lakhs per annum',
      'Annual package: 48 LPA',
    ]) {
      expect(readLetter(text), text).toEqual({ ctcYearly: 4_800_000 });
    }
    expect(readLetter('CTC includes a fixed pay of ₹40 lakh')).toEqual({ fixedYearly: 4_000_000 });
    expect(readLetter('Fixed + variable: ₹48 lakh')).toEqual({});
    expect(readLetter('CTC ₹48 lakh including variable pay of ₹8 lakh')).toEqual({
      ctcYearly: 4_800_000,
      variableYearly: 800_000,
    });
  });

  it('leaves out a share, a monthly figure and a clause number', () => {
    expect(readLetter('Variable pay: 15% of fixed')).toEqual({});
    expect(readLetter('Fixed pay ₹2,00,000 a month')).toEqual({});
    expect(readLetter('Fixed pay per month: ₹2,00,000')).toEqual({});
    expect(readLetter('Fixed, see clause 4')).toEqual({});
  });

  it('leaves out what is said in two ways, and says so', () => {
    const facts = readLetter('Fixed pay: ₹40 lakh\nFixed pay: ₹42 lakh');
    expect(facts).toEqual({ unclear: ['fixedYearly'] });
    expect(sayLetter(facts, []).join()).toContain('more than one answer for fixed pay');
  });
});

describe('the names and the days', () => {
  it('reads an offer with its labels', () => {
    expect(
      readLetter(
        [
          'Company: Lantern Labs (fictional)',
          'Role: Senior Product Manager',
          'CTC: Rs 48,00,000',
          'Date of joining: 01/02/2027',
          'Please answer by 5 January 2027.',
        ].join('\n'),
      ),
    ).toEqual({
      company: 'Lantern Labs (fictional)',
      role: 'Senior Product Manager',
      ctcYearly: 4_800_000,
      startDate: '2027-02-01',
      answerBy: '2027-01-05',
    });
  });

  it('reads them out of a sentence', () => {
    expect(
      readLetter(
        'We are pleased to offer you the position of Product Lead at Lantern Labs. You will join on 1st Feb 2027. This offer is valid till 6 pm on Friday, January 8, 2027.',
      ),
    ).toEqual({
      role: 'Product Lead',
      company: 'Lantern Labs',
      startDate: '2027-02-01',
      answerBy: '2027-01-08',
    });
  });

  it('takes the next such day when no year is given', () => {
    expect(readLetter('Kindly reply by 5 Jan').answerBy).toBe('2027-01-05');
    expect(readLetter('Kindly reply by 30 Dec').answerBy).toBe('2026-12-30');
  });

  it('does not take the day of the next sentence', () => {
    expect(readLetter('Please reply by email. Your start date is 5 January 2027.')).toEqual({
      startDate: '2027-01-05',
    });
  });

  it('reads no day that does not exist, and none that is only counted', () => {
    expect(readLetter('Valid till 31 February 2027')).toEqual({});
    expect(readLetter('This offer is valid for 7 days')).toEqual({});
    expect(readLetter('Role: \nCompany policy: see page 4')).toEqual({});
  });
});

describe('what is said about it', () => {
  it('names what was filled in, and asks how a CTC splits', () => {
    const facts = readLetter('Company: Lantern Labs\nCTC: Rs 48,00,000\nValid till 5 Jan 2027');
    expect(sayLetter(facts, ['company', 'answerBy'])).toEqual([
      'Filled in company and answer by. Check them below.',
      'The CTC is ₹48 lakh, and the text does not say how much of it is fixed. How does it split into fixed and variable?',
    ]);
  });

  it('says so when nothing was certain', () => {
    expect(sayLetter({}, [])).toEqual([
      'Nothing in it says for certain what it is. Fill it in below.',
    ]);
  });
});

describe('another currency', () => {
  it('is named once for the whole letter, and two of them leave the pay to the person', () => {
    expect(readLetter('Base salary: USD 150,000. Signing bonus $10,000')).toMatchObject({
      currency: 'USD',
    });
    expect(readLetter('Fixed pay: ₹42 lakh. Relocation of $5,000')).toEqual({});
    expect(readLetter('Fixed pay: ₹42 lakh')).toEqual({ fixedYearly: 4_200_000 });
  });
  it('reads the figures beside its code or its sign', () => {
    expect(readLetter('Base salary: USD 150,000')).toMatchObject({ fixedYearly: 150_000 });
    expect(readLetter('Base salary: $150,000')).toMatchObject({ fixedYearly: 150_000 });
    expect(readLetter('Base salary: AED 300,000')).toMatchObject({ fixedYearly: 300_000 });
  });
});
