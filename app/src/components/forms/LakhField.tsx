'use client';

import { useState } from 'react';
import { Field, type FieldProps } from '@/components/ui';
import { payProblem, yearlyInWords } from '@/lib/pay-figures';
import { formatRupees, lakhOf, parseLakh, rupeesSpelled } from '@/lib/rupees';

/** What is wrong with a figure, while it is typed and once it is left. */
export function lakhProblem(
  typed: string,
  isLeft: boolean,
  check: (rupees: number | null) => string | null,
): string | null {
  const amount = parseLakh(typed);
  const problem = check(amount);
  // More digits only make a large figure larger. A small one may still be on its way: "0.", "4".
  return isLeft || Number.isNaN(amount) || (amount ?? 0) > 100_000_000 ? problem : null;
}

/**
 * Money by the year, typed in lakh as the role form asks for it. The sum is read back in words,
 * with every digit and by the month, so that a wrong unit cannot pass unseen.
 */
export function LakhField({
  hint = 'In lakh, like 42 or 42.5',
  rupees,
  period = 'year',
  check = (amount) => payProblem('year', amount),
  value,
  onTyped,
  ...rest
}: Omit<FieldProps, 'value' | 'defaultValue' | 'onChange' | 'error'> & {
  /** What it starts from, in whole rupees. */
  rupees?: number | null;
  /** `once` for a bonus: it has no month. */
  period?: 'year' | 'once';
  check?: (rupees: number | null) => string | null;
  /** What is typed, in lakh, where something else on the screen sets it too. */
  value?: string;
  onTyped?: (typed: string) => void;
}) {
  const [own, setOwn] = useState(rupees ? lakhOf(rupees) : '');
  const typed = value ?? own;
  const [isLeft, setLeft] = useState(false);
  const amount = parseLakh(typed);
  const isFine = amount !== null && amount > 0 && check(amount) === null;
  return (
    <Field
      {...rest}
      before="₹"
      after="lakh"
      inputMode="decimal"
      autoComplete="off"
      maxLength={16}
      value={typed}
      error={lakhProblem(typed, isLeft, check)}
      onBlur={() => setLeft(true)}
      onChange={(event) => {
        setOwn(event.target.value);
        setLeft(false);
        onTyped?.(event.target.value);
      }}
      hint={
        !isFine
          ? hint
          : period === 'year'
            ? `${formatRupees(amount)}. ${yearlyInWords(amount)}`
            : `${formatRupees(amount)}. ${rupeesSpelled(amount)}, once.`
      }
    />
  );
}
