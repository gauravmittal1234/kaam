/**
 * Mail sent from the candidate's own mailbox, and replies on threads Rolish started.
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
   * Which of that candidate's mailboxes, for adapters that connect one. If another is
   * connected now, the adapter refuses with `MailNotConnectedError`.
   */
  mailboxId?: number | null;
  /**
   * The same key always means the same message. An adapter given a key it has already
   * sent must not send again: it returns the ids of the first send. The caller puts a
   * fingerprint of the mail in the key, so different content never arrives under one key.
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

/** A reply on a thread Rolish started. All text is untrusted. */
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

/**
 * The mailbox is connected and refused this for a reason of its own that Rolish does not
 * know, such as a rule of the person's company. It did not take the message.
 */
export class MailRefusedError extends Error {
  constructor(message = 'The mailbox refused the request.') {
    super(message);
    this.name = 'MailRefusedError';
  }
}

/**
 * The adapter cannot say whether the mailbox took the message: the request may have reached
 * it and the answer was lost. The caller must not treat this as "not sent" and must not send
 * under another key; calling `send` again with the same key is how it finds out.
 */
export class MailDeliveryUnknownError extends Error {
  constructor(message = 'It is not known whether the mailbox took the message.') {
    super(message);
    this.name = 'MailDeliveryUnknownError';
  }
}

/** One email that a job site sent the person. All of it is untrusted. */
export interface SiteMail {
  messageId: string;
  /** The sender's domain, which the mail system itself has checked. */
  senderDomain: string;
  receivedAt: Date;
  bodyText: string;
  /** The HTML as it came. Read it as characters, never draw it. */
  bodyHtml: string;
}

export interface MailPort {
  /**
   * Hand one message to the mailbox. Resolving means the mailbox has it. Throwing
   * `MailDeliveryUnknownError` means it may or may not have it. Throwing anything else
   * means it does not have it: the adapter must be sure of that before it throws.
   */
  send(mail: OutboundMail): Promise<SentMail>;
  /**
   * Look for a message handed over under this key. Null means the mailbox does not show it,
   * and promises that `send` will never hand anything over under this key from now on: only
   * then is it safe to send the same thing again under a new key. Throws when it cannot look.
   */
  lookUp(query: {
    accountId: number;
    mailboxId?: number | null;
    idempotencyKey: string;
  }): Promise<SentMail | null>;
  /** Replies on one thread that Rolish started. Never reads any other thread. */
  listThreadReplies(query: {
    accountId: number;
    mailboxId?: number | null;
    threadId: string;
    since?: Date;
  }): Promise<ThreadReply[]>;
  /**
   * Emails from these domains, the newest first, and from nobody else. It reads outside the
   * threads Rolish started, so it is called only where ALERT_MAIL_ENABLED is on and the person
   * allowed it. An adapter without a real inbox leaves it out.
   */
  listSiteMail?(query: {
    accountId: number;
    domains: readonly string[];
    since: Date;
    limit: number;
  }): Promise<SiteMail[]>;
}
