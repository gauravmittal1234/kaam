import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackLink, ButtonLink, Card, Icon, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { shownName } from '@/lib/shown-name';
import {
  getInsider,
  getSession,
  getSessionNote,
  isBookingOn,
  PAYMENT_RESULTS,
  paymentsMode,
  type PaymentResult,
  type SessionDetail,
} from '@/modules/insiders';
import {
  AbsentButton,
  AskAbout,
  AskToMoveButton,
  CancelButton,
  DateStub,
  DisputeButton,
  FeedbackForm,
  insiderStyles as styles,
  LinkForm,
  meetStyles as meet,
  MovePanel,
  NotOpenYet,
  OtherFace,
  PayPanel,
  ReportForm,
  Rules,
  SessionNote,
  startsIn,
  StatusBadge,
  Steps,
  type Step,
} from '@/modules/insiders/components';
import {
  BOOKING_OFF,
  formatPaise,
  LINK_OPENS_MINUTES,
  testMark,
  type SessionStatus,
} from '@/modules/insiders/constants';
import {
  FREE_CANCEL_HOURS,
  isFreeToCancel,
  PAYOUT_POLICY,
  REFUND_POLICY,
  settlementFor,
} from '@/modules/insiders/policy';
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

/** The rest of it, with real times: what is behind, what is now, what comes. */
function stepsOf(session: SessionDetail, now: Date): Step[] {
  const { startsAt, endsAt, otherName } = session;
  const isCandidate = session.side === 'candidate';
  const minutesBefore = (minutes: number) => new Date(startsAt.getTime() - minutes * 60_000);
  const freeUntil = minutesBefore(FREE_CANCEL_HOURS * 60);
  const opens = minutesBefore(LINK_OPENS_MINUTES);
  const parts: { at: Date; when: string; what: string; isPast?: boolean }[] = [
    ...(session.status === 'held'
      ? [{ at: startsAt, when: 'Now', what: 'Pay, and the time is yours', isPast: false }]
      : []),
    ...(isCandidate
      ? [
          {
            at: freeUntil,
            when: `Until ${formatWhen(freeUntil)}`,
            what: 'You can cancel for a full refund',
          },
          { at: opens, when: formatWhen(opens), what: 'The meeting link appears on this page' },
        ]
      : [
          {
            at: startsAt,
            when: `Before ${formatWhen(opens)}`,
            what: 'Add where you will meet',
            isPast: Boolean(session.meetingLink),
          },
        ]),
    {
      at: endsAt,
      when: `${formatWhen(startsAt)} to ${formatTime(endsAt)}`,
      what: `You and ${otherName} talk`,
    },
    isCandidate
      ? {
          at: endsAt,
          when: 'After',
          what: 'You say how it went, and the session is closed',
          isPast: session.hasFeedback,
        }
      : {
          at: endsAt,
          when: 'After',
          what: `${formatPaise(session.payoutPaise ?? 0)} is added to your balance once it is settled`,
          isPast: false,
        },
  ];
  let hasNow = false;
  return parts.map(({ at, when, what, isPast = now >= at }) => {
    if (isPast) return { when, what, state: 'done' };
    const state = hasNow ? 'ahead' : 'now';
    hasNow = true;
    return { when, what, state };
  });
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
  const now = new Date();
  const isAhead = session.startsAt > now;
  const rule = ruleNow(session, now);
  const canChange = session.canCancel || session.canMove;
  const price = session.pricePaise ?? session.payoutPaise ?? 0;
  const isJoining = isOpen && isCandidate && session.linkState !== 'closed';
  const hasAbsence = session.canSayAbsent || session.otherSaidAbsent || session.youSaidAbsent;
  const hasMore =
    session.status === 'held' ||
    session.canSetLink ||
    session.canGiveFeedback ||
    session.hasFeedback ||
    hasAbsence;
  const canNote = session.status !== 'held' && session.status !== 'expired';
  const ownNote = canNote ? await getSessionNote(user.id, id) : '';
  const hasSteps = isOpen || session.status === 'held';
  // Not found once they stopped, paused, or may not be seen by this person any more.
  const insider = isCandidate && isOn ? await getInsider(user.id, session.insiderId) : null;
  return (
    <Stack>
      <BackLink href="/insiders/sessions" label="My sessions" />
      {news ? (
        <p className={styles.notice} role="status" data-testid="payment-news">
          <Icon name="info" size="sm" />
          <span>{news}</span>
        </p>
      ) : null}
      <article
        className={styles.ticket}
        data-over={(!isOpen && session.status !== 'held') || undefined}
      >
        <DateStub
          startsAt={session.startsAt}
          countdown={isOpen || session.status === 'held' ? startsIn(session.startsAt, now) : null}
        />
        <div className={styles.ticketIn}>
          <div className={styles.ticketWho}>
            <OtherFace session={session} size="lg" />
            <div>
              <h1>
                <span className="visually-hidden">Session with </span>
                {session.otherName}
              </h1>
              <p>
                {session.roleTitle}, {shownName(session.companyName)}
              </p>
            </div>
            <StatusBadge session={session} />
          </div>
          <p className={styles.ticketLine}>
            <span className="visually-hidden" data-testid="session-when">
              {formatWhen(session.startsAt)} IST
            </span>
            {session.minutes} minutes, India time. {isCandidate ? '' : 'You get '}
            {formatPaise(price)}
            {testMark(mode)}
          </p>
          {session.note ? (
            <div className={styles.agenda}>
              <p className={styles.small}>
                {isCandidate
                  ? 'You want to talk about'
                  : `${session.otherName} wants to talk about`}
              </p>
              <p className={styles.text}>{session.note}</p>
            </div>
          ) : null}
          {ended ? <p data-testid="session-outcome">{ended}</p> : null}
          {!isCandidate && session.settledPaise ? (
            <p>
              <ButtonLink href="/insiders/earnings">Earnings and payouts</ButtonLink>
            </p>
          ) : null}
          {session.isUnderReview ? (
            <p className={styles.notice}>
              <Icon name="info" size="sm" />
              <span>
                A person at Rolish is looking at this session. Nothing is settled until they are
                done.
              </span>
            </p>
          ) : null}
          {waiting && !session.isUnderReview ? (
            <p className={styles.notice} data-testid="session-waiting">
              <Icon name="info" size="sm" />
              <span>{waiting}</span>
            </p>
          ) : null}
          {session.isMoveRequested && canChange && !waiting ? (
            <p className={styles.notice} data-tone="needs">
              <Icon name="info" size="sm" />
              <span>
                {isCandidate
                  ? `${session.otherName} cannot make this time. ${session.canMove ? 'Pick another one, or cancel' : 'You can still cancel'} for a full refund.`
                  : `You asked ${session.otherName} to pick another time. Until they do, the session stays as it is.`}
              </span>
            </p>
          ) : null}
          {isJoining && !session.meetingLink ? <p>{joining(session)}</p> : null}
          {isJoining || canChange ? (
            <div className={styles.ticketDo}>
              {isJoining && session.meetingLink ? (
                <ButtonLink
                  href={session.meetingLink}
                  variant="primary"
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  prefetch={false}
                >
                  Join the meeting
                </ButtonLink>
              ) : null}
              {isOpen && isAhead ? (
                <a
                  className={styles.calendarLink}
                  href={calendarFile(session)}
                  download={`rolish-session-${id}.ics`}
                >
                  <Icon name="calendar" size="sm" />
                  Add to calendar
                </a>
              ) : null}
              {session.canMove ? (
                <MovePanel
                  sessionId={id}
                  slots={session.moveSlots}
                  movesLeft={session.movesLeft}
                  isAsked={session.isMoveRequested && !session.meetingLink}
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
          ) : null}
          {isJoining && session.meetingLink ? (
            <p className={styles.small}>
              Opens {session.linkHost}, a site outside Rolish. {session.otherName} added this link.
              Do not record the conversation.
            </p>
          ) : null}
          {rule ? (
            <p className={styles.rule} data-part={rule.isFull ? undefined : true}>
              <Icon name={rule.isFull ? 'check' : 'info'} size="sm" />
              {rule.text}
            </p>
          ) : null}
        </div>
      </article>

      {hasMore ? (
        <Card>
          {session.status === 'held' ? (
            <div className={styles.section}>
              <h2>
                {session.isPaymentChecking || payment === 'checking'
                  ? 'Your payment'
                  : `Kept for you until ${session.holdExpiresAt ? `${formatTime(session.holdExpiresAt)} IST` : 'soon'}`}
              </h2>
              {session.isPaymentChecking || payment === 'checking' ? (
                <p>
                  {session.isPaymentCheckPaused
                    ? 'We did not hear back about your payment, and checking payments is paused for now. A person at Rolish has been given this. If the payment went through, you get this session or all of the money back.'
                    : 'We are checking your payment. Your time is kept until we know.'}
                </p>
              ) : isOn ? (
                <PayPanel sessionId={id} pricePaise={session.pricePaise ?? 0} mode={mode} />
              ) : (
                <p>{BOOKING_OFF}</p>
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

          {hasAbsence ? (
            <div className={styles.section}>
              {session.otherSaidAbsent && isOpen ? (
                <>
                  <p>{session.otherName} says you did not come.</p>
                  {session.canObject ? (
                    <div>
                      <DisputeButton sessionId={id} />
                    </div>
                  ) : null}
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
                <div>
                  <AbsentButton sessionId={id} other={session.otherName} />
                </div>
              ) : null}
            </div>
          ) : null}
        </Card>
      ) : null}
      {canNote ? (
        <Card>
          <div className={styles.section}>
            <h2>Your notes</h2>
            <SessionNote sessionId={id} note={ownNote} />
          </div>
        </Card>
      ) : null}
      {hasSteps || isCandidate ? (
        <div className={meet.two}>
          {hasSteps ? <Steps title="What happens when" steps={stepsOf(session, now)} /> : null}
          {isCandidate && isAhead && insider && hasSteps ? (
            <AskAbout topics={insider.topics} title="Questions worth bringing" />
          ) : isCandidate ? (
            <section className={meet.next} aria-labelledby="next">
              <h2 id="next">
                {session.status === 'completed' ? 'While it is fresh' : 'Where to next'}
              </h2>
              <ul>
                <li>
                  <Link href={`/companies/${session.companyId}`}>
                    <span>
                      <b>See {shownName(session.companyName)}</b>
                      Open roles and what Rolish knows, now that you know more
                    </span>
                    <Icon name="next" size="sm" />
                  </Link>
                </li>
                {insider ? (
                  <li>
                    <Link href={`/insiders/${insider.insiderId}`}>
                      <span>
                        <b>Talk to {session.otherName} again</b>
                        See when they are free
                      </span>
                      <Icon name="next" size="sm" />
                    </Link>
                  </li>
                ) : null}
                <li>
                  <Link href="/insiders">
                    <span>
                      <b>Hear a second view</b>
                      Somebody else, or somewhere else
                    </span>
                    <Icon name="next" size="sm" />
                  </Link>
                </li>
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
      <div className={styles.sessionFoot}>
        <Rules
          label={isCandidate ? 'All the refund rules' : 'How payouts work'}
          lines={isCandidate ? REFUND_POLICY : PAYOUT_POLICY}
        />
        <ReportForm sessionId={id} />
      </div>
      {/* Only while there is something to pay: a booked session is open. */}
      {session.status === 'held' && isOn ? <NotOpenYet mode={mode} /> : null}
    </Stack>
  );
}

/** The refund rule that counts right now, from the rules themselves. Null when none does. */
function ruleNow(session: SessionDetail, now: Date): { text: string; isFull: boolean } | null {
  const { startsAt, pricePaise, payoutPaise } = session;
  const isHeld = session.status === 'held';
  if (session.side === 'insider') {
    return session.canCancel
      ? {
          text: 'If you cancel, the candidate gets a full refund and you get no payout.',
          isFull: false,
        }
      : null;
  }
  if (!isHeld && !session.canCancel) return null;
  if (session.isMoveRequested) return { text: 'Cancel now for a full refund.', isFull: true };
  if (isFreeToCancel(startsAt, now)) {
    const until = new Date(startsAt.getTime() - FREE_CANCEL_HOURS * 60 * 60_000);
    return { text: `Cancel before ${formatWhen(until)} for a full refund.`, isFull: true };
  }
  const price = pricePaise ?? 0;
  const { refundPaise } = settlementFor({
    cause: 'candidate_cancelled',
    pricePaise: price,
    payoutPaise: payoutPaise ?? 0,
    startsAt,
    at: now,
  });
  return {
    text: `Cancel ${isHeld ? 'after you book' : 'now'} and ${formatPaise(refundPaise)} of ${formatPaise(price)} comes back.`,
    isFull: false,
  };
}

/** The session as a file that any calendar opens. It holds the time, not the meeting link. */
function calendarFile(session: SessionDetail): string {
  const stamp = (at: Date) => at.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const plain = (text: string) => text.replace(/([\\;,])/g, '\\$1').replace(/\s+/g, ' ');
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Rolish//Sessions//EN',
      'BEGIN:VEVENT',
      `UID:session-${session.sessionId}@rolish.in`,
      `DTSTAMP:${stamp(session.startsAt)}`,
      `DTSTART:${stamp(session.startsAt)}`,
      `DTEND:${stamp(session.endsAt)}`,
      `SUMMARY:${plain(`Call with ${session.otherName}`)}`,
      'DESCRIPTION:The meeting link is on your session page on Rolish.',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n'),
  )}`;
}
