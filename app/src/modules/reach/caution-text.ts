export type CautionKind = 'money' | 'identity' | 'chat' | 'personal_mail';
export interface Caution {
  kind: CautionKind;
  /** The posting's own words. */
  quote: string;
}

/** What to say about each. The quote stands beside it. */
export const CAUTION_TEXT: Record<CautionKind, { title: string; text: string }> = {
  money: {
    title: 'It asks for money',
    text: 'A real employer does not ask you to pay to apply, train or join. Do not pay.',
  },
  identity: {
    title: 'It asks for ID or bank details',
    text: 'Share these only after a written offer, and never a one-time password.',
  },
  chat: {
    title: 'It moves you to a chat',
    text: 'Many fake jobs do this. Find the company’s own website and check the job is there.',
  },
  personal_mail: {
    title: 'It uses a personal email address',
    text: 'A company usually writes from its own domain. Check who this is before you share anything.',
  },
};
