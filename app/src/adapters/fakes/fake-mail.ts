import type { MailPort, OutboundMail, SentMail, ThreadReply } from '@/ports/mail';

/** Keeps sent mail in memory. Nothing leaves the process. */
export class FakeMail implements MailPort {
  readonly sent: (OutboundMail & SentMail)[] = [];
  private readonly replies = new Map<string, ThreadReply[]>();
  private readonly byKey = new Map<string, SentMail>();
  private readonly failures: Error[] = [];
  private counter = 0;

  /** Test tool: make the next send fail with this error. */
  failNextSend(error: Error): void {
    this.failures.push(error);
  }

  async send(mail: OutboundMail): Promise<SentMail> {
    const failure = this.failures.shift();
    if (failure) throw failure;
    const key = mail.idempotencyKey as string | undefined;
    const earlier = key ? this.byKey.get(key) : undefined;
    if (earlier) return earlier;
    this.counter += 1;
    const ids: SentMail = {
      messageId: `fake-msg-${this.counter}`,
      threadId: mail.threadId ?? `fake-thread-${this.counter}`,
      rfcMessageId: `<fake-${this.counter}@fake.rolish.invalid>`,
    };
    if (key) this.byKey.set(key, ids);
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
    reply: Partial<Omit<ThreadReply, 'messageId'>> & { from: string; bodyText: string },
  ): void {
    this.counter += 1;
    const list = this.replies.get(threadId) ?? [];
    list.push({
      ...reply,
      messageId: `fake-msg-${this.counter}`,
      receivedAt: reply.receivedAt ?? new Date(),
    });
    this.replies.set(threadId, list);
  }
}
