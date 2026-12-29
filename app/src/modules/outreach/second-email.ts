import { mailboxOf } from '@/modules/pitch';
import type { MessageRow } from './queries';

/**
 * A follow-up to the person who had the first email: one more, in the same thread. What it is
 * follows from the addresses, so nothing about it is stored.
 */
type Addressed = Pick<MessageRow, 'kind' | 'toEmail'>;

export const isSecondEmail = (message: Addressed, first: Addressed | null | undefined): boolean =>
  message.kind === 'follow_up' &&
  first?.kind === 'first' &&
  mailboxOf(message.toEmail) === mailboxOf(first.toEmail);

/** The subject that keeps an answer, or a second email, in the thread it belongs to. */
export const inThread = (subject: string | null): string =>
  (/^re:/i.test(subject ?? '') ? (subject as string) : `Re: ${subject ?? ''}`).slice(0, 300);
