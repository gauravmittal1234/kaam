import { vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { getPool } from '@/lib/db';
import { createTestUser } from '@/test/users';

/** Used only by `*.test.ts`. */

/** Wednesday 10 February 2027, noon in India. Plans opened on the first. */
export const NOW = new Date('2027-02-10T06:30:00Z');
export const OPEN_FROM = '2027-02-01';
export const days = (n: number, from: Date = NOW) => new Date(from.getTime() + n * 24 * 3_600_000);

export function openPlans(from: string | null = OPEN_FROM): void {
  vi.stubEnv('PLANS_OPEN_FROM', from ?? '');
  resetConfig();
}

/** Somebody who joined after plans opened, unless `joined` says otherwise. */
export async function joinedAt(
  label: string,
  { joined = NOW, companyId }: { joined?: Date; companyId?: number } = {},
): Promise<number> {
  const id = await createTestUser(label, companyId ? 'hiring' : 'candidate');
  await getPool().query(
    `UPDATE users SET created_at = $2, company_id = $3::int,
       is_work_email_verified = ($3::int IS NOT NULL) WHERE id = $1`,
    [id, joined, companyId ?? null],
  );
  return id;
}

export async function makeCompany(name: string): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    'INSERT INTO companies (name, website_domain) VALUES ($1, $2) RETURNING id',
    [`${name} (fictional)`, `${name.toLowerCase()}.example`],
  );
  return (rows[0] as { id: number }).id;
}

/** Switched on for a test only: it is off unless the setting is exactly "yes". */
export function openFounding(): void {
  vi.stubEnv('FOUNDING_OFFER', 'yes');
  openPlans();
}

/** A company Rolish has looked at. */
export async function reviewedCompany(name: string): Promise<number> {
  const id = await makeCompany(name);
  await getPool().query('UPDATE companies SET reviewed_at = $2 WHERE id = $1', [id, NOW]);
  return id;
}
