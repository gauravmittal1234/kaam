/** A refusal in the words OAuth clients understand (RFC 6749, 7591, 8707). */
export class OAuthProblem extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = 'OAuthProblem';
  }
}

export const tooMany = (message: string) =>
  new OAuthProblem('temporarily_unavailable', message, 429);
