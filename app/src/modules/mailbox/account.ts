import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: the connection itself. Outreach has already ended it at Google. */
registerEraseStep('mailbox', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM mailbox_connect_attempts WHERE user_id = $1',
    'DELETE FROM mailboxes WHERE user_id = $1',
    'DELETE FROM mail_send_attempts WHERE user_id = $1',
    'DELETE FROM dev_mailbox_messages WHERE account_user_id = $1',
  ]),
);
