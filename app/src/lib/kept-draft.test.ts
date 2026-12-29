import { describe, expect, it } from 'vitest';
import { draftKey, readDraft } from './kept-draft';

const NOW = Date.UTC(2026, 11, 29);
const text = (value: unknown) => (typeof value === 'string' ? value : null);
const raw = (at: number, value: unknown) => JSON.stringify({ at, value });

describe('a kept draft', () => {
  it('is kept apart for each person and each thing written', () => {
    expect(draftKey('role', 1)).not.toBe(draftKey('role', 2));
    expect(draftKey('role', 1)).not.toBe(draftKey('role-from-9', 1));
  });
  it('comes back as it was', () => {
    expect(readDraft(raw(NOW - 1000, 'half a role'), text, NOW)).toBe('half a role');
  });
  it('is nothing when there is none, it is a month old, or it cannot be read', () => {
    expect(readDraft(null, text, NOW)).toBeNull();
    expect(readDraft(raw(NOW - 31 * 24 * 60 * 60 * 1000, 'old'), text, NOW)).toBeNull();
    expect(readDraft('{not json', text, NOW)).toBeNull();
    expect(readDraft('null', text, NOW)).toBeNull();
    expect(readDraft(raw(NOW, 12), text, NOW)).toBeNull();
  });
});
