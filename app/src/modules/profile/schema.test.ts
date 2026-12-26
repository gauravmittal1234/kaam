import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';

const pool = getPool();

async function newUser(email: string): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO users (email, kind) VALUES ($1, 'candidate') RETURNING id`,
    [email],
  );
  return (rows[0] as { id: number }).id;
}

beforeEach(() => resetDatabase());
afterAll(() => closeDb());

describe('profile tables', () => {
  it('keeps a person’s pay only in candidate_private_pay: no other table has a pay column', async () => {
    const { rows } = await pool.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name ~* '((^|_)pay(_|$)|salary|ctc|compensation)'
       ORDER BY table_name, column_name`,
    );
    const byTable = new Map<string, string[]>();
    for (const row of rows) {
      byTable.set(row.table_name, [...(byTable.get(row.table_name) ?? []), row.column_name]);
    }
    // The one exception (phase 2): `roles` holds the pay range a company published in its
    // own public job posting. It is about the job, not about any person. The exact columns
    // are pinned so nothing else can join them unnoticed.
    expect(byTable.get('roles')).toEqual(['pay_currency', 'pay_interval', 'pay_max', 'pay_min']);
    expect([...byTable.keys()]).toEqual(['candidate_private_pay', 'roles']);
  });

  it('allows one profile, one preferences row and one pay row per user', async () => {
    const userId = await newUser('one@example.test');
    await pool.query(
      `INSERT INTO candidate_profiles (user_id, full_name, confirmed_at) VALUES ($1, 'A B', now())`,
      [userId],
    );
    await expect(
      pool.query(
        `INSERT INTO candidate_profiles (user_id, full_name, confirmed_at) VALUES ($1, 'A B', now())`,
        [userId],
      ),
    ).rejects.toThrow(/candidate_profiles_user_id_unique/);
    await pool.query(`INSERT INTO candidate_private_pay (user_id) VALUES ($1)`, [userId]);
    await expect(
      pool.query(`INSERT INTO candidate_private_pay (user_id) VALUES ($1)`, [userId]),
    ).rejects.toThrow(/candidate_private_pay_user_id_unique/);
    await expect(
      pool.query(`UPDATE candidate_private_pay SET minimum_pay_inr = -1 WHERE user_id = $1`, [
        userId,
      ]),
    ).rejects.toThrow(/candidate_private_pay_minimum_range/);
  });

  it('refuses the same skill twice on a profile, whatever the letter case', async () => {
    const userId = await newUser('skills@example.test');
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO candidate_profiles (user_id, full_name, confirmed_at) VALUES ($1, 'A B', now()) RETURNING id`,
      [userId],
    );
    const profileId = (rows[0] as { id: number }).id;
    const add = (name: string) =>
      pool.query(
        `INSERT INTO candidate_skills (candidate_profile_id, name, position, origin) VALUES ($1, $2, 0, 'candidate')`,
        [profileId, name],
      );
    await add('SQL');
    await expect(add('sql')).rejects.toThrow(/candidate_skills_name_unique/);
    // A removed skill does not block adding it again.
    await pool.query(`UPDATE candidate_skills SET deleted_at = now()`);
    await add('sql');
  });

  it('keeps a voice intro between 20 and 60 seconds, one live recording per user', async () => {
    const userId = await newUser('voice@example.test');
    const add = (seconds: number) =>
      pool.query(
        `INSERT INTO voice_intros (user_id, storage_key, content_type, byte_size, duration_seconds)
         VALUES ($1, 'voice/x/a.webm', 'audio/webm', 1000, $2)`,
        [userId, seconds],
      );
    await expect(add(19)).rejects.toThrow(/voice_intros_duration_range/);
    await expect(add(61)).rejects.toThrow(/voice_intros_duration_range/);
    await add(42);
    await expect(add(30)).rejects.toThrow(/voice_intros_one_live_per_user/);
  });

  it('accepts only known resume sources and parse states', async () => {
    const userId = await newUser('resume@example.test');
    await expect(
      pool.query(
        `INSERT INTO resume_files (user_id, source, storage_key, byte_size) VALUES ($1, 'docx', 'resumes/x/a', 10)`,
        [userId],
      ),
    ).rejects.toThrow(/resume_files_source_valid/);
    await expect(
      pool.query(
        `INSERT INTO resume_files (user_id, source, storage_key, byte_size, parse_status) VALUES ($1, 'pdf', 'resumes/x/a', 10, 'maybe')`,
        [userId],
      ),
    ).rejects.toThrow(/resume_files_parse_status_valid/);
  });
});
