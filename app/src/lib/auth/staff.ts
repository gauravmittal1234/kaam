import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import type { DbOrTx } from '@/lib/db';
import { first, inSqlTransaction, lockKey, sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { normalizeEmail } from './codes';
import { isInvited } from './invited';
import { hashSessionToken } from './sessions';

/**
 * Rolish's own staff. They are not users: they have a table, a session and a cookie of
 * their own, so nothing about an ordinary account can turn into staff access. The only way
 * in is `npm run staff -- add <email>`, run by someone who holds the database's address.
 *
 * One address is either staff or an ordinary account, never both. A staff person who is
 * also looking for work uses another address for that.
 */

export const STAFF_SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export interface StaffMember {
  id: number;
  email: string;
  name: string;
}

const emailSchema = z.string().transform(normalizeEmail).pipe(z.email().max(320));
const nameSchema = z.string().trim().min(2).max(80);
const MEMBER = 'id, email, name';

function parseEmail(value: string): string {
  const email = emailSchema.safeParse(value);
  if (!email.success) throw errors.validation('Give a valid email address.');
  return email.data;
}

/** The lock sign-in holds while it creates an account, so the two cannot cross. */
const lockAddress = (tx: Sql, email: string) => lockKey(tx, `signin:email:${email}`);

/** Command line only. Nothing under `src/app` may call it (see `src/app/(staff)/wall.test.ts`). */
export async function addStaff(emailInput: string, nameInput: string): Promise<StaffMember> {
  const email = parseEmail(emailInput);
  const name = nameSchema.safeParse(nameInput);
  if (!name.success) throw errors.validation('Give a name of 2 to 80 characters.');
  const member = await inSqlTransaction(async (tx) => {
    await lockAddress(tx, email);
    if (
      first(await tx.query('SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL', [email]))
    ) {
      throw errors.conflict(
        'That address already has a candidate or hiring account. Staff need an address of their own.',
      );
    }
    return first(
      await tx.query<StaffMember>(
        `INSERT INTO staff_members (email, name) VALUES ($1, $2)
         ON CONFLICT (email) DO UPDATE SET name = excluded.name, removed_at = NULL, updated_at = now()
           WHERE staff_members.removed_at IS NOT NULL
         RETURNING ${MEMBER}`,
        [email, name.data],
      ),
    );
  });
  if (!member) throw errors.conflict('That address is already staff.');
  await recordAudit({ action: 'staff.added', subjectType: 'staff_member', subjectId: member.id });
  return member;
}

/** Command line only. Takes effect on the person's next request. */
export async function removeStaff(emailInput: string): Promise<void> {
  const email = parseEmail(emailInput);
  const id = await inSqlTransaction(async (tx) => {
    await lockAddress(tx, email);
    const row = first(
      await tx.query<{ id: number }>(
        `UPDATE staff_members SET removed_at = now(), updated_at = now()
         WHERE email = $1 AND removed_at IS NULL RETURNING id`,
        [email],
      ),
    );
    if (!row) throw errors.notFound('Nobody with that address is staff.');
    await tx.query(
      `UPDATE staff_sessions SET revoked_at = now(), updated_at = now()
       WHERE staff_member_id = $1 AND revoked_at IS NULL`,
      [row.id],
    );
    return row.id;
  });
  await recordAudit({ action: 'staff.removed', subjectType: 'staff_member', subjectId: id });
}

export async function listStaff(): Promise<StaffMember[]> {
  const { rows } = await sqlPool().query<StaffMember>(
    `SELECT ${MEMBER} FROM staff_members WHERE removed_at IS NULL ORDER BY id LIMIT 200`,
  );
  return rows;
}

/** For sign-in, inside its transaction: is this address staff right now? */
export async function findStaffByEmail(tx: DbOrTx, email: string): Promise<StaffMember | null> {
  const { rows } = await tx.execute<{ id: number; email: string; name: string }>(
    sql`SELECT id, email, name FROM staff_members WHERE email = ${email} AND removed_at IS NULL`,
  );
  return rows[0] ?? null;
}

export async function createStaffSession(
  staffMemberId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + STAFF_SESSION_TTL_MS);
  await sqlPool().query(
    `INSERT INTO staff_sessions (staff_member_id, token_hash, expires_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $4)`,
    [staffMemberId, hashSessionToken(token), expiresAt, now],
  );
  return { token, expiresAt };
}

/** The staff person behind a cookie, read from the database every time. */
export async function getSessionStaff(
  token: string | undefined | null,
  { now = new Date() }: { now?: Date } = {},
): Promise<StaffMember | null> {
  if (!token) return null;
  const member = first(
    await sqlPool().query<StaffMember>(
      `SELECT m.id, m.email, m.name
       FROM staff_sessions s JOIN staff_members m ON m.id = s.staff_member_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > $2
         AND m.removed_at IS NULL`,
      [hashSessionToken(token), now],
    ),
  );
  return member && isInvited(member.email) ? member : null;
}

export async function revokeStaffSession(
  token: string,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  await sqlPool().query(
    `UPDATE staff_sessions SET revoked_at = $2, updated_at = $2
     WHERE token_hash = $1 AND revoked_at IS NULL`,
    [hashSessionToken(token), now],
  );
}
