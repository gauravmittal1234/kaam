import { errorResponse, json, readBodyWithin } from '@/lib/http/api';
import { acceptPaymentNotice } from '@/modules/insiders';
import { heardOfPayment } from '@/modules/plans';

const MAX_BYTES = 256 * 1024;

/**
 * Razorpay tells us that something happened to a payment. The signature is over the exact bytes
 * sent, so the body is read as it is. It only books a look at Razorpay's own records.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const bytes = await readBodyWithin(request, {
      maxBytes: MAX_BYTES,
      tooBig: 'That notice is too large.',
    });
    const isOurs = await acceptPaymentNotice(
      new TextDecoder().decode(bytes),
      request.headers.get('x-razorpay-signature') ?? '',
      { pass: (passId) => heardOfPayment(passId) },
    );
    return isOurs ? json({ ok: true }) : json({ error: 'Not signed.' }, 400);
  } catch (error) {
    return errorResponse(error, 'payments.notice_failed');
  }
}
