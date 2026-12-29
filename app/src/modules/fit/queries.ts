import { first, sqlPool, type Sql } from '@/lib/db/tx';

/** Pages for one job. Every query about a person's own takes the person as well as the page. */

export interface FitRow {
  id: number;
  user_id: number;
  role_id: number | null;
  role_title: string;
  company_name: string;
  draft: unknown;
  read_key: string;
  token: string | null;
  published_at: Date | null;
  content: unknown;
  content_hash: string | null;
  file_key: string | null;
  updated_at: Date;
}

export const loadOwn = async (userId: number, pageId: number, db: Sql = sqlPool()) =>
  first(
    await db.query<FitRow>('SELECT * FROM fit_pages WHERE id = $1 AND user_id = $2', [
      pageId,
      userId,
    ]),
  );

export const lockOwn = async (tx: Sql, userId: number, pageId: number) =>
  first(
    await tx.query<FitRow>('SELECT * FROM fit_pages WHERE id = $1 AND user_id = $2 FOR UPDATE', [
      pageId,
      userId,
    ]),
  );

export const findForRole = async (userId: number, roleId: number, db: Sql = sqlPool()) =>
  first(
    await db.query<{ id: number; is_live: boolean; token: string | null }>(
      `SELECT id, published_at IS NOT NULL AS is_live, token
         FROM fit_pages WHERE user_id = $1 AND role_id = $2`,
      [userId, roleId],
    ),
  );

export async function insertPage(
  page: {
    userId: number;
    roleId: number;
    roleTitle: string;
    companyName: string;
    draft: unknown;
    readKey: string;
  },
  tx: Sql,
): Promise<number> {
  const { rows } = await tx.query<{ id: number }>(
    `INSERT INTO fit_pages (user_id, role_id, role_title, company_name, draft, read_key)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id, role_id) DO UPDATE SET updated_at = now()
     RETURNING id`,
    [
      page.userId,
      page.roleId,
      page.roleTitle.slice(0, 300),
      page.companyName.slice(0, 300),
      JSON.stringify(page.draft),
      page.readKey,
    ],
  );
  return rows[0]!.id;
}

export async function saveDraft(
  tx: Sql,
  pageId: number,
  draft: unknown,
  readKey: string | null = null,
): Promise<void> {
  await tx.query(
    `UPDATE fit_pages SET draft = $2, read_key = COALESCE($3, read_key), updated_at = now()
      WHERE id = $1`,
    [pageId, JSON.stringify(draft), readKey],
  );
}

export async function putUp(
  tx: Sql,
  pageId: number,
  copy: { token: string; content: unknown; hash: string; fileKey: string | null },
): Promise<void> {
  await tx.query(
    `UPDATE fit_pages SET token = $2, content = $3, content_hash = $4, file_key = $5,
            published_at = now(), updated_at = now()
      WHERE id = $1`,
    [pageId, copy.token, JSON.stringify(copy.content), copy.hash, copy.fileKey],
  );
}

export async function takeDown(tx: Sql, pageId: number): Promise<void> {
  await tx.query(
    `UPDATE fit_pages SET published_at = NULL, content = NULL, content_hash = NULL,
            file_key = NULL, updated_at = now()
      WHERE id = $1`,
    [pageId],
  );
}

export async function removePage(tx: Sql, pageId: number): Promise<void> {
  await tx.query('DELETE FROM fit_pages WHERE id = $1', [pageId]);
}

export interface FitListRow {
  id: number;
  role_title: string;
  company_name: string;
  is_live: boolean;
  is_open: boolean;
  views: number;
  last_viewed_at: Date | null;
  updated_at: Date;
}

export async function listOwn(userId: number): Promise<FitListRow[]> {
  const { rows } = await sqlPool().query<FitListRow>(
    `SELECT f.id, f.role_title, f.company_name, f.published_at IS NOT NULL AS is_live,
            COALESCE(r.closed_at IS NULL, false) AS is_open, f.updated_at,
            v.views, v.last_viewed_at
       FROM fit_pages f
       LEFT JOIN roles r ON r.id = f.role_id
       CROSS JOIN LATERAL (
         SELECT count(*)::int AS views, max(viewed_at) AS last_viewed_at
           FROM fit_page_views WHERE page_id = f.id
       ) v
      WHERE f.user_id = $1
      ORDER BY f.updated_at DESC, f.id DESC
      LIMIT 200`,
    [userId],
  );
  return rows;
}

export async function countViews(
  pageId: number,
  db: Sql = sqlPool(),
): Promise<{ count: number; last: Date | null }> {
  const { rows } = await db.query<{ count: number; last: Date | null }>(
    'SELECT count(*)::int AS count, max(viewed_at) AS last FROM fit_page_views WHERE page_id = $1',
    [pageId],
  );
  return rows[0]!;
}

export async function insertView(tx: Sql, pageId: number, now: Date): Promise<void> {
  await tx.query('INSERT INTO fit_page_views (page_id, viewed_at) VALUES ($1, $2)', [pageId, now]);
}

/**
 * A page that is up, by its address. Not one of a person who left, nor of one whose page on the
 * web Rolish took down.
 */
export const findLive = async (token: string) =>
  first(
    await sqlPool().query<Pick<FitRow, 'id' | 'user_id' | 'content' | 'file_key'>>(
      `SELECT f.id, f.user_id, f.content, f.file_key
         FROM fit_pages f JOIN users u ON u.id = f.user_id AND u.deleted_at IS NULL
        WHERE f.token = $1 AND f.published_at IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM resume_pages p WHERE p.user_id = f.user_id AND p.blocked_at IS NOT NULL
          )`,
      [token],
    ),
  );

/** The address of a pitch's case study, while anybody with the link can open it. */
export async function findLiveCase(userId: number, pitchId: number): Promise<string | null> {
  const { rows } = await sqlPool().query<{ page_token: string }>(
    `SELECT page_token FROM pitch_outreach
      WHERE pitch_id = $1 AND user_id = $2 AND is_page_enabled AND page_published_at IS NOT NULL`,
    [pitchId, userId],
  );
  return rows[0]?.page_token ?? null;
}

/** The job behind a pitch, and what page there is for it. */
export async function findForPitch(userId: number, pitchId: number) {
  const { rows } = await sqlPool().query<{
    role_id: number;
    id: number | null;
    is_live: boolean;
    token: string | null;
  }>(
    `SELECT p.role_id, f.id, f.published_at IS NOT NULL AS is_live, f.token
       FROM pitches p LEFT JOIN fit_pages f ON f.user_id = p.user_id AND f.role_id = p.role_id
      WHERE p.id = $2 AND p.user_id = $1`,
    [userId, pitchId],
  );
  return rows[0] ?? null;
}

export async function countRunsSince(userId: number, since: Date, db: Sql = sqlPool()) {
  const { rows } = await db.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM fit_runs WHERE user_id = $1 AND created_at > $2',
    [userId, since],
  );
  return rows[0]?.count ?? 0;
}
export async function insertRun(userId: number, now: Date, db: Sql): Promise<void> {
  await db.query('INSERT INTO fit_runs (user_id, created_at) VALUES ($1, $2)', [userId, now]);
}

export async function listFileKeys(userId: number): Promise<string[]> {
  const { rows } = await sqlPool().query<{ file_key: string }>(
    'SELECT file_key FROM fit_pages WHERE user_id = $1 AND file_key IS NOT NULL',
    [userId],
  );
  return rows.map((row) => row.file_key);
}
