import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { NoticeInDoubt, type Notice, type NotifyPort } from '@/ports/notify';
import { isNobody, neverLeft } from './reach';

const ENDPOINT = 'https://api.resend.com/emails';
const TRIES = 3;

export interface ResendNotifyOptions {
  apiKey: string;
  /** `Rolish <hello@mail.rolish.in>`. Its domain must be verified at Resend. */
  from: string;
  /** For one try. Default 8 s: a person may be waiting for a sign-in code. */
  timeoutMs?: number;
  /** Before the second try, and twice as long before the third. Default 1 s. */
  retryDelayMs?: number;
  fetch?: typeof fetch;
}

type Outcome = 'sent' | { again: boolean; inDoubt: boolean; why: string };

/**
 * Sends notices by email through Resend (https://resend.com/docs/api-reference/emails/send-email).
 *
 * Every try for one notice carries the same Idempotency-Key, so a retry after a lost answer
 * never sends a second email. Text only: there is nothing in it to track opens or clicks with.
 * Errors carry the status and Resend's own name for the problem: never the notice, the
 * recipient, the key or Resend's message, which can repeat an address.
 */
export class ResendNotify implements NotifyPort {
  private readonly options: Required<ResendNotifyOptions>;

  constructor(options: ResendNotifyOptions) {
    if (!options.apiKey || !options.from) throw new Error('ResendNotify needs a key and a sender.');
    this.options = { timeoutMs: 8_000, retryDelayMs: 1_000, fetch: globalThis.fetch, ...options };
  }

  async send(notice: Notice): Promise<void> {
    if (notice.channel !== 'email') throw new Error('Resend sends email only.');
    if (isNobody(notice.to)) return;
    const key = randomUUID();
    const body = JSON.stringify({
      from: this.options.from,
      to: [notice.to],
      subject: notice.subject.replace(/\s+/g, ' ').trim(),
      text: notice.body,
    });
    // Once one try may have gone through, a later refusal does not say that none did.
    let inDoubt = false;
    for (let tryNumber = 1; ; tryNumber += 1) {
      const outcome = await this.post(key, body);
      if (outcome === 'sent') return;
      inDoubt ||= outcome.inDoubt;
      if (!outcome.again || tryNumber === TRIES) {
        throw inDoubt ? new NoticeInDoubt(outcome.why) : new Error(outcome.why);
      }
      await sleep(this.options.retryDelayMs * tryNumber);
    }
  }

  private async post(key: string, body: string): Promise<Outcome> {
    let response: Response;
    try {
      response = await this.options.fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.options.apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
          // Resend refuses a request without one.
          'User-Agent': 'Rolish/1.0',
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      return neverLeft(error)
        ? { again: true, inDoubt: false, why: 'Resend could not be reached.' }
        : { again: true, inDoubt: true, why: 'Resend did not answer.' };
    }
    if (response.ok) return 'sent';
    const name = await problemName(response);
    const why = `Resend answered with status ${response.status}${name ? ` (${name})` : ''}.`;
    // An earlier try with this key is still being worked on.
    if (name === 'concurrent_idempotent_requests') return { again: true, inDoubt: true, why };
    if (response.status >= 500) return { again: true, inDoubt: true, why };
    // Too many in one second passes; a used-up daily or monthly allowance does not.
    return { again: name === 'rate_limit_exceeded', inDoubt: false, why };
  }
}

/** Resend's name for the problem, such as `daily_quota_exceeded`. Nothing else is read. */
async function problemName(response: Response): Promise<string | undefined> {
  const body: unknown = await response.json().catch(() => undefined);
  const name = typeof body === 'object' && body !== null && 'name' in body ? body.name : undefined;
  return typeof name === 'string' && /^[a-z_]{1,60}$/.test(name) ? name : undefined;
}
