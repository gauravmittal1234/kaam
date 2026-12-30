import type { Sql } from '@/lib/db/tx';
import {
  countTransactions,
  insertEntry,
  insertTransaction,
  loadPayoutLines,
  loadRefundsSent,
  loadRefundsToSend,
  loadTotals,
  loadTransactionByKey,
  sumAccount,
} from './queries';

/**
 * A double-entry ledger in whole paise. Every event that moves money is one transaction
 * whose sides sum to zero, so all accounts together are always zero. It can only be added
 * to: a mistake is corrected by a new transaction. No real money is behind it yet.
 *
 * Positive amounts are debits. So `gateway` (money the payment service holds for us) is
 * positive, and what we owe (`insider_payable`, `refunds_due`, `unearned`) is negative.
 */
export type LedgerAccount =
  /** Taken from buyers and not given back: held by the payment service. */
  | 'gateway'
  /** Paid for a session that has not happened yet, or a pass that has not ended. */
  | 'unearned'
  /** Earned by Rolish as the seller. */
  | 'revenue'
  /** Owed back to buyers and not yet handed to the payment service. */
  | 'refunds_due'
  /** What insiders' payouts cost Rolish. */
  | 'insider_cost'
  /** Owed to one insider. The only account kept per person. */
  | 'insider_payable'
  /** Taken off what is owed to insiders, and not yet known to have reached them. */
  | 'payouts_due';

export interface LedgerEntryInput {
  account: LedgerAccount;
  /** Required for `insider_payable`, refused elsewhere (by the database). */
  userId?: number;
  amountPaise: number;
}

export interface LedgerTransactionInput {
  /** Names the event. Posting the same event again records nothing. */
  key: string;
  kind: string;
  /** What it is about: "session:123". */
  reference: string;
  /** Sides of zero are left out. */
  entries: LedgerEntryInput[];
  occurredAt?: Date;
}

const same = (
  a: { account: string; userId?: number | null | undefined; amountPaise: number }[],
  b: typeof a,
) => {
  const list = (entries: typeof a) =>
    entries.map((entry) => `${entry.account}:${entry.userId ?? ''}:${entry.amountPaise}`).sort();
  return JSON.stringify(list(a)) === JSON.stringify(list(b));
};

/**
 * Record one event inside the caller's transaction, so the money and the change that caused
 * it are saved together or not at all. The same key with other content is an error.
 */
export async function postTransaction(
  tx: Sql,
  input: LedgerTransactionInput,
): Promise<{ id: number; created: boolean }> {
  const entries = input.entries.filter((entry) => entry.amountPaise !== 0);
  if (entries.some((entry) => !Number.isSafeInteger(entry.amountPaise))) {
    throw new Error('Ledger amounts are whole paise.');
  }
  if (entries.length < 2 || entries.reduce((sum, entry) => sum + entry.amountPaise, 0) !== 0) {
    throw new Error('A ledger transaction needs two or more sides that sum to zero.');
  }
  const id = await insertTransaction(tx, {
    key: input.key,
    kind: input.kind,
    reference: input.reference,
    occurredAt: input.occurredAt ?? new Date(),
  });
  if (id === null) {
    const earlier = await loadTransactionByKey(tx, input.key);
    if (!earlier || !same(earlier.entries, entries)) {
      throw new Error('This ledger key was already used for something different.');
    }
    return { id: earlier.id, created: false };
  }
  for (const entry of entries) {
    await insertEntry(tx, id, { ...entry, userId: entry.userId ?? null });
  }
  return { id, created: true };
}

/** The balance of one account, of one person on it if given. Debits positive. */
export async function accountBalance(account: LedgerAccount, userId?: number): Promise<number> {
  return sumAccount({ account, userId });
}

/** The part of an account's balance that one reference (a session) is behind. */
export async function referenceBalance(
  tx: Sql,
  account: LedgerAccount,
  reference: string,
): Promise<number> {
  return sumAccount({ account, reference }, tx);
}

/** The health check: both numbers are always zero. */
export async function ledgerTotals(): Promise<{ sumPaise: number; unbalanced: number }> {
  return loadTotals();
}

/**
 * Refunds that were decided and not yet handed to the payment service, oldest first. `about` is
 * the first word of their references: "session" or "pass".
 */
export async function listRefundsToSend(
  about: string,
  limit = 50,
): Promise<{ transactionId: number; reference: string; amountPaise: number }[]> {
  return loadRefundsToSend(about, limit);
}

/** Record that the payment service took a refund. `transactionId` is the one that decided it. */
export async function postRefundSent(
  tx: Sql,
  refund: { transactionId: number; reference: string; amountPaise: number },
  at: Date,
): Promise<void> {
  await postTransaction(tx, {
    key: `refund:${refund.transactionId}:paid`,
    kind: 'refund_sent',
    reference: refund.reference,
    occurredAt: at,
    entries: [
      { account: 'refunds_due', amountPaise: refund.amountPaise },
      { account: 'gateway', amountPaise: -refund.amountPaise },
    ],
  });
}

/** What was added to (or taken off) one insider's balance, newest first. */
export async function listPayoutLines(
  userId: number,
  limit = 50,
): Promise<{ reference: string; amountPaise: number; occurredAt: Date }[]> {
  return loadPayoutLines(userId, limit);
}

/** How many transactions one reference has. With its row locked, this numbers the next one. */
export async function transactionCount(tx: Sql, reference: string): Promise<number> {
  return countTransactions(tx, reference);
}

/** The refunds of one reference that the payment service took: what to ask for again if one failed. */
export async function listRefundsSent(
  reference: string,
): Promise<{ transactionId: number; reference: string; amountPaise: number }[]> {
  return loadRefundsSent(reference);
}
