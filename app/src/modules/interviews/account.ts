import { getLogger } from '@/lib/logger';
import { sqlPool } from '@/lib/db/tx';
import { registerEraseStep, runForPerson } from '@/modules/account-deletion';
import { cancelAsCandidate } from './index';

/** Tell the hiring team that what was coming is off, while there is still something to open. */
registerEraseStep('interviews', async ({ userId, now }) => {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT id FROM interviews WHERE candidate_user_id = $1 AND source = 'rolish'
       AND status IN ('proposed', 'booked', 'change_asked') AND (starts_at IS NULL OR starts_at > $2)`,
    [userId, now],
  );
  for (const { id } of rows) {
    // A team that cannot be told (its company is on hold, say) does not keep the record alive.
    await cancelAsCandidate(userId, id, { now }).catch((error: unknown) =>
      getLogger().warn('account.interview_not_cancelled', { interviewId: id, err: error }),
    );
  }
});

registerEraseStep('interview-rows', ({ userId }) =>
  runForPerson(userId, [
    `DELETE FROM interview_slots WHERE interview_id IN
       (SELECT id FROM interviews WHERE candidate_user_id = $1)`,
    'DELETE FROM interviews WHERE candidate_user_id = $1',
  ]),
);
