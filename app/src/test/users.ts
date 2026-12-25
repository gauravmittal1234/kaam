import { getPool } from '@/lib/db';

/** Insert a fictional candidate and return its id. */
export async function createTestUser(
  label: string,
  kind: 'candidate' | 'hiring' = 'candidate',
): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO users (email, kind) VALUES ($1, $2) RETURNING id`,
    [`${label}@example.test`, kind],
  );
  return (rows[0] as { id: number }).id;
}
