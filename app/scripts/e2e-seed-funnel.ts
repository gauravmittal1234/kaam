import { closeDb, getPool } from '@/lib/db';
import { indiaDate } from '@/lib/india-time';

/**
 * For the browser tests and for looking at the funnel: give one test person applications
 * they sent themself, some of which went further.
 *
 *   tsx scripts/e2e-seed-funnel.ts <email> <applied> <replied> <interviews> <offers>
 *
 * Every company and role is made up. Refuses to run against any database whose name does
 * not end in `_test`.
 */

const NAMES = ['Lantern', 'Paperboat', 'Tidewater', 'Marigold', 'Banyan', 'Monsoon', 'Kingfisher'];
const KINDS = ['Labs', 'Systems', 'Pay', 'Health', 'Works'];
const TITLES = ['Senior Product Manager', 'Product Manager, Growth', 'Lead Product Manager'];
const DAY_MS = 86_400_000;

async function main(): Promise<void> {
  const [email = '', ...rest] = process.argv.slice(2);
  const [applied = 0, replied = 0, interviews = 0, offers = 0] = rest.map(Number);
  if (!/@example\.test$/.test(email)) {
    throw new Error('Pass the address of a test person on example.test.');
  }
  const pool = getPool();
  try {
    const { rows } = await pool.query<{ name: string }>('SELECT current_database() AS name');
    if (!rows[0]?.name.endsWith('_test')) {
      throw new Error('This script only runs against a database whose name ends in _test.');
    }
    const found = await pool.query<{ id: number }>('SELECT id FROM users WHERE email = $1', [
      email,
    ]);
    const userId = found.rows[0]?.id;
    if (!userId) throw new Error('No such test candidate.');

    for (let index = 0; index < applied; index += 1) {
      const name = `${NAMES[index % NAMES.length]} ${KINDS[index % KINDS.length]} (fictional)`;
      const known = await pool.query<{ id: number }>('SELECT id FROM companies WHERE name = $1', [
        name,
      ]);
      const companyId =
        known.rows[0]?.id ??
        (
          await pool.query<{ id: number }>(
            'INSERT INTO companies (name) VALUES ($1) RETURNING id',
            [name],
          )
        ).rows[0]!.id;
      const role = await pool.query<{ id: number }>(
        `INSERT INTO roles (company_id, provider, external_id, title, india_fit, description_text,
           apply_url, content_hash, first_seen_at, last_seen_at, closed_at)
         VALUES ($1, 'manual', $2, $3, 'india', 'Sample.', 'https://jobs.example.test/', $4,
           now(), now(), now()) RETURNING id`,
        [companyId, `funnel-${userId}-${index}`, TITLES[index % TITLES.length], '0'.repeat(64)],
      );
      // The older ones went further. About ten a week, uneven, and three this week or before.
      const back = applied - 1 - index;
      const reached = ['replied', 'interview', 'offer'].filter(
        (_, step) => index < [replied, interviews, offers][step]!,
      );
      // Every other one ended there: what it reached still counts.
      const stage =
        reached.length > 0 && index % 2 === 1 ? 'not_a_fit' : (reached.at(-1) ?? 'sent');
      const pitch = await pool.query<{ id: number }>(
        `INSERT INTO pitches (user_id, role_id, company_id, status, stage, self_sent_on,
           self_sent_via, self_sent_stage)
         VALUES ($1, $2, $3, 'needs_review', 'done', $4, 'linkedin', $5) RETURNING id`,
        [
          userId,
          role.rows[0]!.id,
          companyId,
          indiaDate(new Date(Date.now() - Math.floor(back * 0.7 + (back % 5) * 0.4) * DAY_MS)),
          stage,
        ],
      );
      for (const step of reached) {
        await pool.query(
          `INSERT INTO outreach_events (pitch_id, user_id, kind, detail)
           VALUES ($1, $2, 'stage_changed', $3)`,
          [pitch.rows[0]!.id, userId, `${step[0]!.toUpperCase()}${step.slice(1)}`],
        );
      }
    }
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Seeding failed.'}\n`);
  process.exitCode = 1;
});
