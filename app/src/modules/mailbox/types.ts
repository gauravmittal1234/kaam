/** Shapes for connected mailboxes. Safe to import from client components. */

/**
 * How a trip to Google ended. This word travels in the address of the page the person comes
 * back to, so it is one of a fixed list and holds nothing about them.
 */
export const CONNECT_OUTCOMES = [
  'connected',
  'cancelled',
  'missing_send',
  'missing_send_kept',
  'missing_read',
  'missing_both',
  'expired',
  'other_address',
  'other_address_kept',
  'in_use',
  'setup',
  'error',
] as const;
export type ConnectOutcome = (typeof CONNECT_OUTCOMES)[number];

/** What the mailbox card may be asked to say about what just happened. */
export const MAILBOX_NOTES = [...CONNECT_OUTCOMES, 'disconnected', 'not_told'] as const;
export type MailboxNote = (typeof MAILBOX_NOTES)[number];

export interface MailboxView {
  id: number;
  address: string;
  status: 'connected' | 'needs_reconnect';
  connectedAt: Date;
}

/**
 * revoked: Google ended the access (or had already). not_told: everything here is erased,
 * but Google could not be told. not_connected: there was nothing to disconnect.
 */
export type DisconnectResult = 'revoked' | 'not_told' | 'not_connected';

const RETURN_PATH = /^\/(?:preferences|(?:pitches|tracker|messages)\/\d{1,10})$/;

/** A path to come back to after Google, or null. Only our own few screens, exactly. */
export function safeReturnPath(value: unknown): string | null {
  // "$" would let a line break through at the end; the length check with the match does not.
  return typeof value === 'string' && RETURN_PATH.exec(value)?.[0].length === value.length
    ? value
    : null;
}
