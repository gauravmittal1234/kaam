import type { MailPort, OutboundMail, SentMail, ThreadReply } from '@/ports/mail';

/** Keeps sent mail in memory. Nothing leaves the process. */
export class FakeMail implements MailPort {
  readonly sent: (OutboundMail & SentMail)[] = [];
  private readonly replies = new Map<string, ThreadReply[]>();
  private counter = 0;

  async send(mail: OutboundMail): Promise<SentMail> {
    this.counter += 1;
    const ids = {
      messageId: `fake-msg-${this.counter}`,
      threadId: mail.threadId ?? `fake-thread-${this.counter}`,
    };
    this.sent.push({ ...mail, ...ids });
    return ids;
  }

  async listThreadReplies(query: {
    accountId: number;
    threadId: string;
    since?: Date;
  }): Promise<ThreadReply[]> {
    const since = query.since;
    const all = this.replies.get(query.threadId) ?? [];
    return since ? all.filter((reply) => reply.receivedAt > since) : all;
  }

  /** Test tool: pretend the other side replied. */
  simulateReply(
    threadId: string,
    reply: { from: string; bodyText: string; receivedAt?: Date },
  ): void {
    this.counter += 1;
    const list = this.replies.get(threadId) ?? [];
    list.push({
      messageId: `fake-msg-${this.counter}`,
      from: reply.from,
      bodyText: reply.bodyText,
      receivedAt: reply.receivedAt ?? new Date(),
    });
    this.replies.set(threadId, list);
  }
}
