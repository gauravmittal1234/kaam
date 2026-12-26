import { disconnectMailbox, type DisconnectResult } from '@/modules/mailbox';
import { eraseReadFrom } from './queries';

/**
 * Disconnect the candidate's Gmail. What Rolish read from it goes with the connection: the
 * text of replies, who they were from, and any answer being written to them. The tracker
 * keeps its stages, dates and what the candidate sent.
 */
export function disconnectOwnMailbox(userId: number): Promise<DisconnectResult> {
  return disconnectMailbox(userId, (tx, mailboxId, now) => eraseReadFrom(tx, mailboxId, now));
}
