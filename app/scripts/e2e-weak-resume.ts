import { and, eq, isNull } from 'drizzle-orm';
import { closeDb, getDb, getPool } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { saveProfile } from '@/modules/profile';
import { SEED_PROFILE } from './seed-data';

/**
 * For the browser tests only: give one signed-in test person the sample profile with lines
 * that need work, for the resume review.
 *
 *   tsx scripts/e2e-weak-resume.ts <email of the test person> [no-figures | only-name]
 *
 * Refuses to run against any database whose name does not end in `_test`.
 */
const NO_FIGURES = ['Built the refunds page', 'Worked with the support team'];
const WEAK_LINES = [
  'Improved conversion by rebuilding the signup form',
  'Responsible for managing the refunds roadmap',
  'Cut checkout drop-off from 31% to 22% in two quarters.',
];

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
    const [user] = await getDb()
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), eq(users.kind, 'candidate'), isNull(users.deletedAt)))
      .limit(1);
    if (!user) throw new Error('No such test candidate.');
    const { profile } = SEED_PROFILE;
    if (process.argv[3] === 'only-name') {
      await saveProfile(
        user.id,
        {
          ...profile,
          headline: null,
          summary: null,
          experience: [],
          education: [],
          skills: [],
        },
        {},
      );
      return;
    }
    await saveProfile(
      user.id,
      {
        ...profile,
        experience: profile.experience?.map((job, index) =>
          process.argv[3] === 'no-figures'
            ? { ...job, highlights: NO_FIGURES.map((text) => ({ text })) }
            : index === 0
              ? { ...job, highlights: WEAK_LINES.map((text) => ({ text })) }
              : job,
        ),
      },
      {},
    );
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Seeding failed.'}\n`);
  process.exitCode = 1;
});
