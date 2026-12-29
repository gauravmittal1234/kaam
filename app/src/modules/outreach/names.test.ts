import { describe, expect, it } from 'vitest';
import { knownName } from './names';

describe('knownName', () => {
  const emails = [
    { toEmail: 'careers@tidewater.example', toName: null },
    { toEmail: 'Kabir.Menon@tidewater.example', toName: 'Kabir Menon' },
  ];
  it('is the name the pitch was written to, when the reply carries none', () => {
    expect(knownName('kabir.menon@tidewater.example', null, emails)).toBe('Kabir Menon');
  });
  it('is the name on the reply where there is one', () => {
    expect(knownName('kabir.menon@tidewater.example', 'K. Menon', emails)).toBe('K. Menon');
  });
  it('is nobody for an inbox or an address never written to', () => {
    expect(knownName('careers@tidewater.example', null, emails)).toBeNull();
    expect(knownName('someone@tidewater.example', null, emails)).toBeNull();
  });
});
