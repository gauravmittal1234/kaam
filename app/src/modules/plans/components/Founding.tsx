import Link from 'next/link';
import type { ActionResult } from '@/app/actions/as-candidate';
import { ButtonLink } from '@/components/ui';
import { indiaDate, writeDay } from '@/lib/india-time';
import type { FoundingOffer, Replies } from '../founding';
import { addsOf, FOUNDING, foundingExtras } from '../plans';
import { listOf } from '../words';
import { NamingChoice, TakeOffer } from './FoundingControls';
import styles from './founding.module.css';

export type FoundingAction = (mayBeNamed: unknown) => Promise<ActionResult>;

/**
 * The founding offer on the team's pages: what it gives and what it asks, both in full, before
 * the button. Once taken: how the team keeps its side, and the choice about its name.
 */
export function FoundingOfferCard({
  offer,
  replies,
  accept,
  setNaming,
  now,
}: {
  offer: FoundingOffer;
  /** How they answer so far, for a company that has a place. */
  replies: Replies | null;
  accept: FoundingAction;
  setNaming: FoundingAction;
  now: Date;
}) {
  const { place, left, isReviewed } = offer;
  if (!place && left === 0) return null;
  if (place) {
    const isOver = place.endedAt !== null || place.endsAt <= now;
    const lastDay = writeDay(indiaDate(new Date(place.endsAt.getTime() - 1)));
    return (
      <section className={styles.mine} aria-labelledby="founding" data-testid="founding-mine">
        <div>
          <h2 id="founding">
            {isOver ? 'You were founding company' : 'You are founding company'} {place.place}
          </h2>
          <p>
            {isOver
              ? `The offer ended on ${lastDay}. Nothing was charged. Thank you for hiring here early.`
              : `Free until the end of ${lastDay}. In return, every applicant gets an answer within ${FOUNDING.replyDays} working days.`}
          </p>
        </div>
        {!isOver && replies ? <Kept replies={replies} /> : null}
        <NamingChoice mayBeNamed={place.mayBeNamed} set={setNaming} />
      </section>
    );
  }
  return (
    <section className={styles.offer} aria-labelledby="founding" data-testid="founding-offer">
      <div className={styles.gives}>
        <p className={styles.count}>
          <b>{left}</b> of {FOUNDING.places} places left
        </p>
        <h2 id="founding">{FOUNDING.months} months free for the first companies</h2>
        <p>{listOf(addsOf('hiring', foundingExtras()))}, on top of what is free each month.</p>
      </div>
      <div className={styles.asks}>
        <h3>What we ask in return</h3>
        <p>
          <b>Every applicant gets an answer within {FOUNDING.replyDays} working days.</b> A message,
          a next step or a no. If people are left waiting, we can end the offer.
        </p>
        <h3>What happens after</h3>
        <p>
          It ends by itself after {FOUNDING.months} months. We write to you{' '}
          {FOUNDING.remindDaysBefore} days before. Nothing is charged, then or later.
        </p>
        {isReviewed ? (
          <TakeOffer accept={accept} />
        ) : (
          <div className={styles.wait}>
            <p>
              Rolish looks at each company first. When yours is reviewed we email you, and you can
              take a place here if one is left.
            </p>
            <ButtonLink href="/hiring/roles/new" size="sm">
              Post a role meanwhile
            </ButtonLink>
          </div>
        )}
      </div>
    </section>
  );
}

function Kept({ replies: { due, inTime, waiting } }: { replies: Replies }) {
  return (
    <p className={styles.kept} data-testid="founding-replies">
      {due === 0 ? (
        'No answer is due yet.'
      ) : (
        <>
          <b>
            {inTime} of {due}
          </b>{' '}
          applicants answered in time.
        </>
      )}
      {waiting > 0 ? (
        <>
          {' '}
          <Link href="/hiring/applicants">
            {waiting} still {waiting === 1 ? 'waits' : 'wait'}
          </Link>
        </>
      ) : null}
    </p>
  );
}
