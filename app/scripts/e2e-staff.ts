import { closeDb, getPool } from '@/lib/db';
import { createPost, reportContent } from '@/modules/groups';
import { makeWorld } from '@/modules/groups/testing';
import { reportProblem } from '@/modules/insiders';
import { addInsider, book } from '@/modules/insiders/testing';
import { captureNotices, addVerifiedHiringUser } from '@/test/hiring';

/**
 * For the browser tests only: `tsx scripts/e2e-staff.ts <word>` puts one made-up thing in each
 * staff queue and prints their numbers. The word keeps two runs apart. No email is sent.
 *
 * Refuses to run against any database whose name does not end in `_test`.
 */
const HOUR_MS = 3_600_000;

async function main(): Promise<void> {
  const word = process.argv[2] ?? '';
  try {
    const { rows } = await getPool().query<{ name: string }>('SELECT current_database() AS name');
    if (!rows[0]?.name.endsWith('_test')) {
      throw new Error('This script only runs against a database whose name ends in _test.');
    }
    if (!/^[a-z]{3,12}$/.test(word)) throw new Error('Pass a short word in small letters.');
    captureNotices();
    const now = new Date();
    const world = await makeWorld(word);
    // Made three days ago, so its first clock has run out.
    const late = { now: new Date(now.getTime() - 72 * HOUR_MS) };
    const { postId } = await createPost(
      world.ben,
      world.groupId,
      { body: `words ${word}` },
      { now },
    );
    const { reportId } = await reportContent(
      world.asha,
      { kind: 'post', id: postId as number, category: 'spam' },
      late,
    );
    const { companyId } = await addVerifiedHiringUser(`owner${word}`, `owner@${word}.example`, {
      companyName: `Harbour ${word} (fictional)`,
    });
    await getPool().query('INSERT INTO companies (name, website_domain) VALUES ($1, $2)', [
      `Tide ${word} (fictional)`,
      `tide${word}.example`,
    ]);
    const { insiderId } = await addInsider(`ira${word}`, `ira@tide${word}.example`, { now });
    captureNotices();
    // 6 pm in India, two days from now: inside the hours the test insider keeps.
    const day = new Date(now.getTime() + 48 * HOUR_MS).toISOString().slice(0, 10);
    const startsAt = new Date(`${day}T12:30:00Z`);
    const sessionId = await book({ insiderId }, world.dev, { startsAt, now });
    await reportProblem(
      world.dev,
      { sessionId, category: 'conduct', details: `details ${word}` },
      { now },
    );
    process.stdout.write(`${JSON.stringify({ reportId, companyId, sessionId })}\n`);
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'It failed.'}\n`);
  process.exitCode = 1;
});
