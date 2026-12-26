/**
 * Notices from Rolish to its own users (sign-in codes, reminders).
 * Never used to contact hiring managers or anyone outside Rolish.
 */
export interface Notice {
  channel: 'email' | 'whatsapp';
  to: string;
  subject: string;
  body: string;
}

/**
 * The notice may or may not have gone out: whoever was asked to send it did not answer.
 * Any other error from `send` means that it did not.
 */
export class NoticeInDoubt extends Error {
  override name = 'NoticeInDoubt';
}

export interface NotifyPort {
  send(notice: Notice): Promise<void>;
}
