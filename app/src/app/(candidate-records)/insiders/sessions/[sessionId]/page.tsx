import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getSession, isBookingOn, type SessionDetail } from '@/modules/insiders';
import {
  AbsentButton,
  AskToMoveButton,
  CancelButton,
  DisputeButton,
  FeedbackForm,
  insiderStyles as styles,
  LinkForm,
  MovePanel,
  PayPanel,
  ReportForm,
  StatusBadge,
  TestMoney,
} from '@/modules/insiders/components';
import { BOOKING_OFF, formatPaise } from '@/modules/insiders/constants';
import { PAYOUT_POLICY, REFUND_POLICY } from '@/modules/insiders/policy';
import { formatTime, formatWhen } from '@/modules/insiders/schedule';
import { idFrom } from '../../ids';

export const metadata: Metadata = { title: 'Session', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** What happened, in a sentence, for a session that is no longer open. */
function outcome(session: SessionDetail): string | null {
  const isCandidate = session.side === 'candidate';
  const paise = session.settledPaise;
  const money =
    paise === null
      ? ''
      : isCandidate
        ? paise > 0
          ? ` ${formatPaise(paise)} goes back to you.`
          : ' There is no refund.'
        : paise > 0
          ? ` ${formatPaise(paise)} was added to your balance.`
          : ' There is no payout.';
  switch (session.status) {
    case 'expired':
      return `This time was let go before it was booked.${paise ? money : ''}`;
    case 'cancelled': {
      const by =
        session.cancelledBy === 'rolish'
          ? 'Rolish'
          : session.cancelledBy === session.side
            ? 'You'
            : session.otherName;
      return `${by} cancelled this session.${money}`;
    }
    case 'candidate_no_show':
      return `${isCandidate ? 'You' : session.otherName} did not come.${money}`;
    case 'insider_no_show':
      return `${isCandidate ? session.otherName : 'You'} did not come.${money}`;
    case 'completed':
      return isCandidate ? 'This session took place.' : `This session took place.${money}`;
    default:
      return null;
  }
}

function joining(session: SessionDetail): string {
  switch (session.linkState) {
    case 'missing':
      return `${session.otherName} has not added a meeting link yet. We remind them the day before and an hour before.`;
    case 'waiting':
      return 'The meeting link is ready. It appears here an hour before the start.';
    default:
      return '';
  }
}

export default async function SessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const user = await requirePageUser('candidate');
  const sessionId = idFrom((await params).sessionId);
  const session = sessionId ? await getSession(user.id, sessionId) : null;
  if (!session) notFound();
  const id = session.sessionId;
  const isCandidate = session.side === 'candidate';
  const isOpen = session.status === 'confirmed';
  const ended = outcome(session);
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title={`Session with ${session.otherName}`}
          subtitle={`${session.roleTitle}, ${session.companyName}`}
          actions={<StatusBadge session={session} />}
        />
        <div className={styles.section}>
          <dl className={styles.facts}>
            <dt>When</dt>
            <dd data-testid="session-when">{formatWhen(session.startsAt)} IST</dd>
            <dt>Length</dt>
            <dd>{session.minutes} minutes</dd>
            <dt>{isCandidate ? 'Price' : 'Your payout'}</dt>
            <dd>{formatPaise(session.pricePaise ?? session.payoutPaise ?? 0)}</dd>
          </dl>
          {session.note ? (
            <div>
              <p className={styles.small}>
                {isCandidate
                  ? 'You want to talk about'
                  : `${session.otherName} wants to talk about`}
              </p>
              <p className={styles.text}>{session.note}</p>
            </div>
          ) : null}
          {ended ? <p data-testid="session-outcome">{ended}</p> : null}
          {session.isUnderReview ? (
            <p className={styles.notice}>
              <Icon name="info" size="sm" />
              <span>
                A person at Rolish is looking at this session. Nothing is settled until they are
                done.
              </span>
            </p>
          ) : null}
          <TestMoney />
        </div>

        {session.status === 'held' ? (
          <div className={styles.section}>
            <h3>Pay to book this time</h3>
            {session.isPaymentChecking ? (
              <p>We are checking your payment. Your time is kept until we know.</p>
            ) : (
              <>
                <p>
                  Kept for you until{' '}
                  {session.holdExpiresAt ? formatTime(session.holdExpiresAt) : 'soon'} IST.
                </p>
                {isBookingOn() ? (
                  <PayPanel sessionId={id} pricePaise={session.pricePaise ?? 0} />
                ) : (
                  <p>{BOOKING_OFF}</p>
                )}
              </>
            )}
          </div>
        ) : null}

        {session.canSetLink ? (
          <div className={styles.section}>
            <h3>Where you will meet</h3>
            <LinkForm sessionId={id} link={session.meetingLink} />
            <p className={styles.small}>
              {session.otherName} sees the link from an hour before the start until half an hour
              after the end.
            </p>
          </div>
        ) : null}
        {isOpen && isCandidate && session.linkState !== 'closed' ? (
          <div className={styles.section}>
            <h3>Joining</h3>
            {session.meetingLink ? (
              <>
                <div>
                  <ButtonLink
                    href={session.meetingLink}
                    variant="primary"
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    prefetch={false}
                  >
                    Join the meeting
                  </ButtonLink>
                </div>
                <p className={styles.small}>
                  Opens {session.linkHost}, a site outside Rolish. {session.otherName} added this
                  link. Do not record the conversation.
                </p>
              </>
            ) : (
              <p>{joining(session)}</p>
            )}
          </div>
        ) : null}

        {session.canGiveFeedback ? (
          <div className={styles.section}>
            <h3>How did it go?</h3>
            <FeedbackForm sessionId={id} />
          </div>
        ) : null}
        {session.hasFeedback ? (
          <div className={styles.section}>
            <p className={styles.done}>Thank you. Your feedback was sent to Rolish.</p>
          </div>
        ) : null}

        {session.canSayAbsent || session.otherSaidAbsent || session.youSaidAbsent ? (
          <div className={styles.section}>
            {session.otherSaidAbsent && isOpen ? (
              <>
                <p>{session.otherName} says you did not come.</p>
                {session.isUnderReview ? null : <DisputeButton sessionId={id} />}
              </>
            ) : null}
            {session.youSaidAbsent && isOpen ? (
              <p>
                You said that {session.otherName} did not come. If they do not object, this is
                settled 24 hours after you said it.
              </p>
            ) : null}
            {session.canSayAbsent ? (
              <AbsentButton sessionId={id} other={session.otherName} />
            ) : null}
          </div>
        ) : null}

        {session.canCancel || session.canMove ? (
          <div className={styles.section}>
            <h3>Change or cancel</h3>
            {session.isMoveRequested ? (
              <p className={styles.notice}>
                <Icon name="info" size="sm" />
                <span>
                  {isCandidate
                    ? `${session.otherName} cannot make this time. Pick another one, or cancel for a full refund.`
                    : `You asked ${session.otherName} to pick another time. Until they do, the session stays as it is.`}
                </span>
              </p>
            ) : null}
            {session.canMove ? (
              <MovePanel
                sessionId={id}
                slots={session.moveSlots}
                movesLeft={session.movesLeft}
                isAsked={session.isMoveRequested}
              />
            ) : null}
            {session.canAskToMove ? <AskToMoveButton sessionId={id} /> : null}
            {session.canCancel ? (
              <CancelButton
                sessionId={id}
                outcome={
                  isCandidate
                    ? `You get ${formatPaise(session.refundIfCancelledPaise ?? 0)} of ${formatPaise(session.pricePaise ?? 0)} back.`
                    : 'The candidate gets a full refund, and you get no payout.'
                }
              />
            ) : null}
          </div>
        ) : null}

        <div className={styles.section}>
          <h3>{isCandidate ? 'Refunds' : 'Payouts'}</h3>
          <ul className={styles.policy}>
            {(isCandidate ? REFUND_POLICY : PAYOUT_POLICY).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <div className={styles.section}>
          <ReportForm sessionId={id} />
        </div>
      </Card>
      <div>
        <ButtonLink href="/insiders/sessions" variant="quiet" size="sm">
          My sessions
        </ButtonLink>
      </div>
    </div>
  );
}
