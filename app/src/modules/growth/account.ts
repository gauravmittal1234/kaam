import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/**
 * Account deletion. The rows that only count something stay without the person, so that the weekly
 * numbers hold. Their invite link, and every word written about or by them, goes.
 */
registerEraseStep('growth', async ({ userId }) => {
  await runForPerson(userId, [
    `UPDATE pitch_arrivals SET pitch_id = NULL, updated_at = now()
     WHERE pitch_id IN (SELECT id FROM pitches WHERE user_id = $1)`,
    'UPDATE pitch_arrivals SET user_id = NULL, updated_at = now() WHERE user_id = $1',
    // The link they posted is out in the world: it still leads to the role.
    'UPDATE role_shares SET user_id = NULL, updated_at = now() WHERE user_id = $1',
    `UPDATE role_share_arrivals SET candidate_user_id = NULL, updated_at = now()
     WHERE candidate_user_id = $1`,
    `UPDATE friend_link_visits SET link_id = NULL
     WHERE link_id IN (SELECT id FROM friend_links WHERE user_id = $1)`,
    'DELETE FROM friend_links WHERE user_id = $1',
    'UPDATE friend_joins SET friend_user_id = NULL, updated_at = now() WHERE friend_user_id = $1',
    'UPDATE friend_joins SET inviter_user_id = NULL, updated_at = now() WHERE inviter_user_id = $1',
    'DELETE FROM vouches WHERE candidate_user_id = $1',
    'UPDATE vouches SET author_user_id = NULL, updated_at = now() WHERE author_user_id = $1',
  ]);
});
