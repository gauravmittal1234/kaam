import { describe, expect, it } from 'vitest';
import { isExampleName, shownName } from './shown-name';

describe('the name a sample company is shown by', () => {
  it('leaves the mark out, alone and inside a line', () => {
    expect(shownName('Tidewater Pay (fictional)')).toBe('Tidewater Pay');
    expect(shownName('Answer the offer from Tidewater Pay (fictional) today')).toBe(
      'Answer the offer from Tidewater Pay today',
    );
  });
  it('changes nothing else', () => {
    for (const name of ['Acme (India)', 'Fictional Foods', 'Razorpay', ''])
      expect(shownName(name)).toBe(name);
  });
  it('knows which names carry it', () => {
    expect(isExampleName('Tidewater Pay (Fictional)')).toBe(true);
    expect(isExampleName('Fictional Foods')).toBe(false);
  });
});
