import { enqueueUnique } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import { noteProblem } from '@/modules/payment-problems';
import { getPorts } from '@/ports/registry';
import { checkPayment, isPaidElsewhere } from './booking';
import { referenceOf } from './money';

/** What reaches us from the payment service: the candidate coming back, and its own notices. */

export const CHECK_PAYMENT_JOB = 'insiders.check_payment';

/** What the session page says after the candidate comes back. */
export const PAYMENT_RESULTS = ['booked', 'returned', 'checking', 'failed', 'cancelled'] as const;
export type PaymentResult = (typeof PAYMENT_RESULTS)[number];

const lookLater = (sessionId: number) => enqueueUnique(CHECK_PAYMENT_JOB, { sessionId });

/** Booked at once when Razorpay's records already show the payment, and looked at again if not. */
export async function finishReturn(
  sessionId: number,
  fields: Record<string, string>,
): Promise<PaymentResult> {
  if (!isPaidElsewhere()) return 'failed';
  const reference = await getPorts().payments.readReturn(fields);
  if (reference !== referenceOf(sessionId)) return 'failed';
  try {
    const outcome = await checkPayment(sessionId);
    if (outcome === 'returned') return 'returned';
    if (outcome !== 'none') return 'booked';
  } catch (error) {
    getLogger().error('payments.check_failed', { sessionId, err: error });
  }
  await lookLater(sessionId);
  return 'checking';
}

/**
 * False when the notice is not signed by the payment service. `others` are the other things paid
 * for through it, by the first word of their reference: each gets the number after it.
 */
export async function acceptPaymentNotice(
  rawBody: string,
  signature: string,
  others: Record<string, (id: number) => Promise<unknown>> = {},
): Promise<boolean> {
  if (!isPaidElsewhere()) return false;
  const notice = await getPorts().payments.readNotice(rawBody, signature);
  if (!notice) return false;
  const { reference } = notice;
  const [about = '', id] = reference?.split(':') ?? [];
  if (notice.kind === 'refund_failed') {
    // The money is owed and is not on its way. A person has to look in the payment dashboard.
    getLogger().error('payments.refund_failed', { reference });
    if (reference) {
      await noteProblem(
        'refund_failed',
        reference,
        'Razorpay took the refund, and then it failed.',
      );
    }
  } else if (about === 'session') {
    await lookLater(Number(id));
  } else {
    await others[about]?.(Number(id));
  }
  return true;
}
