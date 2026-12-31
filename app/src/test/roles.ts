import { getPool } from '@/lib/db';
import { detectEngagement } from '@/modules/roles/engagement';

/** Fictional companies and open postings written straight to the tables, for tests. */

export async function addCompany(
  name: string,
  options: { createdBy?: number; domain?: string } = {},
): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO companies (name, created_by_user_id, email_domain) VALUES ($1, $2, $3) RETURNING id`,
    [name, options.createdBy ?? null, options.domain ?? null],
  );
  return (rows[0] as { id: number }).id;
}

let made = 0;

export async function addOpenRole(input: {
  companyId: number;
  title: string;
  provider?: string;
  /** Null: no city named. */
  city?: string | null;
  /** Outside India, as the posting writes it: "London, UK". Then there is no city in India. */
  abroad?: string;
  isRemoteIndia?: boolean;
  employmentType?: string | null;
  /** Default: what the employment type says. */
  engagement?: 'full_time' | 'contract' | 'project' | null;
  pay?: { min: number | null; max: number | null; currency?: string; interval?: string };
  postedAt?: Date;
  isClosed?: boolean;
  duplicateOf?: number;
}): Promise<number> {
  made += 1;
  const { pay } = input;
  const employmentType = input.employmentType === undefined ? 'Full-time' : input.employmentType;
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO roles (company_id, provider, external_id, title, employment_type, is_remote, india_fit,
       description_text, apply_url, posted_at, pay_min, pay_max, pay_currency, pay_interval,
       content_hash, duplicate_of_role_id, first_seen_at, last_seen_at, closed_at, engagement)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'Work.', $8, $9, $10, $11, $12, $13, repeat('0', 64), $14,
       now(), now(), $15, $16) RETURNING id`,
    [
      input.companyId,
      input.provider ?? 'greenhouse',
      `made-${made}`,
      input.title,
      employmentType,
      input.isRemoteIndia ?? false,
      input.abroad ? 'elsewhere' : input.isRemoteIndia ? 'remote_india' : 'india',
      `https://jobs.example.test/${made}`,
      input.postedAt ?? new Date('2026-12-01T00:00:00Z'),
      pay?.min ?? null,
      pay?.max ?? null,
      pay ? (pay.currency ?? 'INR') : null,
      pay ? (pay.interval ?? 'year') : null,
      input.duplicateOf ?? null,
      input.isClosed ? new Date() : null,
      input.engagement !== undefined
        ? input.engagement
        : detectEngagement({ title: '', employmentType }).engagement,
    ],
  );
  const id = (rows[0] as { id: number }).id;
  if (input.abroad) {
    await getPool().query(
      `INSERT INTO role_locations (role_id, name, india_city, is_india, position) VALUES ($1, $2, NULL, false, 0)`,
      [id, input.abroad],
    );
    return id;
  }
  const city = input.city === undefined ? 'Bengaluru' : input.city;
  if (city) {
    await getPool().query(
      `INSERT INTO role_locations (role_id, name, india_city, is_india, position) VALUES ($1, $2, $2, true, 0)`,
      [id, city],
    );
  }
  return id;
}
