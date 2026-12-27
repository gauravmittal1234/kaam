import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { GET } from './route';

afterEach(async () => {
  vi.restoreAllMocks();
  await closeDb();
});

describe('the health check', () => {
  it('says yes when the database answers', async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('says no, and nothing more, when it does not', async () => {
    vi.spyOn(getPool(), 'query').mockImplementation(() => {
      throw new Error('connect ECONNREFUSED db.secret-host.example');
    });
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).toBe('{"ok":false}');
  });
});
