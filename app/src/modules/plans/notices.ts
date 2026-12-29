import { getConfig } from '@/lib/config';
import { first, sqlPool } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { paymentsMode } from '@/lib/payments-mode';
import { getPorts } from '@/ports/registry';
import type { PassRow } from './passes';
import { formatRupees, lastDayOf, planName, testMark } from './words';

/** Emails about a pass, to who paid. One that cannot be sent is logged and undoes nothing. */

const DAYS_TO_ARRIVE = 'Banks usually take 5 to 7 working days.';

export const tellPaid = (pass: PassRow) =>
  tell(pass, {
    subject: `Your ${planName(pass)} is on`,
    text: `We received ${formatRupees(pass.pricePaise)}${testMark(paymentsMode())}. Your pass is on until the end of ${lastDayOf(pass)}. It ends by itself: it does not renew, and nothing more is charged. Your receipt is on its page.`,
  });

export const tellReturned = (pass: PassRow) =>
  tell(pass, {
    subject: 'Your payment came too late, and goes back',
    text: `Your payment of ${formatRupees(pass.pricePaise)}${testMark(paymentsMode())} arrived after the purchase was closed, so no pass was started. All of it goes back to you. ${DAYS_TO_ARRIVE}`,
  });

export const tellRefundAnswer = (pass: PassRow, refundPaise: number) =>
  tell(
    pass,
    refundPaise > 0
      ? {
          subject: `${formatRupees(refundPaise)} goes back to you`,
          text: `We are giving back ${formatRupees(refundPaise)} of the ${formatRupees(pass.pricePaise)} you paid${testMark(paymentsMode())}, and the pass has ended. ${DAYS_TO_ARRIVE} Everything you made stays, and what is free goes on.`,
        }
      : {
          subject: 'About the refund you asked for',
          text: `We looked at your request and are not giving money back for this pass. It stays on until the end of ${lastDayOf(pass)}. If you think that is wrong, reply to this email and tell us why.`,
        },
  );

export const tellEnding = (pass: PassRow) =>
  tell(pass, {
    subject: `Your ${planName(pass)} ends on ${lastDayOf(pass)}`,
    text: `Nothing renews and nothing is charged. What you made stays yours to open and use, and what is free each month goes on. If you want more after that day, you can buy another pass whenever you like.`,
  });

async function tell(pass: PassRow, { subject, text }: { subject: string; text: string }) {
  try {
    const person = first(
      await sqlPool().query<{ email: string }>(
        'SELECT email FROM users WHERE id = $1 AND deleted_at IS NULL',
        [pass.userId],
      ),
    );
    if (!person) return;
    const { appName, appUrl } = getConfig();
    const path = `${pass.companyId === null ? '' : '/hiring'}/plans/passes/${pass.id}`;
    await getPorts().notify.send({
      channel: 'email',
      to: person.email,
      subject,
      body: `${text}\n\nOpen it: ${appUrl}${path}\n\n${appName}`,
    });
  } catch (error) {
    getLogger().warn('plans.notice_not_sent', { passId: pass.id, err: error });
  }
}
