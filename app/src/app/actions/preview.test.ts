import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { previewAction, type PreviewState } from './preview';

let address: string | null = '203.0.113.7';
vi.mock('@/lib/auth', () => ({ clientAddress: async () => address }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('404');
  },
}));

const START: PreviewState = {
  roles: null,
  near: [],
  error: null,
  typed: { kind: '', years: '', place: '', pay: '' },
};
const form = () => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ kind: 'product', years: '6', place: 'remote' }))
    data.set(name, value);
  return data;
};

beforeEach(() => resetDatabase());
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
});
afterAll(() => closeDb());

it('answers nothing while the page is off', async () => {
  vi.stubEnv('PREVIEW_ENABLED', '0');
  resetConfig();
  await expect(previewAction(START, form())).rejects.toThrow('404');
});

it('answers one visitor twenty times in ten minutes, and others still', async () => {
  vi.stubEnv('PREVIEW_ENABLED', '1');
  resetConfig();
  for (let i = 0; i < 20; i += 1)
    expect(await previewAction(START, form())).toMatchObject({ roles: [], error: null });
  const refused = await previewAction(START, form());
  expect(refused).toMatchObject({ roles: null, typed: { years: '6' } });
  expect(refused.error).toContain('Try again in ten minutes');
  address = '203.0.113.8';
  expect((await previewAction(START, form())).error).toBeNull();
});
