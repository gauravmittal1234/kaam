import { describe, expect, it } from 'vitest';
import { AppError, errors, isAppError, toPublicError } from './errors';

describe('AppError', () => {
  it('carries a code and an HTTP status', () => {
    const error = errors.forbidden();
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe('forbidden');
    expect(error.status).toBe(403);
    expect(isAppError(error)).toBe(true);
    expect(isAppError(new Error('x'))).toBe(false);
  });

  it('maps each helper to its status', () => {
    expect(errors.unauthenticated().status).toBe(401);
    expect(errors.notFound().status).toBe(404);
    expect(errors.validation('Bad input').status).toBe(400);
    expect(errors.rateLimited().status).toBe(429);
    expect(errors.conflict('Taken').status).toBe(409);
    expect(errors.internal('boom').status).toBe(500);
  });
});

describe('toPublicError', () => {
  it('passes through the message of an expected error', () => {
    expect(toPublicError(errors.validation('Enter a valid email address.'))).toEqual({
      code: 'validation',
      message: 'Enter a valid email address.',
      status: 400,
    });
  });

  it('hides the detail of internal and unknown errors', () => {
    const generic = { code: 'internal', message: 'Something went wrong. Try again.', status: 500 };
    expect(toPublicError(errors.internal('db password is hunter2'))).toEqual(generic);
    expect(toPublicError(new Error('connect ECONNREFUSED 10.0.0.1'))).toEqual(generic);
  });
});
