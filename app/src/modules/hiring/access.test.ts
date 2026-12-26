import { describe, expect, it } from 'vitest';
import type { User } from '@/lib/db/schema';
import { assertVerifiedHiring } from './access';

const person = (over: Partial<User>): User => ({
  id: 101,
  email: 'meera@harbourline.example',
  displayName: 'Meera Example',
  kind: 'hiring',
  companyId: 500,
  isWorkEmailVerified: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
  ...over,
});

describe('assertVerifiedHiring', () => {
  it('lets a hiring user with a checked work email act for their own company', () => {
    expect(assertVerifiedHiring(person({}), 500)).toEqual({ userId: 101, companyId: 500 });
    // With no company named, the actor is scoped to the user's own company.
    expect(assertVerifiedHiring(person({}))).toEqual({ userId: 101, companyId: 500 });
  });

  it('refuses someone who is signed out', () => {
    expect(() => assertVerifiedHiring(null, 500)).toThrow(
      expect.objectContaining({ code: 'unauthenticated' }),
    );
  });

  it('refuses a candidate', () => {
    const candidate = person({ kind: 'candidate', companyId: null, isWorkEmailVerified: false });
    expect(() => assertVerifiedHiring(candidate, 500)).toThrow(
      expect.objectContaining({ code: 'forbidden' }),
    );
  });

  it('refuses a hiring user whose work email is not checked', () => {
    for (const user of [
      person({ isWorkEmailVerified: false }),
      person({ companyId: null, isWorkEmailVerified: false }),
      // A company without the check is not enough either.
      person({ companyId: 500, isWorkEmailVerified: false }),
    ]) {
      expect(() => assertVerifiedHiring(user, 500)).toThrow(
        expect.objectContaining({
          code: 'forbidden',
          message: expect.stringMatching(/work email/),
        }),
      );
    }
  });

  it('refuses a hiring user verified for a different company', () => {
    expect(() => assertVerifiedHiring(person({ companyId: 501 }), 500)).toThrow(
      expect.objectContaining({ code: 'forbidden' }),
    );
  });

  it('refuses a deleted account', () => {
    expect(() => assertVerifiedHiring(person({ deletedAt: new Date() }), 500)).toThrow(
      expect.objectContaining({ code: 'unauthenticated' }),
    );
  });
});
