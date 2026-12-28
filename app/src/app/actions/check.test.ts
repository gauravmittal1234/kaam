import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { checkAction } from './check';

let address = '203.0.113.7';
const logged: unknown[] = [];
vi.mock('@/lib/auth', () => ({ clientAddress: async () => address }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('404');
  },
}));
vi.mock('@/lib/logger', () => {
  const log = (...parts: unknown[]) => void logged.push(parts);
  return { getLogger: () => ({ info: log, warn: log, error: log, debug: log }) };
});

const on = (value: string) => {
  vi.stubEnv('CHECK_ENABLED', value);
  resetConfig();
};
beforeEach(async () => {
  await resetDatabase();
  logged.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetConfig();
});
afterAll(() => closeDb());

it('answers nothing while the page is off', async () => {
  on('');
  await expect(checkAction('priya@gmail.com')).rejects.toThrow('404');
});

it('logs none of what was pasted, even when it fails', async () => {
  on('1');
  address = '203.0.113.9';
  vi.spyOn(getPool(), 'query').mockImplementation(() => {
    throw new Error('Failed for priya@tidewater.example');
  });
  const answer = await checkAction('priya@tidewater.example');
  expect(answer.ok).toBe(false);
  expect(JSON.stringify(answer)).not.toMatch(/priya|tidewater/);
  expect(logged).toHaveLength(1);
  expect(JSON.stringify(logged)).not.toMatch(/priya|tidewater/);
});

it('answers one visitor twenty times in ten minutes, and others still', async () => {
  on('1');
  address = '203.0.113.7';
  for (let i = 0; i < 20; i += 1) expect((await checkAction('priya@gmail.com')).ok).toBe(true);
  expect(await checkAction('priya@gmail.com')).toEqual({
    ok: false,
    error: 'That is a lot of checks. Try again in ten minutes.',
  });
  address = '203.0.113.8';
  expect((await checkAction('priya@gmail.com')).ok).toBe(true);
});
