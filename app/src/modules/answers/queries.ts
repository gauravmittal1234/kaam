import { sqlPool } from '@/lib/db/tx';
import type { CaseRecord } from './rates';

/**
 * Reads the records other modules keep and changes none. Only numbers and times leave this
 * file: no name, no address, no word of a pitch or a reply.
 *
 * One row for each pitch: the email of it and the application made from it are one case.
 * One the candidate sent themself is left out unless it is on Rolish, as nobody can see
 * whether it was answered.
 */
const CASES = `
  SELECT p.company_id AS "companyId", p.user_id AS "userId", m.sent_at AS "emailedAt",
         a.created_at AS "appliedAt", r.received_at AS "repliedAt",
         LEAST(a.replies_opened_at, e.occurred_at, w.created_at) AS "teamActedAt",
         EXISTS (
           SELECT 1 FROM outreach_events o
           WHERE o.pitch_id = p.id AND o.kind IN ('stage_changed', 'stage_followed')
             AND o.detail IN ('Interview', 'Offer', 'Not a fit')
         ) AS "isAnsweredByWord",
         CASE WHEN po.stage IN ('closed', 'withdrawn') THEN po.stage_changed_at END AS "endedAt",
         CASE WHEN m.is_readable THEN po.last_checked_at END AS "watchedUntil"
  FROM pitches p
  LEFT JOIN pitch_outreach po ON po.pitch_id = p.id
  LEFT JOIN applications a ON a.pitch_id = p.id
  LEFT JOIN LATERAL (
    SELECT min(o.sent_at) AS sent_at,
           -- One it cannot read is enough: the answer may be there.
           bool_and((o.mailbox_id IS NULL OR b.status = 'connected')
                    AND (o.settled_at IS NULL OR o.provider_thread_id IS NOT NULL)) AS is_readable
    FROM outreach_messages o LEFT JOIN mailboxes b ON b.id = o.mailbox_id
    WHERE o.pitch_id = p.id AND o.kind IN ('first', 'follow_up') AND o.status = 'sent'
      AND o.sent_at IS NOT NULL AND o.bounced_at IS NULL
  ) m ON true
  LEFT JOIN LATERAL (
    SELECT min(o.received_at) AS received_at FROM outreach_replies o
    WHERE o.pitch_id = p.id AND o.category NOT IN ('auto_reply', 'bounce')
  ) r ON true
  LEFT JOIN LATERAL (
    SELECT min(o.occurred_at) AS occurred_at FROM application_events o
    WHERE o.application_id = a.id AND o.kind = 'stage_changed' AND o.stage <> 'new'
  ) e ON true
  LEFT JOIN LATERAL (
    SELECT min(o.created_at) AS created_at FROM application_messages o
    WHERE o.application_id = a.id AND o.sender_side = 'hiring'
  ) w ON true
  WHERE p.deleted_at IS NULL AND (m.sent_at IS NOT NULL OR a.id IS NOT NULL)`;

export async function loadCompanyCases(companyId: number): Promise<CaseRecord[]> {
  const { rows } = await sqlPool().query<CaseRecord>(`${CASES} AND p.company_id = $1`, [companyId]);
  return rows;
}

export async function loadAllCases(): Promise<CaseRecord[]> {
  return (await sqlPool().query<CaseRecord>(CASES)).rows;
}

export async function loadCompanyNames(ids: number[]): Promise<{ id: number; name: string }[]> {
  const { rows } = await sqlPool().query<{ id: number; name: string }>(
    'SELECT id, name FROM companies WHERE id = ANY($1::int[]) AND deleted_at IS NULL',
    [ids],
  );
  return rows;
}
