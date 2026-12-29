import { indiaDate, writeDay } from '@/lib/india-time';
import type { PaymentsMode } from '@/lib/payments-mode';
import { planOf } from './plans';

/** Words and figures about a pass. Safe to import from client components. */

/** "₹2,499" */
export const formatRupees = (paise: number): string =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const FOUNDING_NAME = 'Founding offer';

export const planName = (pass: { plan: string; days: number; kind?: string }): string =>
  pass.kind === 'granted' ? FOUNDING_NAME : (planOf(pass.plan)?.name ?? `${pass.days}-day pass`);

/** It ends at midnight, so the last day is the one before. */
export const lastDayOf = (pass: { endsAt: Date | null }): string =>
  pass.endsAt ? writeDay(indiaDate(new Date(pass.endsAt.getTime() - 1))) : '';

/** After an amount, wherever the money is not real. */
export const testMark = (mode: PaymentsMode): string => (mode === 'live' ? '' : ' (test payment)');

export const testNote = (mode: PaymentsMode): string | null =>
  mode === 'live' || mode === 'off'
    ? null
    : 'Payments are being tested. Nobody is charged, and a test pass stops counting when real payments start.';
