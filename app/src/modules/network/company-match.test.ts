import { describe, expect, it } from 'vitest';
import { companyKey, rolishCompanyForKey } from './company-match';

describe('companyKey', () => {
  it('ignores case, punctuation, spacing and legal endings', () => {
    expect(companyKey('Harbourline Freight Pvt. Ltd.')).toBe('harbourline freight');
    expect(companyKey('  HARBOURLINE   FREIGHT private limited ')).toBe('harbourline freight');
    expect(companyKey('Quill & Lantern, Inc.')).toBe('quill and lantern');
    expect(companyKey('Tidewater Pay (fictional)')).toBe('tidewater pay');
  });

  it('does not guess: different words stay different', () => {
    expect(companyKey('Tidewater')).not.toBe(companyKey('Tidewater Pay'));
    expect(companyKey('Tidewater Payments')).not.toBe(companyKey('Tidewater Pay'));
    expect(companyKey('Tide Water Pay')).not.toBe(companyKey('Tidewater Pay'));
  });

  it('uses a known alias and nothing else', () => {
    const aliases = { 'tw pay': 'tidewater pay' };
    expect(companyKey('TW Pay', aliases)).toBe('tidewater pay');
    expect(companyKey('TW Payments', aliases)).toBe('tw payments');
  });

  it('is empty for a name with nothing in it', () => {
    expect(companyKey('  ')).toBeNull();
    expect(companyKey('Pvt Ltd')).toBeNull();
    expect(companyKey('...')).toBeNull();
  });
});

describe('rolishCompanyForKey', () => {
  const companies = [
    { id: 100, name: 'Tidewater Pay (fictional)' },
    { id: 101, name: 'Fernhill Labs' },
    { id: 102, name: 'Fernhill Labs Pvt Ltd' },
  ];

  it('links a key to the one company with the same key', () => {
    expect(rolishCompanyForKey('tidewater pay', companies)).toBe(100);
  });

  it('links nothing when two companies share the key or none has it', () => {
    expect(rolishCompanyForKey('fernhill labs', companies)).toBeNull();
    expect(rolishCompanyForKey('tidewater', companies)).toBeNull();
  });
});
