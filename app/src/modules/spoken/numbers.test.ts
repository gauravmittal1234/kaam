import { describe, expect, it } from 'vitest';
import { hasUnsaidNumber, numbersIn } from './numbers';

describe('numbers in what somebody said', () => {
  it.each([
    ['twenty five percent', ['25%']],
    ['twenty-five per cent', ['25%']],
    ['from 40 to 12 minutes', ['40', '12']],
    ['3 lakh orders', ['300000']],
    ['3,00,000 orders', ['300000']],
    ['10 to 14 lakh', ['10', '1000000', '1400000']],
    ['pachas percent kam kiya', ['50%']],
    ['do saal kaam kiya', ['2']],
    ['kaam do', []],
    ['do hazaar log', ['2000']],
    ['1.5 crore', ['15000000']],
  ])('%s', (text, numbers) => {
    expect([...numbersIn(text)].sort()).toEqual([...numbers].sort());
  });
});

describe('a number that was not said', () => {
  it.each([
    ['Cut delivery time by 20%', 'delivery time bees percent kam kiya', false],
    ['Cut delivery time by 20%', 'I cut delivery time a lot', true],
    ['Cut waiting time by 70%', 'from 40 minutes to 12 minutes', true],
    ['Cut waiting time from 40 to 12 minutes', 'from forty minutes to twelve minutes', false],
    ['Managed 20 people', 'grew by 20 percent', true],
    ['Doubled sales', 'sales went up', true],
    ['Doubled sales', 'sales became twice', false],
    ['Handled 3 lakh orders', 'we did 300000 orders', false],
    ['One of the leads for support', 'I was a lead in support', false],
    ['Led a team of 1', 'I led a team', true],
    ['Improved the billing process', 'billing got better', false],
  ])('%s / %s', (line, answer, isUnsaid) => {
    expect(hasUnsaidNumber(line, answer)).toBe(isUnsaid);
  });
});
