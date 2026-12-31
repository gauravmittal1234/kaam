/** The connection was never made, so the other side cannot have the notice. */
const NEVER_LEFT = new Set([
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'UND_ERR_CONNECT_TIMEOUT',
]);

/** `.invalid` names nobody: the address of an account that is closed or set aside. */
export const isNobody = (address: string): boolean => /\.invalid$/i.test(address.trim());

export function neverLeft(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return (
    typeof cause === 'object' &&
    cause !== null &&
    'code' in cause &&
    NEVER_LEFT.has(String(cause.code))
  );
}
