'use client';

import { useState } from 'react';
import { Field, type FieldProps } from '@/components/ui';
import { parseRupees, shortRupees } from '@/lib/rupees';

/** Whole rupees, with the figure read back in lakh as it is typed so a missing zero shows. */
export function RupeeField({ hint, defaultValue, ...rest }: FieldProps) {
  const [typed, setTyped] = useState(String(defaultValue ?? ''));
  const amount = parseRupees(typed);
  const readBack =
    amount === null
      ? (hint ?? 'In rupees, for example 25,00,000')
      : Number.isNaN(amount)
        ? 'Enter whole rupees, digits only'
        : shortRupees(amount);
  return (
    <Field
      {...rest}
      inputMode="numeric"
      autoComplete="off"
      maxLength={16}
      value={typed}
      onChange={(event) => setTyped(event.target.value)}
      hint={readBack}
    />
  );
}
