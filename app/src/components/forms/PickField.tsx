'use client';

import { useState } from 'react';
import { SuggestField, type SuggestFieldProps } from '@/components/ui';

/**
 * One of a short list, found by typing or by opening it. Sent as what is typed: the server says
 * so when that is not on the list. Empty is an answer too.
 */
export function PickField({
  options,
  defaultValue = '',
  ...rest
}: Omit<SuggestFieldProps, 'value' | 'onChange' | 'find' | 'suggestions' | 'defaultValue'> & {
  options: readonly string[];
  defaultValue?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const find = (typed: string) => {
    const text = typed.trim().toLowerCase();
    // Opened with one chosen already: all of them, not only that one again.
    if (options.some((one) => one.toLowerCase() === text)) return [...options];
    return options.filter((one) => one.toLowerCase().includes(text));
  };
  return (
    <SuggestField
      placeholder="Not given"
      {...rest}
      value={value}
      onChange={setValue}
      find={find}
      onFocus={(event) => event.target.select()}
    />
  );
}
