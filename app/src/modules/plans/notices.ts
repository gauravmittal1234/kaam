import { getConfig } from '@/lib/config';
import { first, sqlPool } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { paymentsMode } from '@/lib/payments-mode';
import { getPorts } from '@/ports/registry';
import type { EndReason } from './founding';
import { passPath, type PassRow } from './passes';
import { choosePath, FOUNDING } from './plans';
import { formatRupees, lastDayOf, planName, testMark } from './words';

/** Emails about a pass, to who paid or asked. One that cannot be sent is logged and undoes nothing. */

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

const FOUNDING_AFTER =
  'Nothing is charged then or later. What you made stays open to use, and what is free each month goes on.';

export const tellFoundingOn = (pass: PassRow, mayBeNamed: boolean) =>
  tell(pass, {
    subject: 'The founding offer is on for your team',
    text: `Your team has what two 90-day team passes add, until the end of ${lastDayOf(pass)}, and pays nothing. In return each applicant gets an answer within ${FOUNDING.replyDays} working days. ${
      mayBeNamed
        ? 'You said that Rolish may name your company. You can take that back on the plan page at any time.'
        : 'Rolish does not name your company. You can change that on the plan page.'
    } It ends by itself, and we write to you ${FOUNDING.remindDaysBefore} days before.`,
    path: '/hiring/plans',
  });

export const tellFoundingEnds = (pass: PassRow) =>
  tell(pass, {
    subject: `Your founding offer ends on ${lastDayOf(pass)}`,
    text: `The six months are nearly over. ${FOUNDING_AFTER} If your team wants more after that day, you can choose a pass whenever you like.`,
    path: '/hiring/plans',
  });

export const tellFoundingEnded = (pass: PassRow, reason: EndReason) =>
  tell(pass, {
    subject: 'Your founding offer has ended',
    text: `${WHY_ENDED[reason]} ${FOUNDING_AFTER} If you think this is wrong, reply to this email and a person at Rolish reads it.`,
    path: '/hiring/plans',
  });

const WHY_ENDED: Record<EndReason, string> = {
  no_replies: `We ended it today, because applicants waited longer than ${FOUNDING.replyDays} working days for an answer.`,
  company_asked: 'We ended it today, as your team asked.',
  misuse: 'We ended it today, because of how it was used.',
};

/** To somebody who asked while payments were not open. Once, whatever they had chosen. */
export const tellOnSale = (wish: { userId: number; companyId: number | null }) => {
  const audience = wish.companyId === null ? 'candidate' : 'hiring';
  return tell(
    { id: null, ...wish },
    {
      subject: 'You can buy a pass now',
      text: `You asked us to tell you when passes are on sale. They are, from today. You pay once and nothing renews. What is free each month stays free, and we do not write about this again.`,
      path: choosePath(audience),
    },
  );
};

async function tell(
  pass: Pick<PassRow, 'userId' | 'companyId'> & { id: number | null },
  { subject, text, path }: { subject: string; text: string; path?: string },
) {
  try {
    const person = first(
      await sqlPool().query<{ email: string }>(
        'SELECT email FROM users WHERE id = $1 AND deleted_at IS NULL',
        [pass.userId],
      ),
    );
    if (!person) return;
    const { appName, appUrl } = getConfig();
    const page = path ?? (pass.id === null ? '' : passPath(pass.id, pass.companyId));
    await getPorts().notify.send({
      channel: 'email',
      to: person.email,
      subject,
      body: `${text}\n\nOpen it: ${appUrl}${page}\n\n${appName}`,
    });
  } catch (error) {
    getLogger().warn('plans.notice_not_sent', { passId: pass.id, err: error });
  }
}
