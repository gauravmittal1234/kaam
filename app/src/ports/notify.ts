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

export interface NotifyPort {
  send(notice: Notice): Promise<void>;
}
