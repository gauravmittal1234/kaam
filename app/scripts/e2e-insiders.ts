import { closeDb, getPool } from '@/lib/db';
import {
  askToMove,
  listOwed,
  payInsiderNow,
  sayAbsent,
  settleSessionByStaff,
} from '@/modules/insiders';
import { seed } from './seed-data';

/**
 * For the browser tests only.
 *
 *   tsx scripts/e2e-insiders.ts people                         the sample data, insiders included
 *   tsx scripts/e2e-insiders.ts start <session id> <minutes>   move a booked session so that it
 *                                                              starts that many minutes from now
 *   tsx scripts/e2e-insiders.ts asks-to-move <session id>      what its insider would press
 *   tsx scripts/e2e-insiders.ts says-absent <session id>
 *   tsx scripts/e2e-insiders.ts took-place <session id>        what staff decide
 *   tsx scripts/e2e-insiders.ts pay-out                        payout details are a day old,
 *                                                              and staff send what is owed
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
    if (command === 'asks-to-move' || command === 'says-absent') {
      const { rows: sessions } = await getPool().query<{ insider: number }>(
        'SELECT insider_user_id AS insider FROM insider_sessions WHERE id = $1::int',
        [id],
      );
      const insider = sessions[0]?.insider;
      if (!insider) throw new Error('No such session.');
      await (command === 'asks-to-move' ? askToMove : sayAbsent)(insider, Number(id));
      return;
    }
    if (command === 'took-place') {
      await settleSessionByStaff(Number(id), 'completed', { by: 'Browser test' });
      return;
    }
    if (command === 'pay-out') {
      await getPool().query(
        `UPDATE insider_payout_details SET changed_at = changed_at - interval '2 days', updated_at = now()`,
      );
      for (const { userId, block } of await listOwed()) {
        if (block === 'ready') await payInsiderNow(userId, { by: 'Browser test' });
      }
      return;
    }
    if (command !== 'start')
      throw new Error('Pass people, start, asks-to-move, says-absent, took-place or pay-out.');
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
