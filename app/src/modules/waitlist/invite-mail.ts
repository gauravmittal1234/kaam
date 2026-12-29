/** The emails to someone who asked for an invite. Subject first, then the paragraphs. */
export function inviteWords(
  about: 'confirm' | 'join' | 'open' | 'leave',
  to: {
    appName: string;
    confirmLink: string;
    leaveLink: string;
    signInLink: string;
    contact: string | null;
  },
): [string, ...string[]] {
  const end = to.contact ? [`Questions about your details: ${to.contact}.`] : [];
  switch (about) {
    case 'confirm':
      return [
        `Confirm that you asked for a ${to.appName} invite`,
        `Someone, we hope you, asked for an invite to ${to.appName} with this address. To confirm it, open this page and press the button. The link works for 2 days:`,
        to.confirmLink,
        'If it was not you, do nothing: the request is deleted in 2 days. To delete it now:',
        to.leaveLink,
        ...end,
      ];
    case 'join':
      return [
        `You already asked for a ${to.appName} invite`,
        `Someone, perhaps you, asked for an invite to ${to.appName} with this address. Your request is already with us, and nothing was changed.`,
        'To take it back and delete your address, open this page and press the button:',
        to.leaveLink,
        ...end,
      ];
    case 'open':
      return [
        `Your ${to.appName} invite`,
        `You asked for an invite to ${to.appName}, and there is a place for you. Open this page and sign in with this email address. There is no password: we send you a code.`,
        to.signInLink,
        'We will not remind you. If you no longer want the place, open this page and press the button to delete your address:',
        to.leaveLink,
        ...end,
      ];
    case 'leave':
      return [
        `Take back your ${to.appName} invite request`,
        `Someone, we hope you, asked us to delete this address from the invite requests of ${to.appName}. To do it, open this page and press the button:`,
        to.leaveLink,
        'If it was not you, do nothing.',
        ...end,
      ];
  }
}
