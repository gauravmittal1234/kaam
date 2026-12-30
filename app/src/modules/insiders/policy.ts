/**
 * The refund policy, in one place: the rule the ledger follows and the words people read.
 * Nothing else decides who gets what. Change both together. Safe to import anywhere.
 */

/** A candidate who cancels at least this long before the start gets everything back. */
export const FREE_CANCEL_HOURS = 24;
/** After that, this share of the price comes back, and the insider gets the rest of their share. */
export const LATE_REFUND_PERCENT = 50;

export type SettlementCause =
  | 'completed'
  | 'candidate_cancelled'
  | 'insider_cancelled'
  | 'rolish_cancelled'
  | 'candidate_no_show'
  | 'insider_no_show';

export interface Settlement {
  /** Goes back to the candidate. */
  refundPaise: number;
  /** Goes to the insider's balance. */
  payoutPaise: number;
}

export function settlementFor(input: {
  cause: SettlementCause;
  pricePaise: number;
  payoutPaise: number;
  startsAt: Date;
  /** When it was cancelled. */
  at: Date;
  /** The insider had asked the candidate to pick another time. */
  moveRequested?: boolean;
}): Settlement {
  const { pricePaise, payoutPaise } = input;
  switch (input.cause) {
    case 'completed':
    case 'candidate_no_show':
      return { refundPaise: 0, payoutPaise };
    case 'insider_cancelled':
    case 'rolish_cancelled':
    case 'insider_no_show':
      return { refundPaise: pricePaise, payoutPaise: 0 };
    case 'candidate_cancelled': {
      if (input.moveRequested || isFreeToCancel(input.startsAt, input.at)) {
        return { refundPaise: pricePaise, payoutPaise: 0 };
      }
      return {
        // Half a paisa goes to the candidate.
        refundPaise: Math.ceil((pricePaise * LATE_REFUND_PERCENT) / 100),
        payoutPaise: Math.floor((payoutPaise * (100 - LATE_REFUND_PERCENT)) / 100),
      };
    }
  }
}

export const isFreeToCancel = (startsAt: Date, at: Date): boolean =>
  startsAt.getTime() - at.getTime() >= FREE_CANCEL_HOURS * 60 * 60_000;

export const REFUND_POLICY: readonly string[] = [
  `You cancel ${FREE_CANCEL_HOURS} hours or more before the start: full refund.`,
  `You cancel later than that: ${LATE_REFUND_PERCENT}% refund. The insider kept the time free and gets half of their payout.`,
  'The insider cancels, asks to move and you would rather cancel, or does not come: full refund.',
  'The insider asked to move and you picked no new time: you can cancel for a full refund, after the start too, until you say it took place.',
  'You do not come: no refund.',
  'You can move a session to another free time up to 24 hours before the start, twice at most.',
  'If you and the insider disagree about what happened, or nobody says what happened to a session with no meeting link or an unanswered request to move it, a person at Rolish decides. Nothing is settled until then.',
];

/** The same rules from the insider's side. */
export const PAYOUT_POLICY: readonly string[] = [
  'The session takes place, or the candidate does not come: you get your full payout.',
  `The candidate cancels less than ${FREE_CANCEL_HOURS} hours before the start: you get half of it.`,
  `The candidate cancels earlier, or you cancel or do not come: no payout.`,
  'A payout is added to your balance 24 hours after the session, or once the candidate gives feedback.',
  'Every Monday, everything in your balance is sent to your UPI ID or bank account. New details are used a day after you add them.',
  'You added no meeting link, or asked to move and no new time was picked: nothing is added until the candidate says it took place, or a person at Rolish has looked.',
];
