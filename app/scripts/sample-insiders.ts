import { createHash } from 'node:crypto';
import { getPool } from '@/lib/db';
import { getOwnInsider, saveAvailability, saveInsiderProfile } from '@/modules/insiders';

/**
 * Made-up insiders at the made-up sample companies, so the Insiders screen has something
 * to show. Their accounts are in SEED_USERS; the companies come from `sample-roles.ts`.
 */

const evenings = (...weekdays: number[]) =>
  weekdays.map((weekday) => ({ weekday, startMinute: 19 * 60, endMinute: 21 * 60 }));
const weekend = [6, 7].map((weekday) => ({ weekday, startMinute: 10 * 60, endMinute: 13 * 60 }));

export const SAMPLE_INSIDERS = [
  {
    email: 'leela.sample@candidates.example',
    companySlug: 'tidewater',
    profile: {
      firstName: 'Leela',
      roleTitle: 'Engineering Manager, Payments',
      about: 'Happy to talk about how the payments teams work together and what a normal week is.',
      topics: ['team', 'role', 'interview_process'],
      languages: ['en', 'hi', 'kn'],
      sessionMinutes: [20, 45],
    },
    weekly: [...evenings(2, 4), ...weekend],
  },
  {
    email: 'farhan.placeholder@candidates.example',
    companySlug: 'quillstack',
    profile: {
      firstName: 'Farhan',
      roleTitle: 'Product Designer',
      about: 'I moved into design from support. Ask me about switching tracks.',
      topics: ['career', 'role', 'profile_review'],
      languages: ['en', 'ur'],
      sessionMinutes: [20],
    },
    weekly: evenings(1, 3, 5),
  },
  {
    email: 'tenzin.example@candidates.example',
    companySlug: 'mosaic',
    profile: {
      firstName: 'Tenzin',
      roleTitle: 'Operations Lead',
      about: '',
      topics: ['team', 'career', 'practice'],
      languages: ['en', 'hi', 'bn'],
      sessionMinutes: [20, 45],
      prices: { 20: 40_000, 45: 100_000 },
    },
    weekly: weekend,
  },
] as const;

const TERMS = {
  outsideWorkAllowed: true,
  employerNotExcluded: true,
  noConfidential: true,
  noReferralSale: true,
};

/** Safe to run again: an insider who is there keeps their details, with a fresh check. */
export async function seedSampleInsiders(): Promise<number> {
  let created = 0;
  for (const sample of SAMPLE_INSIDERS) {
    const { rows } = await getPool().query<{ userId: number; companyId: number }>(
      `SELECT u.id AS "userId", c.id AS "companyId" FROM users u, companies c
       WHERE u.email = $1 AND u.deleted_at IS NULL
         AND c.website_domain = $2 AND c.deleted_at IS NULL`,
      [sample.email, `${sample.companySlug}.example`],
    );
    const found = rows[0];
    if (!found) throw new Error('A sample insider has no account or no company.');
    if (!(await getOwnInsider(found.userId))) {
      await saveInsiderProfile(found.userId, { ...sample.profile, terms: TERMS });
      await saveAvailability(found.userId, { weekly: sample.weekly, changes: [] });
      created += 1;
    }
    // Stands in for the emailed code: nobody made up can read one.
    await getPool().query(
      `UPDATE insider_profiles
       SET company_id = $2, work_email_hash = $3, work_email_checked_at = now(), updated_at = now()
       WHERE user_id = $1 AND deleted_at IS NULL`,
      [found.userId, found.companyId, createHash('sha256').update(sample.email).digest('hex')],
    );
  }
  return created;
}
