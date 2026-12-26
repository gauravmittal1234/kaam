import { getDb, getPool } from '@/lib/db';
import { users, type User } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { assertVerifiedHiring, type HiringActor } from '@/modules/hiring/access';
import { confirmWorkEmailCode, requestWorkEmailCode } from '@/modules/hiring/verify';
import type { Notice } from '@/ports/notify';
import { overridePorts } from '@/ports/registry';

/** Fictional hiring people for tests. Nothing here is real. */

/** Keep notices in memory instead of the development mailbox. */
export function captureNotices(): Notice[] {
  const notices: Notice[] = [];
  overridePorts({ notify: { send: async (notice) => void notices.push(notice) } });
  return notices;
}

export const codeIn = (notice: Notice | undefined): string =>
  /\b(\d{4}) (\d{4})\b/
    .exec(notice?.body ?? '')
    ?.slice(1)
    .join('') ?? '';

export async function loadUser(id: number): Promise<User> {
  const [row] = await getDb().select().from(users).where(eq(users.id, id)).limit(1);
  if (!row) throw new Error('No such test user.');
  return row;
}

/** A hiring user who has signed in with a personal address and nothing more. */
export async function addHiringUser(label: string): Promise<User> {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO users (email, kind) VALUES ($1, 'hiring') RETURNING id`,
    [`${label}@example.test`],
  );
  return loadUser((rows[0] as { id: number }).id);
}

export interface VerifiedHiring {
  user: User;
  actor: HiringActor;
  companyId: number;
}

/**
 * A hiring user taken through the real work-email check for `workEmail`. When no
 * company owns that domain yet, one is created with `companyName`.
 */
export async function addVerifiedHiringUser(
  label: string,
  workEmail: string,
  options: { companyName?: string; fullName?: string; jobTitle?: string; now?: Date } = {},
): Promise<VerifiedHiring> {
  const notices = captureNotices();
  const user = await addHiringUser(label);
  const result = await requestWorkEmailCode(
    user,
    {
      fullName: options.fullName ?? `${label[0]?.toUpperCase()}${label.slice(1)} Example`,
      jobTitle: options.jobTitle ?? 'Head of Product',
      email: workEmail,
      companyName: options.companyName,
    },
    { ip: null, now: options.now },
  );
  if (result.status !== 'sent') throw new Error('The test work email needs a company name.');
  await confirmWorkEmailCode(user, codeIn(notices.at(-1)), { now: options.now });
  const verified = await loadUser(user.id);
  const actor = assertVerifiedHiring(verified);
  return { user: verified, actor, companyId: actor.companyId };
}

/** What the test candidate keeps private. Distinctive, so a leak is easy to spot. */
export const PRIVATE_FIGURES = [
  '4200000',
  '3600000',
  '42,00,000',
  '36,00,000',
  '4,200,000',
  '3,600,000',
];

/** Fails when anything given to a hiring user carries a candidate's pay, by key or by value. */
export function expectNoCandidatePay(value: unknown): void {
  const text = JSON.stringify(value) ?? '';
  for (const figure of PRIVATE_FIGURES) {
    if (text.includes(figure))
      throw new Error(`A candidate's private pay figure (${figure}) is in a hiring-side response.`);
  }
  const keys =
    /"[^"]*(minimum_?pay|current_?pay|expected_?pay|pay_?inr|salary|ctc|compensation)[^"]*"\s*:/i.exec(
      text,
    );
  if (keys) throw new Error(`A pay field (${keys[0]}) is in a hiring-side response.`);
}
