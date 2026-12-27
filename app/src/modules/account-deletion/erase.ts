import { recordAudit } from '@/lib/audit';
import { sqlPool } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import type { AccountKind } from '@/lib/db/schema';
import { eraseSteps } from './steps';

/** Work that was already running when the account closed can write one last record: look again after this. */
const SECOND_LOOK_MS = 60 * 60 * 1000;

interface ClosedRow {
  userId: number;
  kind: AccountKind;
  email: string | null;
}

/**
 * Erase one closed account. Every step is tried even when an earlier one fails, and any
 * failure makes the job run again. Refuses an account that is still open.
 */
export async function eraseClosedAccount(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const { rows } = await sqlPool().query<ClosedRow>(
    `SELECT c.user_id AS "userId", c.kind, c.email FROM closed_accounts c
     JOIN users u ON u.id = c.user_id AND u.deleted_at IS NOT NULL WHERE c.user_id = $1`,
    [userId],
  );
  const person = rows[0];
  if (!person) throw new Error('That account is not closed, so nothing of it is erased.');
  const failed: string[] = [];
  for (const [name, step] of eraseSteps()) {
    try {
      await step({ ...person, now });
    } catch (error) {
      failed.push(name);
      getLogger().error('account.erase_step_failed', { userId, step: name, err: error });
    }
  }
  if (failed.length > 0) throw new Error(`Not everything was erased: ${failed.join(', ')}.`);
  await sqlPool().query(
    'UPDATE closed_accounts SET erased_at = $2, updated_at = now() WHERE user_id = $1',
    [userId, now],
  );
  await recordAudit({ action: 'account.erased', subjectType: 'user', subjectId: userId });
}

/**
 * The recurring look. Erases what is not erased yet, looks a second time an hour after
 * closing, and blanks the kept email and name when their time is over. They stay longer only
 * while Rolish still owes the person money, since there would be no way to pay it.
 */
export async function runAccountUpkeep({ now = new Date() }: { now?: Date } = {}): Promise<void> {
  const { rows } = await sqlPool().query<{ userId: number }>(
    `SELECT user_id AS "userId" FROM closed_accounts
     WHERE (erased_at IS NULL AND closed_at < $1::timestamptz - interval '5 minutes')
        OR (erased_at < closed_at + $2 * interval '1 millisecond'
            AND closed_at + $2 * interval '1 millisecond' <= $1)
     ORDER BY id LIMIT 100`,
    [now, SECOND_LOOK_MS],
  );
  for (const { userId } of rows) {
    await eraseClosedAccount(userId, { now }).catch((error: unknown) =>
      getLogger().error('account.erase_failed', { userId, err: error }),
    );
  }
  await sqlPool().query(
    `UPDATE closed_accounts c SET email = NULL, display_name = NULL, updated_at = now()
     WHERE c.keep_until <= $1 AND c.erased_at IS NOT NULL
       AND (c.email IS NOT NULL OR c.display_name IS NOT NULL)
       AND COALESCE((SELECT sum(e.amount_paise) FROM ledger_entries e
                     WHERE e.account = 'insider_payable' AND e.user_id = c.user_id), 0) = 0`,
    [now],
  );
}
