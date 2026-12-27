import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: its connected apps, their tokens, and the log of what they asked. */
registerEraseStep('assistant', ({ userId }) =>
  runForPerson(userId, [
    `DELETE FROM assistant_drafts WHERE oauth_grant_id IN (SELECT id FROM oauth_grants WHERE user_id = $1)
       OR outreach_message_id IN (SELECT id FROM outreach_messages WHERE user_id = $1)`,
    'DELETE FROM assistant_calls WHERE user_id = $1',
    'DELETE FROM oauth_codes WHERE user_id = $1',
    `DELETE FROM oauth_tokens WHERE oauth_grant_id IN (SELECT id FROM oauth_grants WHERE user_id = $1)`,
    'DELETE FROM oauth_grants WHERE user_id = $1',
  ]),
);
