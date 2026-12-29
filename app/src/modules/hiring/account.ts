import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { endCheckOfClosedAccount } from './verify';

const THEIRS = '(SELECT id FROM applications WHERE candidate_user_id = $1)';

/**
 * A deleted account. A candidate's applications go from the company's screens as well, with
 * what the team wrote about them. A hiring person's roles, notes and messages belong to their
 * company and stay, without the name.
 */
registerEraseStep('hiring', async ({ userId, now }) => {
  await endCheckOfClosedAccount(userId, now);
  await runForPerson(userId, [
    `DELETE FROM application_notices WHERE application_id IN ${THEIRS}`,
    `DELETE FROM application_events WHERE application_id IN ${THEIRS}`,
    `DELETE FROM application_messages WHERE application_id IN ${THEIRS}`,
    `DELETE FROM application_notes WHERE application_id IN ${THEIRS}`,
    `DELETE FROM application_answers WHERE application_id IN ${THEIRS}`,
    `DELETE FROM application_scores WHERE scorecard_id IN
       (SELECT id FROM application_scorecards WHERE application_id IN ${THEIRS})`,
    `DELETE FROM application_scorecards WHERE application_id IN ${THEIRS}`,
    'DELETE FROM applications WHERE candidate_user_id = $1',
    'DELETE FROM work_email_codes WHERE user_id = $1',
    'DELETE FROM hiring_decision_notices WHERE user_id = $1',
    'DELETE FROM held_companies WHERE user_id = $1',
    'DELETE FROM hiring_alerts WHERE user_id = $1',
    'DELETE FROM hiring_profiles WHERE user_id = $1',
  ]);
});
