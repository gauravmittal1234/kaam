/**
 * An email of theirs, opened ready to send in their own email. A link carries the words and the
 * addresses. It cannot carry a file.
 */
export interface ComposeEmail {
  to: string;
  cc?: string | null;
  subject: string;
  body: string;
}

/** Gmail stops opening a link at about 8,000 characters. A longer email is copied instead. */
export const LONGEST_LINK = 7_800;

const encode = (text: string) => encodeURIComponent(text.replace(/\r?\n/g, '\r\n'));
const short = (link: string) => (link.length <= LONGEST_LINK ? link : null);

/** Gmail with the email written in it. Null: it is too long for a link. */
export function gmailLink({ to, cc, subject, body }: ComposeEmail): string | null {
  const parts = [
    'view=cm',
    'fs=1',
    `to=${encode(to)}`,
    ...(cc ? [`cc=${encode(cc)}`] : []),
    `su=${encode(subject)}`,
    `body=${encode(body)}`,
  ];
  return short(`https://mail.google.com/mail/?${parts.join('&')}`);
}

/** The same for whichever email app their device opens. */
export function mailtoLink({ to, cc, subject, body }: ComposeEmail): string | null {
  const parts = [
    ...(cc ? [`cc=${encode(cc)}`] : []),
    `subject=${encode(subject)}`,
    `body=${encode(body)}`,
  ];
  return short(`mailto:${encode(to)}?${parts.join('&')}`);
}
