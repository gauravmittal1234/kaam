import { describe, expect, it } from 'vitest';
import { loadConfig } from '@/lib/config';
import type { User } from '@/lib/db/schema';
import type { AppError } from '@/lib/errors';
import { PRODUCTION_ENV } from '@/test/config';
import { deviceCookie, sessionCookie, signInCookie } from './cookies';
import { assertRole, assertUser, homePathFor, otherSidePath } from './guards';

const user = (kind: User['kind']): User => ({
  id: 101,
  email: 'a@example.test',
  displayName: null,
  kind,
  companyId: null,
  isWorkEmailVerified: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
});

describe('assertUser', () => {
  it('returns the user when there is one', () => {
    const candidate = user('candidate');
    expect(assertUser(candidate)).toBe(candidate);
  });

  it('throws unauthenticated when there is none', () => {
    expect(() => assertUser(null)).toThrowError(
      expect.objectContaining({ code: 'unauthenticated', status: 401 }) as AppError,
    );
  });
});

describe('assertRole', () => {
  it('lets the matching kind through', () => {
    expect(assertRole(user('hiring'), 'hiring').kind).toBe('hiring');
  });

  it('throws forbidden for the other kind', () => {
    expect(() => assertRole(user('candidate'), 'hiring')).toThrowError(
      expect.objectContaining({ code: 'forbidden', status: 403 }) as AppError,
    );
  });

  it('throws unauthenticated, not forbidden, when nobody is signed in', () => {
    expect(() => assertRole(null, 'hiring')).toThrowError(
      expect.objectContaining({ code: 'unauthenticated' }) as AppError,
    );
  });
});

it('says why at home, to somebody who asked for the other side', () => {
  expect(otherSidePath('hiring')).toBe('/hiring?side=other');
  expect(otherSidePath('candidate')).toBe('/home?side=other');
});

describe('homePathFor', () => {
  it('sends each kind to its own home', () => {
    expect(homePathFor('candidate')).toBe('/home');
    expect(homePathFor('hiring')).toBe('/hiring');
  });
});

describe('sessionCookie', () => {
  const dev = loadConfig({ env: { NODE_ENV: 'development' }, envFiles: [] });
  const prod = loadConfig({ env: PRODUCTION_ENV, envFiles: [] });

  it('is httpOnly, sameSite lax and scoped to the whole site', () => {
    const { options } = sessionCookie(dev);
    expect(options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });
  });

  it('is secure, with the __Host- prefix, in production only', () => {
    expect(sessionCookie(dev).options.secure).toBe(false);
    expect(sessionCookie(dev).name).toBe('rolish_session');
    expect(sessionCookie(prod).options.secure).toBe(true);
    expect(sessionCookie(prod).name).toBe('__Host-rolish_session');
  });
});

describe('signInCookie and deviceCookie', () => {
  const dev = loadConfig({ env: { NODE_ENV: 'development' }, envFiles: [] });

  it('keeps the sign-in token from scripts and only as long as a code can matter', () => {
    const { name, options } = signInCookie(dev);
    expect(name).toBe('rolish_signin');
    expect(options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/', maxAge: 900 });
  });

  it('keeps the known-device token from scripts, for a year', () => {
    const { name, options } = deviceCookie(dev);
    expect(name).toBe('rolish_device');
    expect(options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });
    expect(options.maxAge).toBe(365 * 24 * 60 * 60);
  });
});
