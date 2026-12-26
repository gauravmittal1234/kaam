import { closeDb, getPool } from '@/lib/db';

/**
 * For the browser tests only: move one test person's unconfirmed send eleven minutes back,
 * as if they had waited.
 *
 *   tsx scripts/e2e-send-long-ago.ts <email of the test person>
 *
 * Refuses to run against any database whose name does not end in `_test`.
 */
async function main(): Promise<void> {
  const email = process.argv[2];
  if (!email || !/@example\.test$/.test(email)) {
    throw new Error('Pass the address of a test person on example.test.');
  }
  try {
    const { rows } = await getPool().query<{ name: string }>('SELECT current_database() AS name');
    if (!rows[0]?.name.endsWith('_test')) {
      throw new Error('This script only runs against a database whose name ends in _test.');
    }
    const result = await getPool().query(
      `UPDATE outreach_messages SET send_started_at = send_started_at - interval '11 minutes'
       WHERE status = 'sending' AND failure IS NOT NULL
         AND user_id = (SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL)`,
      [email],
    );
    if (result.rowCount !== 1) throw new Error('That person has no unconfirmed send.');
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Failed.'}\n`);
  process.exitCode = 1;
});
