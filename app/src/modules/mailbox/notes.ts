import type { MailboxNote } from './types';

const REMOVE_THERE = 'remove Rolish at myaccount.google.com/connections';

/**
 * What the mailbox card says about how a visit to Google ended. "Nothing was connected" is
 * about Rolish. Where Google may still list Rolish, it says so and where to end that.
 */
export const NOTE_TEXT: Record<MailboxNote, string> = {
  connected: 'Your Gmail is connected.',
  cancelled: 'You cancelled at Google, so nothing was connected.',
  missing_send:
    'Google says the box for sending email was not ticked, so nothing new was connected. Connect again and tick both boxes.',
  missing_send_kept: `Google says the box for sending email was not ticked, so nothing was connected here. The permission you did tick could not be given back to Google. Connect again and tick both boxes, or ${REMOVE_THERE}.`,
  // Google does not say whose mailbox this is, and giving it back could end a connection in use.
  missing_read: `Google says the box for reading email was not ticked, so nothing new was connected. Without it Rolish cannot show replies or stop follow-ups when someone answers. Connect again and tick both boxes. If you would rather not, ${REMOVE_THERE}: Google may still list it as allowed to send.`,
  missing_both:
    'Google says neither box was ticked, so nothing was connected. Connect again and tick both boxes: sending email, and reading email.',
  expired:
    'That visit to Google could not be used. It may have taken more than ten minutes, or been opened in another browser. Nothing was connected. Connect again from here.',
  other_address:
    'You chose a different Google account from the one that is connected. Nothing was changed. To switch, disconnect the current one first.',
  other_address_kept: `You chose a different Google account from the one that is connected. Nothing was changed here, but the access that account gave could not be given back to Google. To end it, open that account and ${REMOVE_THERE}.`,
  in_use:
    'That Gmail address is already connected to another Rolish account. Disconnect it there first, or choose another Google account.',
  setup:
    'Gmail cannot be connected right now because of a problem in how Rolish is set up with Google. It is not something you did. Nothing was connected. ' +
    `Google may still list Rolish: to take that back, ${REMOVE_THERE}.`,
  error: `Google did not complete the connection. Nothing was connected here. Try again in a minute. If you would rather not, ${REMOVE_THERE}: Google may still list it.`,
  disconnected:
    'Your Gmail is disconnected. The reply text Rolish read from it is deleted, and Google has ended the access.',
  not_told:
    'Your Gmail is disconnected here, and the reply text Rolish read from it is deleted. But Google could not be reached to end the access on its side. ' +
    `To do it yourself, ${REMOVE_THERE}.`,
};
