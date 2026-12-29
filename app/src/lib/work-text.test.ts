import { describe, expect, it } from 'vitest';
import { workNote, workText } from './engagement';

describe('the kind of work, for both sides', () => {
  it('says where the work happens', () => {
    const job = { engagement: 'full_time', contractMonths: null, workMode: 'onsite' } as const;
    expect(workText(job)).toBe('Full time · On site');
    expect(workNote(job)).toBe('On site');
    expect(workNote({ ...job, workMode: 'hybrid' })).toBe('Hybrid');
    expect(workText({ ...job, workMode: 'remote' })).toBe('Full time · Remote');
    // In a list the place says it: "Remote in India".
    expect(workNote({ ...job, workMode: 'remote' })).toBeNull();
    expect(workNote({ engagement: 'contract', contractMonths: 3, workMode: 'onsite' })).toBe(
      'Contract for 3 months · On site',
    );
  });
  it('says nothing the posting does not', () => {
    expect(workText({ engagement: null, contractMonths: null })).toBe('');
    expect(workNote({ engagement: null, contractMonths: null })).toBeNull();
    expect(
      workText({ engagement: 'full_time', contractMonths: null, employmentType: 'Permanent' }),
    ).toBe('Permanent');
  });
});
