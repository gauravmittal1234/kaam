import { inSqlTransaction } from '@/lib/db/tx';
import { registerEraseStep } from '@/modules/account-deletion';
import { notifyHiringTeam } from '@/modules/hiring';

interface Gone {
  source: string;
  status: string;
  roleTitle: string;
  companyId: number;
  madeByUserId: number;
}

/**
 * A deleted account: every offer made to the person or typed in by them. The team loses its
 * copy too, so it is told when that offer was still open or already accepted.
 */
registerEraseStep('offers', async ({ userId }) => {
  const gone = await inSqlTransaction(async (tx) => {
    await tx.query(
      `DELETE FROM offer_counters WHERE user_id = $1
         OR offer_id IN (SELECT id FROM offers WHERE candidate_user_id = $1)`,
      [userId],
    );
    const { rows } = await tx.query<Gone>(
      `DELETE FROM offers WHERE candidate_user_id = $1
       RETURNING source, status, role_title AS "roleTitle", company_id AS "companyId",
         made_by_user_id AS "madeByUserId"`,
      [userId],
    );
    return rows;
  });
  for (const offer of gone) {
    if (offer.source !== 'rolish' || !['open', 'accepted'].includes(offer.status)) continue;
    await notifyHiringTeam(
      { companyId: offer.companyId, userId: offer.madeByUserId },
      {
        subject: 'a candidate with an offer has left',
        body: `A candidate has deleted their account. The offer for “${offer.roleTitle}” that they had ${offer.status === 'accepted' ? 'accepted' : 'not answered yet'} is no longer on your list, and neither is their application.`,
        path: '/hiring',
      },
    );
  }
});
