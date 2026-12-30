import { sqlPool } from '@/lib/db/tx';
import { assertCandidate } from './access';
import { DETAILS_WAIT_HOURS } from './constants';
import {
  loadComing,
  loadDetails,
  loadEarnings,
  loadFirstEarning,
  loadOwed,
  loadOwedPeople,
  loadOwedPersons,
  loadPayouts,
  loadPayoutsOf,
  loadStanding,
  type OwedPerson,
  type PayoutKind,
  type PayoutRow,
  type PayoutStatus,
} from './payout-queries';
import { blockOf, countsLive, payoutsMode, type PayoutBlock, type PayoutsMode } from './payouts';
import { indiaDateOf, indiaInstant, lastPayday, nextPayday } from './schedule';

/** What an insider earned, what Rolish kept, and what was sent: from the ledger and nothing else. */

interface At {
  now?: Date;
}

export interface Earnings {
  mode: PayoutsMode;
  /** Owed now: settled and not sent. Below zero when staff took back more than was left. */
  balancePaise: number;
  /** Booked, or over and not settled yet. */
  coming: { sessions: number; payoutPaise: number };
  /** What goes out on the next payout day, if nothing is in the way. */
  nextPayday: Date;
  block: PayoutBlock;
  details: { kind: PayoutKind; shown: string; usableFrom: Date } | null;
  payouts: PayoutView[];
  /** Months with a statement, newest first: "2026-12". */
  months: string[];
}

export interface PayoutView {
  id: number;
  amountPaise: number;
  status: PayoutStatus;
  kind: PayoutKind;
  shown: string;
  at: Date;
}

const viewOf = (row: PayoutRow): PayoutView => ({
  id: row.id,
  amountPaise: row.amountPaise,
  status: row.status,
  kind: row.kind,
  shown: row.shown,
  at: row.sentAt ?? row.failedAt ?? row.createdAt,
});

const monthOf = (at: Date) => indiaDateOf(at).slice(0, 7);
function monthAfter(month: string, by = 1): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}
const startOf = (month: string) => indiaInstant(`${month}-01`, 0);

export async function getEarnings(
  userId: number,
  { now = new Date() }: At = {},
): Promise<Earnings> {
  await assertCandidate(userId);
  const isLive = countsLive();
  const [details, payouts, first, coming, standing, owed] = await Promise.all([
    loadDetails(userId),
    loadPayoutsOf(userId, isLive, 5),
    loadFirstEarning(userId, isLive),
    loadComing(userId, isLive),
    loadStandingOf(userId),
    owedTo(userId, isLive, now),
  ]);
  const months: string[] = [];
  if (first) {
    for (let month = monthOf(now); month >= monthOf(first); month = monthAfter(month, -1)) {
      months.push(month);
    }
  }
  return {
    mode: payoutsMode(),
    balancePaise: owed,
    coming,
    nextPayday: nextPayday(now),
    block: blockOf(now, { ...standing, details, latest: payouts[0] ?? null }),
    details: details && {
      kind: details.kind,
      shown: details.shown,
      usableFrom: new Date(details.changedAt.getTime() + DETAILS_WAIT_HOURS * 60 * 60_000),
    },
    payouts: payouts.map(viewOf),
    months,
  };
}

export interface StatementLine {
  kind: 'session' | 'change' | 'payout' | 'payout_back';
  /** The session or the payout. */
  id: number;
  at: Date;
  paidPaise: number;
  refundPaise: number;
  rolishPaise: number;
  /** Added to the balance, or taken off it. */
  amountPaise: number;
}

export interface Statement {
  month: string;
  /** In the balance when the month began and when it ended (or now). */
  openedPaise: number;
  closedPaise: number;
  paidPaise: number;
  refundPaise: number;
  rolishPaise: number;
  earnedPaise: number;
  sentPaise: number;
  lines: StatementLine[];
}

/** Null when there is none for that month. */
export async function getStatement(
  userId: number,
  month: string,
  { now = new Date() }: At = {},
): Promise<Statement | null> {
  await assertCandidate(userId);
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month) || month > monthOf(now)) return null;
  const isLive = countsLive();
  const first = await loadFirstEarning(userId, isLive);
  if (!first || month < monthOf(first)) return null;
  const from = startOf(month);
  const [before, rows] = await Promise.all([
    loadEarnings(userId, isLive, { from: new Date(0), to: from }),
    loadEarnings(userId, isLive, { from, to: startOf(monthAfter(month)) }),
  ]);
  const lines = rows.map((row): StatementLine => {
    const [about, id] = row.reference.split(':');
    const isPayout = about === 'payout';
    return {
      kind: isPayout
        ? row.amountPaise < 0
          ? 'payout'
          : 'payout_back'
        : row.kind === 'correct'
          ? 'change'
          : 'session',
      id: Number(id),
      at: row.at,
      paidPaise: row.paidPaise,
      refundPaise: row.refundPaise,
      rolishPaise: isPayout ? 0 : row.paidPaise - row.refundPaise - row.amountPaise,
      amountPaise: row.amountPaise,
    };
  });
  const sum = (key: 'paidPaise' | 'refundPaise' | 'rolishPaise' | 'amountPaise', of = lines) =>
    of.reduce((total, line) => total + line[key], 0);
  const sent = lines.filter((line) => line.kind === 'payout' || line.kind === 'payout_back');
  const openedPaise = before.reduce((total, row) => total + row.amountPaise, 0);
  return {
    month,
    openedPaise,
    closedPaise: openedPaise + sum('amountPaise'),
    paidPaise: sum('paidPaise'),
    refundPaise: sum('refundPaise'),
    rolishPaise: sum('rolishPaise'),
    earnedPaise: sum('amountPaise') - sum('amountPaise', sent),
    sentPaise: -sum('amountPaise', sent) || 0,
    lines,
  };
}

const loadStandingOf = (userId: number) => loadStanding(sqlPool(), userId);
const owedTo = async (userId: number, isLive: boolean, now: Date) =>
  (await loadOwed(sqlPool(), userId, { isLive, until: now })).nowPaise;

// --- for staff -------------------------------------------------------------------

export interface OwedView extends OwedPerson {
  owedPaise: number;
  /** Of it, what the last payout day would have sent. */
  duePaise: number;
  block: PayoutBlock;
}

/** Everyone Rolish owes money, and what stands between them and it. No account, no surname. */
export async function listOwed({ now = new Date() }: At = {}): Promise<OwedView[]> {
  const isLive = countsLive();
  const payday = lastPayday(now);
  const people = await loadOwedPersons(await loadOwedPeople(isLive));
  return Promise.all(
    people.map(async (person) => {
      const [owed, [latest]] = await Promise.all([
        loadOwed(sqlPool(), person.userId, { isLive, until: payday }),
        loadPayoutsOf(person.userId, isLive, 1),
      ]);
      return {
        ...person,
        owedPaise: owed.nowPaise,
        duePaise: Math.max(0, Math.min(owed.nowPaise, owed.duePaise)),
        block: blockOf(now, {
          isSuspended: person.isSuspended,
          details: person.changedAt ? { changedAt: person.changedAt } : null,
          latest: latest ?? null,
        }),
      };
    }),
  );
}

export interface StaffPayout extends PayoutView {
  userId: number;
  isLive: boolean;
}

/** The newest payouts, whoever they went to. */
export async function listPayouts(limit = 50): Promise<StaffPayout[]> {
  return (await loadPayouts(limit)).map((row) => ({
    ...viewOf(row),
    userId: row.userId,
    isLive: row.isLive,
  }));
}
