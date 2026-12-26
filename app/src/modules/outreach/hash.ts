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

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

/**
 * The fingerprint of one mail exactly as it is handed to the mailbox: who it goes to, the
 * subject, the text, every attachment byte for byte, and the thread it answers on. Stored
 * before the mailbox is called and put in the idempotency key, so a retry can only ever be
 * a retry of this same mail.
 */
export function mailHash(mail: {
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  threadId?: string | undefined;
  inReplyTo?: string | undefined;
  attachments?: { filename: string; contentType: string; content: Uint8Array }[] | undefined;
}): string {
  return sha256(
    JSON.stringify({
      v: 1,
      to: mail.to,
      cc: mail.cc,
      subject: mail.subject,
      body: mail.bodyText,
      threadId: mail.threadId ?? null,
      inReplyTo: mail.inReplyTo ?? null,
      attachments: (mail.attachments ?? []).map((file) => [
        file.filename,
        file.contentType,
        sha256(file.content),
      ]),
    }),
  );
}
