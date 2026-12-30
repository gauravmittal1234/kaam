import { REWARDED_FRIENDS_A_YEAR } from '../limits';
import styles from './gift-ticket.module.css';

/**
 * What an invite gives, as a ticket torn in two: one half for each. While pitches have no limit
 * there is nothing to give, and it says that instead of promising something.
 */
export function GiftTicket({
  pitches,
  friend,
  side,
}: {
  /** Null: no monthly limit on pitches today. */
  pitches: number | null;
  /** The other person's first name, when it is known. */
  friend: string | null;
  /** Who reads it. */
  side: 'inviter' | 'friend';
}) {
  if (pitches === null) {
    return (
      <p className={styles.open} data-testid="gift-ticket">
        <b>No limit on pitches today</b>
        For {side === 'friend' ? 'you' : 'your friend'}, or for anybody on Rolish.
      </p>
    );
  }
  const other = friend ?? 'your friend';
  return (
    <div className={styles.ticket} data-testid="gift-ticket">
      <p>
        <b>+{pitches}</b>
        <span>pitches for you</span>
      </p>
      <p>
        <b>+{pitches}</b>
        <span>for {other}</span>
      </p>
      <small>
        {side === 'friend' ? 'When you send' : 'When your friend sends'} a first pitch. On top of
        what is free, to use at any time.
        {side === 'friend'
          ? ` ${friend ?? 'Your friend'} gets theirs for up to ${REWARDED_FRIENDS_A_YEAR} friends a year.`
          : ''}
      </small>
    </div>
  );
}
