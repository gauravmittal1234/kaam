import type { ErrorCode } from './contract';

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  pairing_code_invalid: 400,
  unauthorised: 401,
  not_found: 404,
  pairing_locked: 429,
  server_error: 500,
};

/** A refusal in the contract's words. The message is shown to people: no personal data. */
export class PanelError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'PanelError';
    this.status = STATUS[code];
  }
}

export const refuse = {
  invalid: (message = 'That request could not be read.') =>
    new PanelError('invalid_request', message),
  unauthorised: () =>
    new PanelError('unauthorised', 'This browser is not connected to Rolish. Connect it again.'),
};
