import { NoticeInDoubt, type Notice, type NotifyPort } from '@/ports/notify';
import { isNobody, neverLeft } from './reach';

export interface WebhookNotifyOptions {
  url: string;
  /** Sent as `Authorization: Bearer …` so the receiver can tell the notice is ours. */
  secret: string;
  /** Default 10 s. */
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/**
 * Hands each notice to a relay over HTTPS, which delivers it (an email service's
 * inbound hook, or a small function of our own in front of one).
 *
 * Request: `POST <url>` with JSON `{ channel, to, subject, body }`.
 * Any 2xx answer means accepted, any other that it was not. No answer: `NoticeInDoubt`. Redirects are refused, so a notice (which can hold a
 * sign-in code) and the secret only ever go to the configured address.
 * Errors carry the status only: never the notice, the recipient or the relay's reply.
 */
export class WebhookNotify implements NotifyPort {
  private readonly options: Required<WebhookNotifyOptions>;

  constructor(options: WebhookNotifyOptions) {
    if (!options.url || !options.secret) throw new Error('WebhookNotify needs a URL and a secret.');
    this.options = { timeoutMs: 10_000, fetch: globalThis.fetch, ...options };
  }

  async send(notice: Notice): Promise<void> {
    if (isNobody(notice.to)) return;
    const { url, secret, timeoutMs } = this.options;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await this.options.fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: notice.channel,
          to: notice.to,
          subject: notice.subject,
          body: notice.body,
        }),
        redirect: 'error',
        signal: controller.signal,
      });
    } catch (error) {
      if (neverLeft(error)) {
        throw new Error('The notice relay could not be reached.');
      }
      throw new NoticeInDoubt('The notice relay did not answer.');
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      throw new Error(`The notice relay answered with status ${response.status}.`);
    }
  }
}
