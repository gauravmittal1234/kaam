import { afterAll, afterEach, beforeEach, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { accountBalance, ledgerTotals } from '@/modules/ledger';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { giveFeedback } from './after';
import { holdSlot, payForSession } from './booking';
import { getInsider } from './browse';
import {
  askToMove,
  cancelSession,
  moveSession,
  objectToAbsence,
  sayAbsent,
  setMeetingLink,
} from './sessions';
import { adjustSession } from './staff';
import { hours, makeInsiderWorld, minutes, NOW, type InsiderWorld } from './testing';
import { runInsiderUpkeep } from './upkeep';

/**
 * Property test: whatever people do, in whatever order, repeated or refused, the ledger
 * sums to zero after every step, agrees with the payment service, and never leaves a
 * settled session with money unaccounted for. The random numbers are seeded, so a failure
 * can be run again.
 */

let w: InsiderWorld;
beforeEach(async () => {
  await resetDatabase();
  w = await makeInsiderWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

async function check(): Promise<void> {
  expect(await ledgerTotals()).toEqual({ sumPaise: 0, unbalanced: 0 });
  const { rows } = await getPool().query<{ held: number; open: number; payable: number }>(
    `SELECT (SELECT coalesce(sum(CASE kind WHEN 'charge' THEN amount_paise ELSE -amount_paise END), 0)
             FROM dev_payments)::int AS held,
            (SELECT coalesce(sum(price_paise), 0) FROM insider_sessions
             WHERE status = 'confirmed')::int AS open,
            (SELECT coalesce(sum(payout_paise), 0) FROM insider_sessions
             WHERE status NOT IN ('held', 'expired', 'confirmed'))::int AS payable`,
  );
  const { held, open, payable } = rows[0]!;
  expect(await accountBalance('gateway')).toBe(held);
  expect(-(await accountBalance('unearned')) || 0).toBe(open);
  const owed = -(await accountBalance('insider_payable')) || 0;
  expect(owed).toBeGreaterThanOrEqual(0);
  expect(owed).toBeLessThanOrEqual(payable);
}

it.each([1, 20, 300])('stays balanced through 60 random steps (seed %i)', async (seed) => {
  const next = random(seed);
  const pick = <T>(list: T[]): T | undefined => list[Math.floor(next() * list.length)];
  let now = NOW;
  let done = 0;
  for (let step = 0; step < 60; step += 1) {
    const { rows } = await getPool().query<{ id: number; ends_at: Date }>(
      'SELECT id, ends_at FROM insider_sessions ORDER BY id',
    );
    const id = pick(rows)?.id ?? 0;
    const who = pick([w.asha, w.ben]) as number;
    const slots = (await getInsider(w.asha, w.insiderId, { now }))?.slots[20] ?? [];
    const slot = pick(slots.slice(0, 20)) ?? '';
    const input = { insiderId: w.insiderId, minutes: 20, startsAt: slot, note: '' };
    const actions: (() => Promise<unknown>)[] = [
      async () => {
        const held = await holdSlot(who, input, { now });
        if (next() < 0.8) await payForSession(who, held.sessionId, { agreed: true }, { now });
      },
      () => payForSession(who, id, { agreed: true }, { now }),
      () => cancelSession(pick([who, w.ira]) as number, id, { now }),
      () => moveSession(who, id, slot, { now }),
      () => askToMove(w.ira, id, { now }),
      () => setMeetingLink(w.ira, id, 'https://meet.example/a', { now }),
      () => sayAbsent(pick([who, w.ira]) as number, id, { now }),
      () => objectToAbsence(pick([who, w.ira]) as number, id, { now }),
      () =>
        giveFeedback(
          who,
          id,
          { rating: 4, referralAnswer: pick(['not_mentioned', 'asked_for_money']), comment: '' },
          { now },
        ),
      () =>
        adjustSession(
          id,
          { refundPaise: Math.floor(next() * 60_001), payoutPaise: Math.floor(next() * 42_001) },
          { by: 'Sana', now },
        ),
      () => runInsiderUpkeep({ now }),
      async () => {
        now = next() < 0.5 ? minutes(next() * 90, now) : hours(next() * 30, now);
      },
      async () => {
        now = pick(rows)?.ends_at ?? now;
      },
    ];
    try {
      await (pick(actions) as () => Promise<unknown>)();
      done += 1;
    } catch (error) {
      // Refusals are part of the walk. Anything else is a fault.
      expect(error).toHaveProperty('code');
      expect(['conflict', 'not_found', 'validation', 'rate_limited']).toContain(
        (error as { code: string }).code,
      );
    }
    await check();
  }
  expect(done).toBeGreaterThan(15);
});
