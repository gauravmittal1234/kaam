import { redirect } from 'next/navigation';
import { describe, expect, it } from 'vitest';
import { isUnreached, NO_ANSWER, reach } from './reach';

describe('asking the server', () => {
  it('passes an answer on as it is', async () => {
    const said = await reach(async () => ({ ok: false as const, error: 'Too long.' }));
    expect(said).toEqual({ ok: false, error: 'Too long.' });
    expect(isUnreached(said)).toBe(false);
  });

  it('gives words, not an error, when no answer comes', async () => {
    const said = await reach(async (): Promise<{ ok: true }> => {
      throw new TypeError('Failed to fetch');
    });
    expect(said).toEqual({ ok: false, error: NO_ANSWER, isUnreached: true });
    expect(isUnreached(said)).toBe(true);
  });

  it('leaves a redirect to Next', async () => {
    await expect(reach(async () => redirect('/home'))).rejects.toThrow('NEXT_REDIRECT');
  });
});
