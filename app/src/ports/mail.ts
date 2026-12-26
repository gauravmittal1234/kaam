/**
 * Mail sent from the candidate's own mailbox, and replies on threads Kaam started.
 * Product rule: only called after the candidate approved this exact message.
 *
 * There is deliberately no HTML body: mail is plain text, so it cannot carry a tracking
 * image or any other remote content.
 */
export interface MailAttachment {
  filename: string;
  contentType: string;
  content: Uint8Array;
}

export interface OutboundMail {
  /** The connected mailbox (the candidate's) to send from: their user id. */
  accountId: number;
  /**
   * The same key always means the same message. An adapter given a key it has already
   * sent must not send again: it returns the ids of the first send.
   */
  idempotencyKey: string;
  /** The candidate's name as it should show on the mail. The address is the mailbox's own. */
  fromName?: string | null;
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  /** Set when replying on an existing thread. */
  threadId?: string;
  /** The Message-ID header of the message being answered, for threading in the reader's mailbox. */
  inReplyTo?: string;
  attachments?: MailAttachment[];
}

export interface SentMail {
  messageId: string;
  threadId: string;
  /** The Message-ID header of what was sent, when the provider gives it. */
  rfcMessageId: string | null;
}

/** A reply on a thread Kaam started. All text is untrusted. */
export interface ThreadReply {
  messageId: string;
  from: string;
  fromName?: string | null;
  receivedAt: Date;
  bodyText: string;
  /** The message said of itself that a machine sent it (an out-of-office, for example). */
  isAutoSubmitted?: boolean;
  /** The mail system said the message could not be delivered. */
  isBounce?: boolean;
}

/** The candidate's mailbox is not connected, so nothing can be sent or read. */
export class MailNotConnectedError extends Error {
  constructor(message = 'The mailbox is not connected.') {
    super(message);
    this.name = 'MailNotConnectedError';
  }
}

export interface MailPort {
  send(mail: OutboundMail): Promise<SentMail>;
  /** Replies on one thread that Kaam started. Never reads any other thread. */
  listThreadReplies(query: {
    accountId: number;
    threadId: string;
    since?: Date;
  }): Promise<ThreadReply[]>;
}
