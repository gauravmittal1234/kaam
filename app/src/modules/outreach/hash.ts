import { createHash } from 'node:crypto';
import type { MessageKind } from './schema';

/**
 * The fingerprint of one follow-up or reply as the candidate approved it: the subject, the
 * text and who it goes to. It is worked out again from the stored row just before sending;
 * a row that no longer matches is not sent.
 */
export function messageHash(message: {
  pitchId: number;
  kind: MessageKind;
  step: number | null;
  subject: string | null;
  body: string | null;
  toEmail: string;
  ccEmail: string | null;
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        v: 1,
        pitchId: message.pitchId,
        kind: message.kind,
        step: message.step,
        subject: message.subject,
        body: message.body,
        to: message.toEmail,
        cc: message.ccEmail,
      }),
      'utf8',
    )
    .digest('hex');
}
