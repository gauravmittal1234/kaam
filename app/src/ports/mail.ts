/**
 * Mail sent from the candidate's own mailbox, and replies on threads Kaam started.
 * Product rule: only called after the candidate approved this exact message.
 */
export interface OutboundMail {
  /** The connected mailbox (the candidate's) to send from. */
  accountId: number;
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  /** Set when replying on an existing thread. */
  threadId?: string;
  attachments?: { filename: string; contentType: string; storageKey: string }[];
}

export interface SentMail {
  messageId: string;
  threadId: string;
}

/** A reply on a thread Kaam started. All text is untrusted. */
export interface ThreadReply {
  messageId: string;
  from: string;
  receivedAt: Date;
  bodyText: string;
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
