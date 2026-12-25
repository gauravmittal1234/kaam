/** Typed errors that are safe to show to the person using the app. */

export type AppErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'not_found'
  | 'validation'
  | 'rate_limited'
  | 'conflict'
  | 'internal';

const STATUS: Record<AppErrorCode, number> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  validation: 400,
  rate_limited: 429,
  conflict: 409,
  internal: 500,
};

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status: number;

  constructor(code: AppErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS[code];
  }
}

export const errors = {
  unauthenticated: (message = 'Sign in to continue.') => new AppError('unauthenticated', message),
  forbidden: (message = 'You do not have access to this.') => new AppError('forbidden', message),
  notFound: (message = 'Not found.') => new AppError('not_found', message),
  validation: (message: string) => new AppError('validation', message),
  rateLimited: (message = 'Too many attempts. Wait a few minutes and try again.') =>
    new AppError('rate_limited', message),
  conflict: (message: string) => new AppError('conflict', message),
  internal: (message: string, cause?: unknown) => new AppError('internal', message, { cause }),
};

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

export interface PublicError {
  code: AppErrorCode;
  message: string;
  status: number;
}

const GENERIC_MESSAGE = 'Something went wrong. Try again.';

/** What may be shown to a user. Internal and unknown errors lose their detail. */
export function toPublicError(error: unknown): PublicError {
  if (isAppError(error) && error.code !== 'internal') {
    return { code: error.code, message: error.message, status: error.status };
  }
  return { code: 'internal', message: GENERIC_MESSAGE, status: 500 };
}
