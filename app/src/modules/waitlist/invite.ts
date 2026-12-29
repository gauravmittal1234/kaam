import { createHash } from 'node:crypto';
import { z } from 'zod';
import { getConfig } from '@/lib/config';
import { errors } from '@/lib/errors';
import { INVITE_NOTICE } from './constants';
import { address, isRobot, takeRequest, type Asked, type Caller } from './join';
import type { Notice } from './notice';

/**
 * "Ask for an invite" (/invite): an email address and which side the person is on, and no more.
 * The same list, limits, emails and deletion as the early-access form. Asking lets nobody in.
 */

export const isInviteRequestOn = (): boolean => getConfig().isInviteRequestOn;

/**
 * What the person is told beside the form. Our own plain words, not legal text: see
 * docs/PENDING.md. Each promise here is kept by ./constants.ts and ./links.ts.
 */
export function inviteNotice(): Notice {
  const { waitlist } = getConfig();
  const items: Notice['items'] = [
    [
      'What Rolish keeps',
      'Your email address, whether you are looking for work or hiring, and when you agreed. To stop misuse, also scrambled codes made from your email and network address, for up to 3 days.',
    ],
    [
      'What it is for',
      'To write to you about an invite. There is no newsletter, and nobody else gets the address for their own use. An email service delivers the messages.',
    ],
    [
      'How long',
      'Two days if you do not confirm. After that, until you remove it, or for one year.',
    ],
    [
      'Taking it back',
      `Every email has a link that deletes your address. You can also ask for that link on this page.${
        waitlist.contactEmail ? ` Questions: ${waitlist.contactEmail}.` : ''
      }`,
    ],
  ];
  const agree =
    'I am 18 or older, and Rolish may keep my email address to write to me about an invite.';
  const code = createHash('sha256')
    .update([...items.flat(), agree].join('\n'))
    .digest('hex')
    .slice(0, 12);
  return {
    version: `${INVITE_NOTICE}2026-12-29.${code}`,
    title: 'What happens to your address',
    items,
    agree,
  };
}

const schema = z.object({
  as: z.enum(['candidate', 'hiring'], 'Choose whether you are looking for work or hiring.'),
  email: address,
  agree: z.literal('yes', 'Tick the box so that we may write to you.'),
  notice: z.string(),
});

export async function askForInvite(input: object, caller: Caller): Promise<Asked> {
  if (!isInviteRequestOn()) {
    throw errors.forbidden('Rolish is not taking requests today. Nothing you typed was kept.');
  }
  if (isRobot(input)) return { asked: true };
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the form and try again.');
  }
  const { version } = inviteNotice();
  if (parsed.data.notice !== version) {
    throw errors.validation('This page is out of date. Reload it and try again.');
  }
  return takeRequest(
    {
      email: parsed.data.email,
      kind: parsed.data.as,
      name: '',
      wanted: null,
      noticeVersion: version,
    },
    caller,
  );
}
