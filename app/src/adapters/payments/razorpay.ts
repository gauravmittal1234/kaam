import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { first } from '@/lib/db/tx';
import type { Logger } from '@/lib/logger';
import type {
  Charge,
  ChargeRequest,
  NeedsBuyer,
  PaymentNotice,
  PaymentsPort,
  RefundRequest,
} from '@/ports/payments';

const API = 'https://api.razorpay.com/v1/';
/** Razorpay's own page. The buyer's browser posts to it, so no script of theirs runs in ours. */
export const RAZORPAY_CHECKOUT = `${API}checkout/embedded`;

export interface RazorpayOptions {
  keyId: string;
  keySecret: string;
  /** Signs what Razorpay sends to our notice address. Without it every notice is refused. */
  webhookSecret?: string | undefined;
  /** The name on the payment page. */
  merchantName: string;
  logger: Logger;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export const isRazorpayLive = (keyId: string): boolean => !keyId.startsWith('rzp_test_');

const idOf = (kind: string) => z.string().regex(new RegExp(`^${kind}_[A-Za-z0-9]{6,40}$`));

const orderSchema = z.object({
  id: idOf('order'),
  amount: z.number().int(),
  currency: z.string(),
  receipt: z.string().nullish(),
});
const paymentSchema = z.object({
  id: idOf('pay'),
  order_id: z.string().nullish(),
  amount: z.number().int(),
  currency: z.string(),
  status: z.enum(['created', 'authorized', 'captured', 'refunded', 'failed']),
});
type Payment = z.output<typeof paymentSchema>;
const refundSchema = z.object({
  amount: z.number().int(),
  status: z.enum(['pending', 'processed', 'failed']).catch('pending'),
  // Razorpay sends an empty list where there are no notes.
  notes: z.record(z.string(), z.unknown()).catch({}),
});
const balanceSchema = z.object({ balance: z.number() });
const listOf = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item) });

const noticeSchema = z.object({
  event: z.string(),
  payload: z.object({
    payment: z.object({ entity: z.object({ order_id: z.string().nullish() }) }).optional(),
    order: z.object({ entity: z.object({ id: z.string() }) }).optional(),
  }),
});

interface OrderRow {
  receipt: string;
  orderId: string | null;
  amount: number;
}

/** Razorpay's answer was no, or there was none. The message has its status and code only. */
export class RazorpayError extends Error {
  constructor(what: string, why: string) {
    super(`Razorpay could not ${what}: ${why}.`);
    this.name = 'RazorpayError';
  }
}

/**
 * Takes payments through Razorpay (https://razorpay.com/docs/api/).
 *
 * One order for each reference, and Razorpay takes at most one payment for an order, so nobody
 * pays twice for the same thing. Whether something was paid is only ever read from Razorpay's
 * API: what a browser or a notice says is a reason to look, never proof.
 */
export class RazorpayPayments implements PaymentsPort {
  private readonly options: RazorpayOptions & { timeoutMs: number; fetch: typeof fetch };
  private readonly isLive: boolean;

  constructor(options: RazorpayOptions) {
    if (!options.keyId || !options.keySecret) throw new Error('RazorpayPayments needs its keys.');
    this.options = { timeoutMs: 15_000, fetch: globalThis.fetch, ...options };
    this.isLive = isRazorpayLive(options.keyId);
  }

  async charge(request: ChargeRequest): Promise<Charge | NeedsBuyer> {
    if (!Number.isInteger(request.amountMinor) || request.amountMinor < 100) {
      throw new Error('Razorpay takes whole paise, and at least 100 of them.');
    }
    const { row, isNew } = await this.orderFor(request);
    if (row.amount !== request.amountMinor) {
      throw new Error('That reference was already charged for another amount.');
    }
    if (row.orderId) {
      const paid = await this.paidFor(row.orderId, row.amount);
      if (paid) return paid;
    }
    const orderId = row.orderId ?? (await this.openOrder(request, row, isNew));
    return {
      status: 'needs_buyer',
      checkout: {
        action: RAZORPAY_CHECKOUT,
        fields: {
          key_id: this.options.keyId,
          order_id: orderId,
          amount: String(row.amount),
          currency: request.currency,
          name: this.options.merchantName,
          description: request.description,
          callback_url: request.returnUrl,
          cancel_url: request.cancelUrl,
        },
      },
    };
  }

  async findCharge(reference: string): Promise<Charge | null> {
    const row = await this.load(reference);
    // Without an order id the buyer was never sent to pay.
    return row?.orderId ? this.paidFor(row.orderId, row.amount) : null;
  }

  async refund(request: RefundRequest): Promise<void> {
    const path = `payments/${encodeURIComponent(request.chargeId)}`;
    const { items } = await this.call(
      'list refunds',
      'GET',
      `${path}/refunds?count=100`,
      listOf(refundSchema),
    );
    const ours = items.filter((refund) => refund.notes.reference === request.reference);
    if (ours.some((refund) => refund.status !== 'failed')) return;
    const giveBack = this.call(
      'refund a payment',
      'POST',
      `${path}/refund`,
      refundSchema,
      { amount: request.amountMinor, notes: { reference: request.reference } },
      // The same try has the same key. Only a refund that Razorpay itself failed gets a new one.
      {
        'X-Refund-Idempotency': `${request.chargeId}_${request.reference}_${ours.length}`.replace(
          /[^A-Za-z0-9_-]/g,
          '_',
        ),
      },
    );
    await giveBack.catch(async (error: unknown) => {
      // Razorpay takes refunds out of our balance there, which its fees make smaller than the
      // payments, and answers only "invalid request sent" when that is too little.
      const held = await this.call('read the balance', 'GET', 'balance', balanceSchema).catch(
        () => null,
      );
      if (held === null || held.balance >= request.amountMinor) throw error;
      throw new RazorpayError(
        'refund a payment',
        'the Razorpay balance is too low, so money has to be added in its dashboard',
      );
    });
  }

  async readReturn(fields: Record<string, string>): Promise<string | null> {
    const orderId = fields.razorpay_order_id ?? '';
    const paymentId = fields.razorpay_payment_id ?? '';
    const signature = fields.razorpay_signature ?? '';
    if (!orderId || !paymentId) return null;
    if (!isSignedWith(this.options.keySecret, `${orderId}|${paymentId}`, signature)) return null;
    return this.referenceOfOrder(orderId);
  }

  async readNotice(rawBody: string, signature: string): Promise<PaymentNotice | null> {
    const { webhookSecret, logger } = this.options;
    if (!webhookSecret || !isSignedWith(webhookSecret, rawBody, signature)) return null;
    const parsed = noticeSchema.safeParse(parseJson(rawBody));
    if (!parsed.success) {
      logger.warn('razorpay.notice_not_understood', {});
      return { reference: null, kind: 'payment' };
    }
    const { event, payload } = parsed.data;
    const orderId = payload.order?.entity.id ?? payload.payment?.entity.order_id;
    return {
      reference: orderId ? await this.referenceOfOrder(orderId) : null,
      kind: event === 'refund.failed' ? 'refund_failed' : 'payment',
    };
  }

  // --- orders ---------------------------------------------------------------------------

  private async orderFor(request: ChargeRequest): Promise<{ row: OrderRow; isNew: boolean }> {
    const { rowCount } = await getPool().query(
      `INSERT INTO payment_orders (provider, is_live, reference, amount_paise, receipt)
       VALUES ('razorpay', $1, $2, $3, $4) ON CONFLICT (provider, is_live, reference) DO NOTHING`,
      [
        this.isLive,
        request.reference,
        request.amountMinor,
        `rolish_${randomUUID().replaceAll('-', '')}`,
      ],
    );
    const row = await this.load(request.reference);
    if (!row) throw new Error('The order was not kept.');
    return { row, isNew: rowCount === 1 };
  }

  /** Ask Razorpay for the order, or find the one an earlier try left there. */
  private async openOrder(request: ChargeRequest, row: OrderRow, isNew: boolean): Promise<string> {
    const earlier = isNew ? undefined : await this.orderByReceipt(row);
    const order =
      earlier ??
      (await this.call('open an order', 'POST', 'orders', orderSchema, {
        amount: row.amount,
        currency: request.currency,
        receipt: row.receipt,
        notes: { reference: request.reference },
      }));
    if (order.amount !== row.amount || order.currency !== request.currency) {
      throw new RazorpayError('open an order', 'its amount is not the one asked for');
    }
    // Two presses at once may open two orders. The first one kept is the one both pay.
    await getPool().query(
      `UPDATE payment_orders SET order_id = $2, updated_at = now()
       WHERE receipt = $1 AND order_id IS NULL`,
      [row.receipt, order.id],
    );
    const kept = await this.load(request.reference);
    if (!kept?.orderId) throw new Error('The order was not kept.');
    return kept.orderId;
  }

  private async orderByReceipt(row: OrderRow) {
    const { items } = await this.call(
      'look for an order',
      'GET',
      `orders?receipt=${encodeURIComponent(row.receipt)}`,
      listOf(orderSchema),
    );
    return items.find((order) => order.receipt === row.receipt);
  }

  private async load(reference: string): Promise<OrderRow | null> {
    return first(
      await getPool().query<OrderRow>(
        `SELECT receipt, order_id AS "orderId", amount_paise AS amount FROM payment_orders
         WHERE provider = 'razorpay' AND is_live = $1 AND reference = $2`,
        [this.isLive, reference],
      ),
    );
  }

  private async referenceOfOrder(orderId: string): Promise<string | null> {
    const row = first(
      await getPool().query<{ reference: string }>(
        `SELECT reference FROM payment_orders
         WHERE provider = 'razorpay' AND is_live = $1 AND order_id = $2`,
        [this.isLive, orderId],
      ),
    );
    return row?.reference ?? null;
  }

  // --- payments -------------------------------------------------------------------------

  /** The payment that settled an order, if there is one. */
  private async paidFor(orderId: string, amount: number): Promise<Charge | null> {
    const { items } = await this.call(
      'list payments',
      'GET',
      `orders/${encodeURIComponent(orderId)}/payments`,
      listOf(paymentSchema),
    );
    const right = items.filter(
      (payment) =>
        payment.order_id === orderId && payment.amount === amount && payment.currency === 'INR',
    );
    const captured = right.find((payment) => payment.status === 'captured');
    if (captured) return { chargeId: captured.id, status: 'succeeded' };
    // The bank said yes and the money is only set aside. Left alone it goes back after days.
    const waiting = right.find((payment) => payment.status === 'authorized');
    return waiting ? this.capture(waiting) : null;
  }

  private async capture(payment: Payment): Promise<Charge> {
    const taken = await this.call(
      'capture a payment',
      'POST',
      `payments/${encodeURIComponent(payment.id)}/capture`,
      paymentSchema,
      { amount: payment.amount, currency: payment.currency },
    );
    if (taken.status !== 'captured') {
      throw new RazorpayError('capture a payment', `it is "${taken.status}"`);
    }
    return { chargeId: taken.id, status: 'succeeded' };
  }

  private async call<T extends z.ZodType>(
    what: string,
    method: 'GET' | 'POST',
    path: string,
    schema: T,
    body?: Record<string, unknown>,
    headers: Record<string, string> = {},
  ): Promise<z.output<T>> {
    const { keyId, keySecret, timeoutMs } = this.options;
    let response: Response;
    try {
      response = await this.options.fetch(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new RazorpayError(what, 'it did not answer');
    }
    const answer = parseJson(await response.text().catch(() => ''));
    if (!response.ok) {
      const problem = z
        .object({ error: z.object({ code: z.string().regex(/^[A-Z_]{1,60}$/) }) })
        .safeParse(answer);
      const code = problem.success ? ` (${problem.data.error.code})` : '';
      throw new RazorpayError(what, `status ${response.status}${code}`);
    }
    const parsed = schema.safeParse(answer);
    if (!parsed.success) throw new RazorpayError(what, 'its answer was not understood');
    return parsed.data;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isSignedWith(secret: string, text: string, signature: string): boolean {
  const right = createHmac('sha256', secret).update(text).digest();
  const given = /^[0-9a-f]{64}$/i.test(signature) ? Buffer.from(signature, 'hex') : null;
  return given !== null && timingSafeEqual(right, given);
}
