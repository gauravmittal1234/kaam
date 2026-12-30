import { sqlPool } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { READING_RULES, readPosting } from './read-posting';

/** Keeps `role_facts`: what fixed rules read in every open posting. No AI, no cost. */

const AT_ONCE = 200;

/** Reads the postings that are new or changed, or were read by older rules. Returns how many. */
export async function readNewPostings({
  most = 20_000,
  now = new Date(),
  signal,
}: { most?: number; now?: Date; signal?: AbortSignal } = {}): Promise<number> {
  let done = 0;
  while (done < most && !signal?.aborted) {
    const { rows } = await sqlPool().query<{
      id: number;
      title: string;
      text: string;
      hash: string;
    }>(
      `SELECT r.id, r.title, r.description_text AS text, r.content_hash AS hash
       FROM roles r LEFT JOIN role_facts f ON f.role_id = r.id
       WHERE r.closed_at IS NULL AND r.owner_user_id IS NULL AND r.provider <> 'direct'
         AND (f.role_id IS NULL OR f.content_hash <> r.content_hash OR f.rules <> $1)
       ORDER BY r.id LIMIT $2`,
      [READING_RULES, Math.min(AT_ONCE, most - done)],
    );
    if (rows.length === 0) break;
    const read = rows.map((row) => ({ ...row, ...readPosting(row.title, row.text) }));
    await sqlPool().query(
      `INSERT INTO role_facts (role_id, content_hash, rules, years_min, years_max, family, level, skills, created_at, updated_at)
       SELECT x.id, x.hash, $1, x.years, x.most, x.family, x.level,
              ARRAY(SELECT jsonb_array_elements_text(x.skills)), $3, $3
       FROM jsonb_to_recordset($2::jsonb) AS x(id int, hash text, years smallint, most smallint,
         family text, level smallint, skills jsonb)
       ON CONFLICT (role_id) DO UPDATE SET content_hash = excluded.content_hash,
         rules = excluded.rules, years_min = excluded.years_min, years_max = excluded.years_max,
         family = excluded.family, level = excluded.level, skills = excluded.skills,
         updated_at = excluded.updated_at`,
      [
        READING_RULES,
        JSON.stringify(
          read.map(({ id, hash, yearsMin, yearsMax, family, level, skills }) => ({
            ...{ id, hash, family, level, skills },
            years: yearsMin,
            most: yearsMax,
          })),
        ),
        now,
      ],
    );
    done += rows.length;
  }
  if (done > 0) getLogger().info('job_search.postings_read', { count: done });
  return done;
}
