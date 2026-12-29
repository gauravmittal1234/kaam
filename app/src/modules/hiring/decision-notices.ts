import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { getConfig } from '@/lib/config';
import { getPool, type DbOrTx } from '@/lib/db';
import { enqueueIn, enqueueUnique } from '@/lib/jobs/queue';
import { companyIsReviewedSql } from '@/modules/companies';
import { lockCompanyRoles, ROLES_CHANGED_JOB } from '@/modules/roles';
import { NoticeInDoubt } from '@/ports/notify';
import { getPorts } from '@/ports/registry';
import { inTransaction } from './queries';
import { closeCompanyPostedRoles } from './role-queries';

/**
 * Emails to a hiring person about what Rolish decided: their company was approved, declined or
 * put on hold while it waited for review, or a name they asked for was settled. Everyone who waited
 * hears once for each decision, at the address they sign in with, which a code has proven.
 *
 * An email names no company and gives no reason: the page it leads to says the rest.
 */

export const HIRING_DECISION_JOB = 'hiring.decision';

type CompanyDecision = 'approved' | 'on_hold' | 'declined';
type HeldNameDecision = 'attached' | 'created' | 'refused';

const NOTICE: Record<
  CompanyDecision | HeldNameDecision,
  { subject: string; body: string; path: string }
> = {
  approved: {
    subject: 'your company is approved',
    body: 'We have looked at your company and approved it. Candidates can now apply to your open roles through Rolish, and their pitches reach you there.',
    path: '/hiring',
  },
  on_hold: {
    subject: 'your company is on hold',
    body: 'We looked at your company and have not approved it. It is on hold while we check its details. For now you cannot see applications, write to candidates or post roles. Nothing has been deleted.',
    path: '/hiring',
  },
  declined: {
    subject: 'we did not accept your company',
    body: 'We looked at your company and did not accept it. You cannot see applications, write to candidates or post roles, and your open roles are closed. If you work somewhere else, leave this company on the Company page and check your address there.',
    path: '/hiring',
  },
  attached: {
    subject: 'you can start hiring',
    body: 'We have looked at the company you asked to add, and your email domain now belongs to it. Check your work email once more to start.',
    path: '/hiring/verify',
  },
  created: {
    subject: 'you can start hiring',
    body: 'We have looked at the company you asked to add, and it is now on Rolish. Check your work email once more to start.',
    path: '/hiring/verify',
  },
  refused: {
    subject: 'we did not accept the company you asked to add',
    body: 'We have looked at the company you asked to add and did not accept it for your email domain. If you work somewhere else, you can use your address there.',
    path: '/hiring/verify',
  },
};

/** Inside the decision's own transaction: a decision that is saved always has its emails. */
async function queueNotices(tx: DbOrTx, insert: ReturnType<typeof sql>): Promise<void> {
  const { rows } = await tx.execute<{ id: number }>(
    sql`${insert} ON CONFLICT DO NOTHING RETURNING id`,
  );
  for (const { id } of rows) await enqueueIn(tx, HIRING_DECISION_JOB, { noticeId: id });
}

/** For everyone whose work email is checked at a company that waited for review. */
export function tellCompanyDecision(
  tx: DbOrTx,
  companyId: number,
  decision: CompanyDecision,
): Promise<void> {
  return queueNotices(
    tx,
    sql`INSERT INTO hiring_decision_notices (user_id, company_id, decision)
      SELECT id, company_id, ${decision} FROM users
      WHERE company_id = ${companyId} AND kind = 'hiring' AND is_work_email_verified
        AND deleted_at IS NULL
      ORDER BY id`,
  );
}

/** For everyone whose waiting request for this domain is settled. Call before settling them. */
export function tellHeldDecision(
  tx: DbOrTx,
  emailDomain: string,
  decision: HeldNameDecision,
): Promise<void> {
  return queueNotices(
    tx,
    sql`INSERT INTO hiring_decision_notices (user_id, held_company_id, decision)
      SELECT h.user_id, h.id, ${decision} FROM held_companies h
      JOIN users u ON u.id = h.user_id AND u.deleted_at IS NULL
      WHERE h.email_domain = ${emailDomain} AND h.status = 'waiting'
      ORDER BY h.id`,
  );
}

/**
 * A hold on a company nobody has reviewed is the answer to its wait. A company that was
 * already approved did not wait, so its hold is not told here. A declined one also has its
 * open roles closed.
 */
export async function tellHoldOfWaitingCompany(companyId: number): Promise<void> {
  const closed = await inTransaction(async (tx) => {
    const { rows } = await tx.execute<{ hold_reason: string }>(
      sql`SELECT hold_reason FROM companies WHERE id = ${companyId} AND deleted_at IS NULL
        AND held_at IS NOT NULL AND created_by_user_id IS NOT NULL AND reviewed_at IS NULL`,
    );
    if (!rows[0]) return 0;
    const isDeclined = rows[0].hold_reason === 'declined';
    await tellCompanyDecision(tx, companyId, isDeclined ? 'declined' : 'on_hold');
    if (!isDeclined) return 0;
    await lockCompanyRoles(tx, companyId);
    return closeCompanyPostedRoles(tx, companyId, new Date());
  });
  if (closed > 0) await enqueueUnique(ROLES_CHANGED_JOB);
}

/** Only while it is still true, and only if no other run has taken it. */
const CLAIM = `UPDATE hiring_decision_notices n SET sent_at = now(), updated_at = now()
  FROM users u
  WHERE n.id = $1 AND n.sent_at IS NULL
    AND u.id = n.user_id AND u.kind = 'hiring' AND u.deleted_at IS NULL
    AND CASE WHEN n.company_id IS NOT NULL
      THEN u.is_work_email_verified AND u.company_id = n.company_id
        AND EXISTS (SELECT 1 FROM companies c WHERE c.id = n.company_id AND c.deleted_at IS NULL
          AND CASE n.decision WHEN 'approved' THEN ${companyIsReviewedSql('c')}
            WHEN 'declined' THEN c.hold_reason = 'declined'
            ELSE c.held_at IS NOT NULL AND c.hold_reason <> 'declined' END)
      ELSE NOT u.is_work_email_verified
        AND EXISTS (SELECT 1 FROM held_companies h
          WHERE h.id = n.held_company_id AND h.status = n.decision) END
  RETURNING n.decision, u.email`;

const payloadSchema = z.object({ noticeId: z.number().int().positive() });

/**
 * Run by the worker. The row is marked before the email goes, and unmarked only when it
 * certainly did not go: then the job tries again, and nobody is told the same thing twice.
 */
export async function sendDecisionNotice(payload: unknown): Promise<void> {
  const { noticeId } = payloadSchema.parse(payload);
  const { rows } = await getPool().query<{ decision: keyof typeof NOTICE; email: string }>(CLAIM, [
    noticeId,
  ]);
  const claimed = rows[0];
  if (!claimed) return;
  const { appName, appUrl } = getConfig();
  const { subject, body, path } = NOTICE[claimed.decision];
  try {
    await getPorts().notify.send({
      channel: 'email',
      to: claimed.email,
      subject: `${appName}: ${subject}`,
      body: `${body}\n\n${appUrl}${path}`,
    });
  } catch (error) {
    if (!(error instanceof NoticeInDoubt)) {
      await getPool().query(
        'UPDATE hiring_decision_notices SET sent_at = NULL, updated_at = now() WHERE id = $1',
        [noticeId],
      );
    }
    throw error;
  }
}
