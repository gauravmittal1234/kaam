import { describe, expect, it } from 'vitest';
import {
  applicationInText,
  likelyApplication,
  nextInTurn,
  sameApplication,
  type ApplicationChoice,
} from './application-choice';

const app = (
  pitchId: number,
  companyName: string,
  roleTitle: string,
  stage: ApplicationChoice['stage'] = 'sent',
): ApplicationChoice => ({ pitchId, companyName, roleTitle, stage });
const TIDE = app(1, 'Tidewater Pay (fictional)', 'Senior Product Manager');
const KITE = app(2, 'Kite & Co Pvt Ltd', 'Product Manager', 'replied');
const KITE_TWO = app(3, 'Kite & Co', 'Data Analyst', 'interview');
const all = [TIDE, KITE, KITE_TWO];

describe('which application something typed in belongs to', () => {
  it('is the same when company and role are, whatever the case, the marks or the legal ending', () => {
    const names = { companyName: 'tidewater pay', roleTitle: 'senior product  manager.' };
    expect(sameApplication(all, names)?.pitchId).toBe(1);
    expect(
      sameApplication(all, { companyName: 'Kite and Co', roleTitle: 'Product Manager' })?.pitchId,
    ).toBe(2);
  });

  it('is nobody’s when the role differs, a name is missing or two are alike', () => {
    expect(sameApplication(all, { ...TIDE, roleTitle: 'Product Manager' })).toBeNull();
    expect(sameApplication(all, { ...TIDE, roleTitle: ' ' })).toBeNull();
    expect(sameApplication([TIDE, { ...TIDE, pitchId: 9 }], TIDE)).toBeNull();
  });

  it('is likely the only one at that company, and not guessed between two', () => {
    expect(likelyApplication(all, { ...TIDE, roleTitle: 'PM' })?.pitchId).toBe(1);
    expect(likelyApplication(all, { ...KITE, roleTitle: 'PM' })).toBeNull();
    expect(likelyApplication(all, { companyName: '', roleTitle: 'PM' })).toBeNull();
  });

  it('is read from a pasted text that names the company', () => {
    expect(applicationInText(all, 'Interview with Tidewater Pay, Tuesday 11 am')?.pitchId).toBe(1);
    expect(applicationInText(all, 'Kite and Co: Data Analyst, round 1')?.pitchId).toBe(3);
    expect(applicationInText(all, 'Kite and Co, Tuesday 11 am')).toBeNull();
    expect(applicationInText(all, 'Tuesday 11 am')).toBeNull();
  });

  it('is first the one a step before, or the only one there is', () => {
    expect(nextInTurn(all, 'interview')?.pitchId).toBe(2);
    expect(nextInTurn(all, 'offer')?.pitchId).toBe(3);
    expect(nextInTurn([TIDE], 'offer')?.pitchId).toBe(1);
    expect(nextInTurn([TIDE, { ...TIDE, pitchId: 9 }], 'offer')).toBeNull();
  });
});
