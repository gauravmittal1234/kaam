import { AppError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { sqlPool } from '@/lib/db/tx';
import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { cancelAsCandidate } from './index';

/** Tell the hiring team that what was coming is off, while there is still something to open. */
registerEraseStep('interviews', async ({ userId, now }) => {
  const { rows } = await sqlPool().query<{ id: number; roleTitle: string }>(
    `SELECT i.id, r.title AS "roleTitle" FROM interviews i
     JOIN applications a ON a.id = i.application_id JOIN roles r ON r.id = a.role_id
     WHERE i.candidate_user_id = $1 AND i.source = 'rolish'
       AND i.status IN ('proposed', 'booked', 'change_asked')
       AND (i.starts_at IS NULL OR i.starts_at > $2)`,
    [userId, now],
  );
  for (const { id, roleTitle } of rows) {
    try {
      await cancelAsCandidate(userId, id, { now, leavingRole: roleTitle });
    } catch (error) {
      // Rolish's own "no" (its company is on hold, say) does not keep the record alive.
      // Anything else is a fault: the step fails and runs again, so the team is still told.
      if (!(error instanceof AppError)) throw error;
      getLogger().warn('account.interview_not_cancelled', { interviewId: id, err: error });
    }
  }
});

registerEraseStep('interview-rows', ({ userId }) =>
  runForPerson(userId, [
    `DELETE FROM interview_slots WHERE interview_id IN
       (SELECT id FROM interviews WHERE candidate_user_id = $1)`,
    'DELETE FROM interviews WHERE candidate_user_id = $1',
  ]),
);
