import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { companies, users, type AccountKind } from '@/lib/db/schema';
import {
  getConfirmedProfile,
  getPreferences,
  savePreferences,
  saveProfile,
  type PreferencesInput,
  type ProfileInput,
} from '@/modules/profile';
import { recomputeMatchesForUser } from '@/modules/matching';
import { seedSampleInsiders } from './sample-insiders';
import { seedSampleRoles } from './sample-roles';

/**
 * Sample data for local development. Everyone here is made up, and every address is
 * on a domain reserved for examples (.example, .test), so nothing can reach a real person.
 */

export const SEED_COMPANY = {
  name: 'Lantern Labs (fictional)',
  emailDomain: 'lanternlabs.example',
};

export const SEED_USERS: {
  email: string;
  displayName: string;
  kind: AccountKind;
  atCompany: boolean;
}[] = [
  {
    email: 'asha.sample@candidates.example',
    displayName: 'Asha Sample',
    kind: 'candidate',
    atCompany: false,
  },
  {
    email: 'ravi.placeholder@candidates.example',
    displayName: 'Ravi Placeholder',
    kind: 'candidate',
    atCompany: false,
  },
  {
    email: 'leela.sample@candidates.example',
    displayName: 'Leela Sample',
    kind: 'candidate',
    atCompany: false,
  },
  {
    email: 'farhan.placeholder@candidates.example',
    displayName: 'Farhan Placeholder',
    kind: 'candidate',
    atCompany: false,
  },
  {
    email: 'tenzin.example@candidates.example',
    displayName: 'Tenzin Example',
    kind: 'candidate',
    atCompany: false,
  },
  {
    email: 'meera.demo@lanternlabs.example',
    displayName: 'Meera Demo',
    kind: 'hiring',
    atCompany: true,
  },
  {
    email: 'kabir.demo@lanternlabs.example',
    displayName: 'Kabir Demo',
    kind: 'hiring',
    atCompany: true,
  },
];

/** One candidate arrives with a finished profile, so later screens have something to show. */
export const SEED_PROFILE: {
  email: string;
  profile: ProfileInput;
  preferences: PreferencesInput;
} = {
  email: 'asha.sample@candidates.example',
  profile: {
    fullName: 'Asha Sample',
    headline: 'Senior Product Manager, payments and checkout',
    location: 'Bengaluru',
    summary:
      'Product manager with 6 years in payments and checkout for small businesses. Likes pricing problems and teams that measure what they ship.',
    experience: [
      {
        company: 'Lantern Labs (fictional)',
        title: 'Senior Product Manager',
        location: 'Bengaluru',
        startYear: 2022,
        startMonth: 1,
        isCurrent: true,
        highlights: [
          { text: 'Cut checkout drop-off from 31% to 22% in two quarters.' },
          { text: 'Led a team of 6 across design and engineering.' },
          { text: 'Ran the pricing test that moved annual plans from 18% to 27% of new sign-ups.' },
        ],
      },
      {
        company: 'Paperboat Systems (fictional)',
        title: 'Product Analyst',
        location: 'Pune',
        startYear: 2018,
        startMonth: 7,
        endYear: 2021,
        endMonth: 12,
        isCurrent: false,
        highlights: [
          { text: 'Built the weekly merchant health report used by 40 account managers.' },
        ],
      },
    ],
    education: [
      {
        institution: 'Example Institute of Technology',
        degree: 'B.Tech',
        fieldOfStudy: 'Computer Science',
        startYear: 2014,
        endYear: 2018,
      },
    ],
    skills: [
      { name: 'SQL' },
      { name: 'Experiment design' },
      { name: 'Pricing' },
      { name: 'Payments' },
      { name: 'User research' },
      { name: 'Roadmapping' },
    ],
  },
  preferences: {
    roleTitles: ['Senior Product Manager', 'Group Product Manager'],
    locations: ['Bengaluru', 'Pune'],
    isOpenToRemote: true,
    industries: ['Fintech', 'Software and SaaS'],
    fundingStages: ['Series A', 'Series B'],
    companySizes: ['51-200', '201-1,000'],
    noticePeriodDays: 60,
    minimumPayInr: 4_200_000,
    currentPayInr: 3_600_000,
  },
};

/** Insert the sample company and users if they are not there yet. Safe to run again. */
export async function seed(): Promise<{
  companyId: number;
  usersCreated: number;
  profilesCreated: number;
}> {
  const base = await seedAccounts();
  const profilesCreated = await seedProfile();
  await seedSampleRoles();
  await seedSampleInsiders();
  const candidate = await sampleCandidateId();
  // Worked out here so the Matches screen has something to show without a worker
  // running. The optional AI notes are left out: sample data never calls the AI.
  if (candidate) await recomputeMatchesForUser(candidate, { explain: false });
  return { ...base, profilesCreated };
}

async function sampleCandidateId(): Promise<number | null> {
  const [user] = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, SEED_PROFILE.email), isNull(users.deletedAt)))
    .limit(1);
  return user?.id ?? null;
}

/** Give the sample candidate their profile and preferences, unless they already have them. */
async function seedProfile(): Promise<number> {
  const [user] = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, SEED_PROFILE.email), isNull(users.deletedAt)))
    .limit(1);
  if (!user) return 0;
  let created = 0;
  if (!(await getConfirmedProfile(user.id))) {
    await saveProfile(user.id, SEED_PROFILE.profile, {});
    created = 1;
  }
  if (!(await getPreferences(user.id)).isSaved) {
    await savePreferences(user.id, SEED_PROFILE.preferences);
  }
  return created;
}

async function seedAccounts(): Promise<{ companyId: number; usersCreated: number }> {
  return getDb().transaction(async (tx) => {
    let [company] = await tx
      .select({ id: companies.id })
      .from(companies)
      .where(and(eq(companies.name, SEED_COMPANY.name), isNull(companies.deletedAt)))
      .limit(1);
    if (!company) {
      [company] = await tx.insert(companies).values(SEED_COMPANY).returning({ id: companies.id });
    }
    if (!company) throw new Error('Seed company was not created.');

    const created = await tx
      .insert(users)
      .values(
        SEED_USERS.map((user) => ({
          email: user.email,
          displayName: user.displayName,
          kind: user.kind,
          companyId: user.atCompany ? company.id : null,
        })),
      )
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id });
    return { companyId: company.id, usersCreated: created.length };
  });
}
