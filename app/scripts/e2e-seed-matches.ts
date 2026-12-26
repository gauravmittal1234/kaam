import { and, eq, isNull } from 'drizzle-orm';
import { closeDb, getDb, getPool } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { recomputeMatchesForUser } from '@/modules/matching';
import { savePreferences, saveProfile } from '@/modules/profile';
import { seedSampleRoles } from './sample-roles';
import { SEED_PROFILE } from './seed-data';

/**
 * For the browser tests only: give one signed-in test person the sample profile and
 * preferences, add the made-up sample roles, and work out their matches.
 *
 *   tsx scripts/e2e-seed-matches.ts <email of the test person>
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
    const [user] = await getDb()
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), eq(users.kind, 'candidate'), isNull(users.deletedAt)))
      .limit(1);
    if (!user) throw new Error('No such test candidate.');
    await seedSampleRoles();
    await saveProfile(user.id, SEED_PROFILE.profile, {});
    await savePreferences(user.id, SEED_PROFILE.preferences);
    await recomputeMatchesForUser(user.id);
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Seeding failed.'}\n`);
  process.exitCode = 1;
});
