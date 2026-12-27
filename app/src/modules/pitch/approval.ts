import { createHash } from 'node:crypto';
import type { ContactItem } from '@/modules/resumes';
import type { DocKind, RecipientType, SizeTier } from './schema';

/**
 * What an approval covers, and its fingerprint. The candidate approves exact content:
 * the subject, the body, each attachment, who it goes to and in what order. The hash of
 * all that is stored with the approval; anything that would change it voids the approval.
 */

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

export interface ApprovalRecipient {
  type: RecipientType;
  fullName: string | null;
  email: string;
}

export interface ApprovalContent {
  subject: string;
  body: string;
  attachments: { kind: Exclude<DocKind, 'email'>; title: string | null; body: string }[];
  /** How the resume says the candidate can be reached. */
  resumeContact: ContactItem[];
  /** The saved voice intro that goes with the pitch, or null when it is left out. */
  voiceIntroId: number | null;
  sizeTier: SizeTier;
  to: ApprovalRecipient;
  cc: ApprovalRecipient | null;
  followUps: (ApprovalRecipient & { afterDays: number })[];
}

const person = (recipient: ApprovalRecipient) => [
  recipient.type,
  recipient.fullName,
  recipient.email,
];

/** A stable fingerprint of exactly what was approved. */
export function approvalHash(content: ApprovalContent): string {
  return sha256(
    JSON.stringify({
      v: 1,
      subject: content.subject,
      body: content.body,
      attachments: content.attachments.map((file) => [file.kind, file.title, sha256(file.body)]),
      // Left out when there is none, so an approval from before this line still stands.
      ...(content.resumeContact.length > 0
        ? { contact: content.resumeContact.map((item) => [item.kind, item.text]) }
        : {}),
      voiceIntroId: content.voiceIntroId,
      sizeTier: content.sizeTier,
      to: person(content.to),
      cc: content.cc ? person(content.cc) : null,
      followUps: content.followUps.map((item) => [...person(item), item.afterDays]),
    }),
  );
}
