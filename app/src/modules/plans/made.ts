import { sqlPool } from '@/lib/db/tx';
import { monthOf, type Owner } from './allowance';
import type { FeatureKey } from './plans';

/**
 * What somebody made with the things that are counted, by its own name: "Product Manager at
 * Acme". It is shown at a limit and on the plan page. It reads titles of the owner's own records
 * and changes nothing. A person a team invited is never named here.
 */

export interface Made {
  title: string;
  /** The company, or what became of it. */
  note: string;
  href: string | null;
}

const LINE = `title, note, href`;

/** `$1` is the owner. Each joins on the reference the use was counted under. */
const SOURCES: Record<FeatureKey, string> = {
  pitch: `SELECT 'pitch:' || p.id AS reference, r.title,
      c.name || CASE WHEN p.sent_at IS NOT NULL OR p.self_sent_on IS NOT NULL
        THEN ', sent' ELSE '' END AS note, '/pitches/' || p.id AS href
    FROM pitches p JOIN roles r ON r.id = p.role_id JOIN companies c ON c.id = p.company_id
    WHERE p.user_id = $1 AND p.deleted_at IS NULL`,
  prep: `SELECT 'prep:' || p.id AS reference, p.role_title AS title, p.company_name AS note,
      '/prep/' || p.id AS href
    FROM interview_preps p WHERE p.user_id = $1 AND p.deleted_at IS NULL`,
  practice_answer: `SELECT 'practice:' || a.id || again AS reference, a.question AS title,
      CASE WHEN again = '' THEN 'First try' ELSE 'Another try' END AS note,
      '/prep/practice/' || a.practice_session_id AS href
    FROM practice_answers a JOIN practice_sessions s ON s.id = a.practice_session_id
      CROSS JOIN (VALUES (''), (':again')) t(again)
    WHERE s.user_id = $1`,
  linkedin_rewrite: `SELECT u.reference, 'Your LinkedIn profile' AS title,
      'Headline, about and job lines' AS note, '/resume/linkedin' AS href
    FROM plan_uses u WHERE u.user_id = $1 AND u.feature = 'linkedin_rewrite'`,
  role_post: `SELECT 'role:' || r.id AS reference, r.title,
      CASE WHEN r.closed_at IS NULL THEN 'Open' ELSE 'Closed' END AS note,
      '/hiring/roles/' || r.id AS href
    FROM roles r WHERE r.company_id = $1 AND r.owner_user_id IS NULL`,
  scorecard_role: `SELECT 'role:' || r.id AS reference, r.title, 'Scorecard' AS note,
      '/hiring/roles/' || r.id AS href
    FROM roles r WHERE r.company_id = $1 AND r.owner_user_id IS NULL`,
  people_invite: `SELECT 'invitation:' || i.id AS reference,
      coalesce((i.card->>'title') || ' for ' || r.title, r.title) AS title,
      CASE i.status WHEN 'accepted' THEN 'Said yes' WHEN 'waiting' THEN 'Waiting for an answer'
        ELSE 'Answered' END AS note, '/hiring/people/invitations?open=' || i.id AS href
    FROM people_invitations i JOIN roles r ON r.id = i.role_id WHERE i.company_id = $1`,
};

/** This month's, newest first. What was deleted since is not in it. */
export async function listMade(
  owner: Owner,
  key: FeatureKey,
  { now = new Date(), limit = 3 }: { now?: Date; limit?: number } = {},
): Promise<Made[]> {
  const [column, id] =
    'userId' in owner
      ? (['user_id', owner.userId] as const)
      : (['company_id', owner.companyId] as const);
  const { rows } = await sqlPool().query<Made>(
    `SELECT ${LINE} FROM plan_uses used JOIN (${SOURCES[key]}) made USING (reference)
     WHERE used.${column} = $1 AND used.feature = $2 AND used.used_at >= $3
     ORDER BY used.id DESC LIMIT $4`,
    [id, key, monthOf(now).start, limit],
  );
  return rows;
}
