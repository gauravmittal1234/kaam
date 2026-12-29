import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/**
 * A deleted account. A candidate is found by nobody from the moment it closes (the search reads
 * live accounts only); here the card's settings, the companies they hid from, who looked at them,
 * and every invitation with its talk go too, from the company's screens as well.
 */
registerEraseStep('people', async ({ userId }) => {
  await runForPerson(userId, [
    `DELETE FROM people_invitation_messages WHERE invitation_id IN
       (SELECT id FROM people_invitations WHERE candidate_user_id = $1)`,
    'DELETE FROM people_invitations WHERE candidate_user_id = $1',
    'DELETE FROM people_views WHERE viewer_user_id = $1',
    'DELETE FROM people_views WHERE candidate_user_id = $1',
    'DELETE FROM candidate_blocked_companies WHERE user_id = $1',
    'DELETE FROM candidate_finding WHERE user_id = $1',
  ]);
});
