'use client';

import { useState } from 'react';
import { Field, type FieldProps } from '@/components/ui';
import type { PostedPayPeriod } from '@/lib/engagement';
import { payProblem, rupeesInFull } from '@/lib/pay-figures';
import { parseRupees } from '@/lib/rupees';

/**
 * Whole rupees for a month, a day or a project. The figure is read back with every digit, in
 * words and for how long, so that a missing nought shows.
 */
export function RupeeField({
  hint = 'In rupees, for example 2,50,000',
  defaultValue,
  period,
  ...rest
}: Omit<FieldProps, 'value' | 'onChange' | 'error'> & { period: PostedPayPeriod }) {
  const [typed, setTyped] = useState(String(defaultValue ?? ''));
  const [isLeft, setLeft] = useState(false);
  const amount = parseRupees(typed);
  const problem = payProblem(period, amount);
  return (
    <Field
      {...rest}
      before="₹"
      inputMode="numeric"
      autoComplete="off"
      maxLength={16}
      value={typed}
      error={isLeft || Number.isNaN(amount) ? problem : null}
      onBlur={() => setLeft(true)}
      onChange={(event) => {
        setTyped(event.target.value);
        setLeft(false);
      }}
      hint={amount && !problem ? rupeesInFull(amount, period) : hint}
    />
  );
}
