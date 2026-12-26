import type { ErrorCode } from './contract';

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  pairing_code_invalid: 400,
  unauthorised: 401,
  not_found: 404,
  employer_forbids: 409,
  chunk_conflict: 409,
  session_closed: 409,
  limit_reached: 409,
  chunk_too_large: 413,
  consent_required: 422,
  pairing_locked: 429,
  rate_limited: 429,
  server_error: 500,
};

/** A refusal in the contract's own words. The message is shown to people: no personal data. */
export class NotetakerError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'NotetakerError';
    this.status = STATUS[code];
  }
}

export const refuse = {
  invalid: () => new NotetakerError('invalid_request', 'That request could not be read.'),
  unauthorised: () =>
    new NotetakerError(
      'unauthorised',
      'This browser is not connected to Rolish. Connect it again.',
    ),
  notFound: () => new NotetakerError('not_found', 'That was not found.'),
};
