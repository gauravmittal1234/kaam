import { createHash } from 'node:crypto';
import { closeDb, getPool } from '@/lib/db';
import { markCompanyReviewed, postRole } from '@/modules/hiring';
import { answerInvitation, findPeople, invitePerson, setFinding } from '@/modules/people';
import { savePreferences, saveProfile } from '@/modules/profile';
import { addVerifiedHiringUser, captureNotices } from '@/test/hiring';
import { createTestUser } from '@/test/users';
import { SEED_PROFILE } from './seed-data';

/**
 * For the browser tests only: `tsx scripts/e2e-seed-hiring.ts <word>` makes a reviewed company of
 * its own with one role, two applicants and somebody invited who said yes, and prints who to sign
 * in as. The word keeps two runs apart. Everyone is made up, and no email is sent.
 *
 * Refuses to run against any database whose name does not end in `_test`.
 */
async function apply(name: string, email: string, roleId: number, companyId: number) {
  const { rows } = await getPool().query<{ id: number }>(
    `WITH person AS (
       INSERT INTO users (email, kind, display_name) VALUES ($1, 'candidate', $2) RETURNING id
     ), pitch AS (
       INSERT INTO pitches (user_id, role_id, company_id, status, approved_at, approved_hash)
       SELECT id, $3, $4, 'approved', now(), $5 FROM person RETURNING id, user_id
     ), application AS (
       INSERT INTO applications (role_id, company_id, candidate_user_id, pitch_id, source,
         candidate_name, email_subject, email_body, case_study_body, resume_body, content_hash)
       SELECT $3, $4, user_id, id, 'kaam_apply', $2, 'One idea for you', 'Hello, one idea.',
         E'## In short\\nProblem: Shops wait.\\nProposal: Show the time.', $2, $5
       FROM pitch RETURNING id
     ), event AS (
       INSERT INTO application_events (application_id, kind, occurred_at)
       SELECT id, 'received', now() FROM application
     )
     SELECT id FROM application`,
    [email, name, roleId, companyId, createHash('sha256').update(email).digest('hex')],
  );
  return rows[0]!.id;
}

async function main(): Promise<void> {
  const word = process.argv[2] ?? '';
  try {
    const { rows } = await getPool().query<{ name: string }>('SELECT current_database() AS name');
    if (!rows[0]?.name.endsWith('_test')) {
      throw new Error('This script only runs against a database whose name ends in _test.');
    }
    if (!/^[a-z]{3,12}$/.test(word)) throw new Error('Pass a short word in small letters.');
    const { user, actor, companyId } = await addVerifiedHiringUser(
      `lead${word}`,
      `lead@${word}.example`,
      { companyName: `Quayside ${word} (fictional)`, fullName: 'Meera Example' },
    );
    const colleague = await addVerifiedHiringUser(`mate${word}`, `mate@${word}.example`, {
      fullName: 'Ravi Example',
    });
    captureNotices();
    await markCompanyReviewed(companyId, true);
    const { roleId } = await postRole(actor, {
      title: 'Senior Product Manager',
      workMode: 'hybrid',
      location: 'Bengaluru',
      description: 'Own the ledger that small merchants reconcile against each day.',
      skills: ['Payments', 'SQL'],
      experienceMinYears: 4,
      experienceMaxYears: 9,
      payMinInr: null,
      payMaxInr: null,
      applyMethod: 'kaam',
      applyLink: null,
    });
    const applications = [];
    for (const name of ['Omar Sample', 'Rohan Example']) {
      const email = `${name.split(' ')[0]!.toLowerCase()}.${word}@example.test`;
      applications.push(await apply(name, email, roleId, companyId));
    }
    const invited = await createTestUser(`found${word}`);
    await saveProfile(invited, SEED_PROFILE.profile, {});
    await savePreferences(invited, SEED_PROFILE.preferences);
    await setFinding(invited, true);
    const { people } = await findPeople(actor, roleId, {});
    const { invitationId } = await invitePerson(actor, {
      roleId,
      key: people[0]?.key,
      note: 'We are rebuilding our ledger, and you have done payments before.',
    });
    await answerInvitation(invited, invitationId, 'yes');
    // Not to be found by the teams of other tests.
    await setFinding(invited, false);
    process.stdout.write(
      `${JSON.stringify({ email: user.email, colleague: colleague.user.email, companyId, roleId, applications, invitationId })}\n`,
    );
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'It failed.'}\n`);
  process.exitCode = 1;
});
