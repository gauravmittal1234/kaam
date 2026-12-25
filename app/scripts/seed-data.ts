import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { companies, users, type AccountKind } from '@/lib/db/schema';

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

/** Insert the sample company and users if they are not there yet. Safe to run again. */
export async function seed(): Promise<{ companyId: number; usersCreated: number }> {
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
