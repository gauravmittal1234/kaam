import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Frame,
  Icon,
  PageHeader,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  getSession,
  isBookingOn,
  PAYMENT_RESULTS,
  paymentsMode,
  type PaymentResult,
  type SessionDetail,
} from '@/modules/insiders';
import {
  AbsentButton,
  AskToMoveButton,
  CancelButton,
  DisputeButton,
  FeedbackForm,
  insiderStyles as styles,
  LinkForm,
  MovePanel,
  NotOpenYet,
  PayPanel,
  ReportForm,
  StatusBadge,
} from '@/modules/insiders/components';
import {
  BOOKING_OFF,
  formatPaise,
  testMark,
  type SessionStatus,
} from '@/modules/insiders/constants';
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

/** Over, but nobody has said what happened: what is missing, and what can be done. */
function waitingFor(session: SessionDetail): string | null {
  if (!session.waitsFor) return null;
  if (session.side === 'insider') {
    const why =
      session.waitsFor === 'move_unanswered'
        ? 'You asked to move this session and no new time was picked.'
        : 'No meeting link was added to this session.';
    return `${why} Nothing is settled until ${session.otherName} says what happened or a person at Rolish has looked.`;
  }
  const isMove = session.waitsFor === 'move_unanswered';
  const why = isMove
    ? `${session.otherName} asked to move this session and no new time was picked.`
    : `${session.otherName} did not add a meeting link to this session.`;
  const orCancel = isMove && session.canCancel ? ' You can still cancel for a full refund.' : '';
  return `${why}${orCancel} If it took place, give your feedback. If ${session.otherName} did not come, say so. Otherwise a person at Rolish decides. Nothing is settled until then.`;
}

/** What is said after coming back from the payment page. */
const AFTER_PAYING: Record<PaymentResult, string> = {
  booked: 'Your payment arrived and this session is booked.',
  returned:
    'Your payment arrived after the time was let go, so nothing was booked. All of it goes back to you.',
  checking: 'We are checking your payment. This page shows the answer in a minute or two.',
  failed: 'The payment did not go through and nothing was booked. You can try again.',
  cancelled: 'You came back without paying. Your time is still kept for now.',
};

/** Only said while it still fits what the session has become. */
function newsOf(asked: string | string[] | undefined, status: SessionStatus): string | null {
  const result = PAYMENT_RESULTS.find((name) => name === asked);
  if (!result) return null;
  const fits = {
    booked: status === 'confirmed',
    returned: status === 'expired',
    checking: status === 'held',
    failed: status === 'held',
    cancelled: status === 'held',
  }[result];
  return fits ? AFTER_PAYING[result] : null;
}

export default async function SessionPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ payment?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const sessionId = idFrom((await params).sessionId);
  const session = sessionId ? await getSession(user.id, sessionId) : null;
  if (!session) notFound();
  const id = session.sessionId;
  const isCandidate = session.side === 'candidate';
  const isOpen = session.status === 'confirmed';
  const ended = outcome(session);
  const waiting = waitingFor(session);
  const isOn = isBookingOn();
  const mode = paymentsMode();
  const payment = (await searchParams).payment;
  const news = isCandidate ? newsOf(payment, session.status) : null;
  const hasNews = session.note || ended || session.isUnderReview || waiting;
  return (
    <Stack>
      <PageHeader
        back={{ href: '/insiders/sessions', label: 'My sessions' }}
        title={`Session with ${session.otherName}`}
        subtitle={`${session.roleTitle}, ${session.companyName}`}
        actions={<StatusBadge session={session} />}
      />
      <NotOpenYet mode={mode} />
      {news ? (
        <p className={styles.notice} role="status" data-testid="payment-news">
          <Icon name="info" size="sm" />
          <span>{news}</span>
        </p>
      ) : null}
      <Frame
        kind="rail"
        right={
          <>
            <Card>
              <CardHeader title={isCandidate ? 'Refunds' : 'Payouts'} />
              <CardBody>
                <ul className={styles.policy}>
                  {(isCandidate ? REFUND_POLICY : PAYOUT_POLICY).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </CardBody>
            </Card>
            <ReportForm sessionId={id} />
          </>
        }
      >
        <Card>
          <CardBody className={styles.cardStack}>
            <dl className={styles.facts}>
              <div>
                <dt>When</dt>
                <dd data-testid="session-when">{formatWhen(session.startsAt)} IST</dd>
              </div>
              <div>
                <dt>Length</dt>
                <dd>{session.minutes} minutes</dd>
              </div>
              <div>
                <dt>
                  {isCandidate ? 'Price' : 'Your payout'}
                  {testMark(mode)}
                </dt>
                <dd>{formatPaise(session.pricePaise ?? session.payoutPaise ?? 0)}</dd>
              </div>
            </dl>
            {hasNews ? (
              <>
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
                      A person at Rolish is looking at this session. Nothing is settled until they
                      are done.
                    </span>
                  </p>
                ) : null}
                {waiting && !session.isUnderReview ? (
                  <p className={styles.notice} data-testid="session-waiting">
                    <Icon name="info" size="sm" />
                    <span>{waiting}</span>
                  </p>
                ) : null}
              </>
            ) : null}
          </CardBody>

          {session.status === 'held' ? (
            <div className={styles.section}>
              <h2>Book this time{testMark(mode)}</h2>
              {session.isPaymentChecking || payment === 'checking' ? (
                <p>
                  {session.isPaymentCheckPaused
                    ? 'We did not hear back about your payment, and checking payments is paused for now. A person at Rolish has been given this. If the payment went through, you get this session or all of the money back.'
                    : 'We are checking your payment. Your time is kept until we know.'}
                </p>
              ) : (
                <>
                  <p>
                    Kept for you until{' '}
                    {session.holdExpiresAt ? formatTime(session.holdExpiresAt) : 'soon'} IST.
                  </p>
                  {isOn ? (
                    <PayPanel sessionId={id} pricePaise={session.pricePaise ?? 0} mode={mode} />
                  ) : (
                    <p>{BOOKING_OFF}</p>
                  )}
                </>
              )}
            </div>
          ) : null}

          {session.canSetLink ? (
            <div className={styles.section}>
              <h2>Where you will meet</h2>
              <LinkForm sessionId={id} link={session.meetingLink} />
              <p className={styles.small}>
                {session.otherName} sees the link from an hour before the start until half an hour
                after the end.
              </p>
            </div>
          ) : null}
          {isOpen && isCandidate && session.linkState !== 'closed' ? (
            <div className={styles.section}>
              <h2>Joining</h2>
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
              <h2>How did it go?</h2>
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
                  {session.canObject ? <DisputeButton sessionId={id} /> : null}
                  {session.youObjected ? (
                    <p>You said that you were there. A person at Rolish decides.</p>
                  ) : null}
                </>
              ) : null}
              {session.youSaidAbsent && isOpen ? (
                <p>
                  You said that {session.otherName} did not come.{' '}
                  {session.otherObjected
                    ? 'They say they were there. A person at Rolish decides.'
                    : session.isUnderReview || waiting
                      ? 'A person at Rolish looks at it before anything is settled.'
                      : 'If they do not object, this is settled 24 hours after you said it.'}
                </p>
              ) : null}
              {session.canSayAbsent ? (
                <AbsentButton sessionId={id} other={session.otherName} />
              ) : null}
            </div>
          ) : null}

          {session.canCancel || session.canMove ? (
            <div className={styles.section}>
              <h2>Change or cancel</h2>
              {session.isMoveRequested && !waiting ? (
                <p className={styles.notice}>
                  <Icon name="info" size="sm" />
                  <span>
                    {isCandidate
                      ? `${session.otherName} cannot make this time. ${session.canMove ? 'Pick another one, or cancel' : 'You can still cancel'} for a full refund.`
                      : `You asked ${session.otherName} to pick another time. Until they do, the session stays as it is.`}
                  </span>
                </p>
              ) : null}
              <div className={styles.choices}>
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
                    shownRefundPaise={session.refundIfCancelledPaise}
                    outcome={
                      isCandidate
                        ? `You get ${formatPaise(session.refundIfCancelledPaise ?? 0)} of ${formatPaise(session.pricePaise ?? 0)} back.`
                        : 'The candidate gets a full refund, and you get no payout.'
                    }
                  />
                ) : null}
              </div>
            </div>
          ) : null}
        </Card>
      </Frame>
    </Stack>
  );
}
