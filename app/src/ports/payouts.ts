/** Where money goes. Held in memory only while it is sent: never logged, never shown. */
export type PayoutDestination =
  | { kind: 'upi'; name: string; address: string }
  | { kind: 'bank'; name: string; account: string; ifsc: string };

export interface PayoutRequest {
  /** Our own reference, "payout:12". Asked again with it, an adapter sends nothing more. */
  reference: string;
  /** Whole paise. */
  amountMinor: number;
  destination: PayoutDestination;
}

export interface Payout {
  payoutId: string;
  /** on_its_way: the bank has not answered yet. Ask `find` later. */
  status: 'on_its_way' | 'arrived' | 'failed';
}

/** Money that Rolish sends. A service of its own: the one that takes payments cannot send any. */
export interface PayoutsPort {
  /** Real money. Refused unless PAYOUTS_LIVE=yes. */
  readonly isReal: boolean;
  send(request: PayoutRequest): Promise<Payout>;
  /** What became of an earlier `send`. Null when it never got there. */
  find(reference: string): Promise<Payout | null>;
}
