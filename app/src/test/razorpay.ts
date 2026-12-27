import { createHmac } from 'node:crypto';

interface Body {
  amount: number;
  currency: string;
  receipt: string;
  notes: object;
}
const EMPTY: Body = { amount: 0, currency: '', receipt: '', notes: {} };

interface FakePayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
}

/**
 * Razorpay's API as its documents describe it, in memory: orders, payments, captures, refunds.
 * `lose` drops the answer to the next request of that kind after doing the work.
 */
export class FakeRazorpay {
  readonly orders: { id: string; amount: number; currency: string; receipt: string }[] = [];
  readonly payments: FakePayment[] = [];
  readonly refunds: { payment: string; amount: number; status: string; notes: object }[] = [];
  readonly keys: string[] = [];
  readonly requests: string[] = [];
  lose: string | null = null;
  /** What Razorpay holds for us, in paise. Refunds come out of it. */
  balance = 10_000_000;
  private count = 0;

  /** The buyer pays on Razorpay's page. */
  pay(orderId: string, status = 'captured', change: Partial<FakePayment> = {}): FakePayment {
    const order = this.orders.find((item) => item.id === orderId);
    if (!order) throw new Error('No such order.');
    const { amount, currency } = order;
    const payment = {
      id: this.newId('pay'),
      order_id: orderId,
      amount,
      currency,
      status,
      ...change,
    };
    this.payments.push(payment);
    return payment;
  }

  /** What the browser brings back after a payment. */
  signedReturn(payment: FakePayment, secret: string): Record<string, string> {
    return {
      razorpay_payment_id: payment.id,
      razorpay_order_id: payment.order_id,
      razorpay_signature: sign(`${payment.order_id}|${payment.id}`, secret),
    };
  }

  readonly fetch: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const path = url.pathname.replace('/v1/', '');
    const kind = `${init.method} ${path.replace(/(order|pay)_\w+/, ':id')}`;
    this.requests.push(kind);
    const answer = this.answer(kind, path, url, init);
    if (this.lose === kind) {
      this.lose = null;
      throw new TypeError('connection lost');
    }
    return answer;
  };

  private answer(kind: string, path: string, url: URL, init: RequestInit): Response {
    const body = init.body ? (JSON.parse(String(init.body)) as Body) : EMPTY;
    const id = path.split('/')[1] ?? '';
    const payment = this.payments.find((item) => item.id === id);
    switch (kind) {
      case 'POST orders': {
        const { amount, currency, receipt } = body;
        const order = { id: this.newId('order'), amount, currency, receipt };
        this.orders.push(order);
        return Response.json(order);
      }
      case 'GET orders':
        return list(this.orders.filter((o) => o.receipt === url.searchParams.get('receipt')));
      case 'GET orders/:id/payments':
        return list(this.payments.filter((item) => item.order_id === id));
      case 'POST payments/:id/capture':
        if (payment?.status !== 'authorized') return refuse();
        payment.status = 'captured';
        return Response.json(payment);
      case 'GET payments/:id/refunds':
        return list(this.refunds.filter((refund) => refund.payment === id));
      case 'POST payments/:id/refund': {
        this.keys.push(new Headers(init.headers).get('X-Refund-Idempotency') ?? '');
        const { amount, notes } = body;
        const given = this.refunds
          .filter((refund) => refund.payment === id && refund.status !== 'failed')
          .reduce((sum, refund) => sum + refund.amount, 0);
        if (!payment || given + amount > payment.amount || amount > this.balance) return refuse();
        this.balance -= amount;
        const refund = { payment: id, amount, status: 'processed', notes };
        this.refunds.push(refund);
        return Response.json(refund);
      }
      case 'GET balance':
        return Response.json({ balance: this.balance });
      default:
        return refuse(404);
    }
  }

  private newId(kind: string): string {
    this.count += 1;
    return `${kind}_Test${String(this.count).padStart(10, '0')}`;
  }
}

export const sign = (text: string, secret: string): string =>
  createHmac('sha256', secret).update(text).digest('hex');

const list = (items: unknown[]) =>
  Response.json({ entity: 'collection', count: items.length, items });
const refuse = (status = 400) =>
  Response.json(
    { error: { code: 'BAD_REQUEST_ERROR', description: 'Not possible, card 4111' } },
    { status },
  );
