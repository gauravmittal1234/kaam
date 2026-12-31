'use client';

import { useState } from 'react';
import { Field, type FieldProps } from '@/components/ui';
import { HOME_CURRENCY } from '@/lib/currencies';
import type { PostedPayPeriod } from '@/lib/engagement';
import { payProblem, PER_PERIOD, rupeesInFull } from '@/lib/pay-figures';
import { fullAmount, parseAmount, parseRupees } from '@/lib/rupees';

/**
 * Whole rupees for a month, a day or a project. The figure is read back with every digit, in
 * words and for how long, so that a missing nought shows. In another currency also for a year:
 * lakh is a unit of rupees only.
 */
export function RupeeField({
  currency = HOME_CURRENCY,
  hint = currency === HOME_CURRENCY ? 'In rupees, for example 2,50,000' : `In ${currency}, in full`,
  defaultValue,
  period,
  check,
  onAmount,
  ...rest
}: Omit<FieldProps, 'value' | 'onChange' | 'error'> & {
  /** `once` for a bonus. */
  period: PostedPayPeriod | 'once';
  currency?: string;
  check?: (amount: number | null) => string | null;
  onAmount?: (amount: number | null) => void;
}) {
  const [typed, setTyped] = useState(String(defaultValue ?? ''));
  const [isLeft, setLeft] = useState(false);
  const read = (text: string) =>
    currency === HOME_CURRENCY ? parseRupees(text) : parseAmount(text, currency);
  const amount = read(typed);
  const problem = check
    ? check(amount)
    : period === 'once'
      ? null
      : payProblem(period, amount, currency);
  const inFull = (sum: number) =>
    period !== 'once' && currency === HOME_CURRENCY
      ? rupeesInFull(sum, period)
      : `${fullAmount(sum, currency)}${period === 'once' ? ', once' : ` ${PER_PERIOD[period]}`}.`;
  return (
    <Field
      {...rest}
      before={currency === HOME_CURRENCY ? '₹' : currency}
      inputMode="numeric"
      autoComplete="off"
      maxLength={16}
      value={typed}
      error={isLeft || Number.isNaN(amount) ? problem : null}
      onBlur={() => setLeft(true)}
      onChange={(event) => {
        setTyped(event.target.value);
        setLeft(false);
        onAmount?.(read(event.target.value) || null);
      }}
      hint={amount && !problem ? inFull(amount) : hint}
    />
  );
}
