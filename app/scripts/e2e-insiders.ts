import { closeDb, getPool } from '@/lib/db';
import { seed } from './seed-data';

/**
 * For the browser tests only.
 *
 *   tsx scripts/e2e-insiders.ts people                         the sample data, insiders included
 *   tsx scripts/e2e-insiders.ts start <session id> <minutes>   move a booked session so that it
 *                                                              starts that many minutes from now
 *
 * Refuses to run against any database whose name does not end in `_test`.
 */
async function main(): Promise<void> {
  const [command, id, minutes] = process.argv.slice(2);
  try {
    const { rows } = await getPool().query<{ name: string }>('SELECT current_database() AS name');
    if (!rows[0]?.name.endsWith('_test')) {
      throw new Error('This script only runs against a database whose name ends in _test.');
    }
    if (command === 'people') {
      await seed();
      return;
    }
    if (command !== 'start') throw new Error('Pass people, or start.');
    const { rowCount } = await getPool().query(
      `UPDATE insider_sessions
       SET starts_at = now() + make_interval(mins => $2::int),
           ends_at = now() + make_interval(mins => $2::int) + make_interval(mins => minutes),
           updated_at = now()
       WHERE id = $1::int AND status = 'confirmed'`,
      [id, minutes],
    );
    if (rowCount !== 1) throw new Error('No such booked session.');
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'It failed.'}\n`);
  process.exitCode = 1;
});
