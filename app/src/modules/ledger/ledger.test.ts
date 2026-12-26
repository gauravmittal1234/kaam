import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { inSqlTransaction } from '@/lib/db/tx';
import { resetDatabase } from '@/test/db';
import { createTestUser } from '@/test/users';
import {
  accountBalance,
  ledgerTotals,
  postTransaction,
  type LedgerEntryInput,
  type LedgerTransactionInput,
} from './index';

let insider: number;
const sale: LedgerTransactionInput = {
  key: 'session:1:charge',
  kind: 'charge',
  reference: 'session:1',
  entries: [
    { account: 'gateway', amountPaise: 60_000 },
    { account: 'unearned', amountPaise: -60_000 },
  ],
};
const post = (input: LedgerTransactionInput) =>
  inSqlTransaction((tx) => postTransaction(tx, input));

beforeEach(async () => {
  await resetDatabase();
  insider = await createTestUser('insider');
});
afterAll(() => closeDb());

describe('the ledger', () => {
  it('records both sides and keeps the whole at zero', async () => {
    expect((await post(sale)).created).toBe(true);
    expect(await accountBalance('gateway')).toBe(60_000);
    expect(await accountBalance('unearned')).toBe(-60_000);
    expect(await ledgerTotals()).toEqual({ sumPaise: 0, unbalanced: 0 });
  });

  it('keeps what is owed to each insider apart', async () => {
    const other = await createTestUser('other');
    for (const [userId, amount] of [
      [insider, 42_000],
      [other, 105_000],
    ] as const) {
      await post({
        key: `k:${userId}`,
        kind: 'settle',
        reference: 'session:1',
        entries: [
          { account: 'insider_cost', amountPaise: amount },
          { account: 'insider_payable', userId, amountPaise: -amount },
        ],
      });
    }
    expect(await accountBalance('insider_payable', insider)).toBe(-42_000);
    expect(await accountBalance('insider_payable')).toBe(-147_000);
  });

  it('records one event once, however often and however simultaneously it is posted', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => post(sale)));
    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(new Set(results.map((result) => result.id)).size).toBe(1);
    expect(await accountBalance('gateway')).toBe(60_000);
  });

  it('refuses other content under a key that was used', async () => {
    await post(sale);
    await expect(
      post({
        ...sale,
        entries: [
          { account: 'gateway', amountPaise: 1 },
          { account: 'unearned', amountPaise: -1 },
        ],
      }),
    ).rejects.toThrow(/different/);
    expect(await accountBalance('gateway')).toBe(60_000);
  });

  it.each<[string, LedgerEntryInput[]]>([
    ['sides that do not sum to zero', [{ account: 'gateway', amountPaise: 5 }]],
    ['no sides at all', []],
    [
      'part of a paisa',
      [
        { account: 'gateway', amountPaise: 0.5 },
        { account: 'unearned', amountPaise: -0.5 },
      ],
    ],
  ])('refuses %s', async (_name, entries) => {
    await expect(post({ ...sale, entries })).rejects.toThrow();
    const { rows } = await getPool().query('SELECT id FROM ledger_transactions');
    expect(rows).toEqual([]);
  });

  it('is guarded by the database too: nothing unbalanced, nothing changed, nothing removed', async () => {
    const { id } = await post(sale);
    await expect(
      getPool().query(
        `INSERT INTO ledger_entries (ledger_transaction_id, account, amount_paise) VALUES ($1, 'gateway', 7)`,
        [id],
      ),
    ).rejects.toThrow(/sum to zero/);
    for (const statement of [
      'UPDATE ledger_entries SET amount_paise = amount_paise * 2',
      'DELETE FROM ledger_entries',
      `UPDATE ledger_transactions SET kind = 'other'`,
      'DELETE FROM ledger_transactions',
    ]) {
      await expect(getPool().query(statement)).rejects.toThrow(/only be added to/);
    }
    expect(await ledgerTotals()).toEqual({ sumPaise: 0, unbalanced: 0 });
  });
});
