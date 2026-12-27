import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: the scores and the notes on them. */
registerEraseStep('matching', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM role_matches WHERE user_id = $1',
    'DELETE FROM candidate_match_summaries WHERE user_id = $1',
    'DELETE FROM match_note_usage WHERE user_id = $1',
  ]),
);
