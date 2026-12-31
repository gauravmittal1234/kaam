import {
  MailDeliveryUnknownError,
  type MailPort,
  type OutboundMail,
  type SentMail,
  type SiteMail,
  type ThreadReply,
} from '@/ports/mail';

/** Keeps sent mail in memory. Nothing leaves the process. */
export class FakeMail implements MailPort {
  readonly sent: (OutboundMail & SentMail)[] = [];
  private readonly replies = new Map<string, ThreadReply[]>();
  private readonly byKey = new Map<string, SentMail>();
  private readonly failures: Error[] = [];
  /** Keys looked up and not found: nothing may go under them any more. */
  private readonly closed = new Set<string>();
  private counter = 0;
  private readonly inbox = new Map<number, SiteMail[]>();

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
    if (key && this.closed.has(key)) throw new MailDeliveryUnknownError();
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

  async lookUp(query: { accountId: number; idempotencyKey: string }): Promise<SentMail | null> {
    const found = this.byKey.get(query.idempotencyKey);
    if (!found) this.closed.add(query.idempotencyKey);
    return found ?? null;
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

  async listSiteMail(query: {
    accountId: number;
    domains: readonly string[];
    since: Date;
    limit: number;
  }): Promise<SiteMail[]> {
    return (this.inbox.get(query.accountId) ?? [])
      .filter(
        ({ senderDomain, receivedAt }) =>
          receivedAt >= query.since &&
          query.domains.some((one) => senderDomain === one || senderDomain.endsWith(`.${one}`)),
      )
      .slice(0, query.limit);
  }

  /** Test tool: an email that a job site sent this person. */
  putSiteMail(accountId: number, mail: SiteMail): void {
    this.inbox.set(accountId, [mail, ...(this.inbox.get(accountId) ?? [])]);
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
