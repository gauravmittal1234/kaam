import { getConfig } from '@/lib/config';
import { normalizeEmail } from './codes';

/**
 * The private lock (docs/DECISIONS.md, 407). While INVITED_EMAILS is a list, Rolish is closed
 * to everyone else: no email reaches them, no code of theirs signs in, and a session or token
 * they already hold stops working on its next use.
 */
export function isInvited(email: string): boolean {
  const { invitedEmails } = getConfig();
  return invitedEmails === null || invitedEmails.has(normalizeEmail(email));
}
