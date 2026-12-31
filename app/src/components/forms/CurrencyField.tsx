'use client';

import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Suggest, SuggestField } from '@/components/ui';
import { PAY_CURRENCIES, currencyName } from '@/lib/currencies';

const nameOf = (code: string) => `${currencyName(code)} (${code})`;
const CHOICES = PAY_CURRENCIES.map(nameOf);
/** The one meant by its letters or its whole name. */
const readCurrency = (typed: string): string | null => {
  const text = typed.trim().toLowerCase();
  return (
    PAY_CURRENCIES.find((code) =>
      [code, currencyName(code), nameOf(code)].some((name) => name.toLowerCase() === text),
    ) ?? null
  );
};
const like = (typed: string): string[] => {
  // Pressed with one chosen already: offer the usual ones, not only that one again.
  if (readCurrency(typed) || !typed.trim()) return CHOICES.slice(0, 6);
  const parts = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return CHOICES.filter((name) => {
    const words = name.toLowerCase().split(/[\s()]+/);
    return parts.every((part) => words.some((word) => word.startsWith(part)));
  }).slice(0, 6);
};

interface Chosen {
  value: string;
  onChange: (code: string) => void;
}

/** What is typed, until it is a currency. Left half typed, the chosen one comes back. */
function useTyped({ value, onChange }: Chosen, shown: (code: string) => string) {
  const [typed, setTyped] = useState<string | null>(null);
  return {
    value: typed ?? shown(value),
    find: like,
    onChange: (text: string) => {
      const code = readCurrency(text);
      setTyped(code && text === nameOf(code) ? null : text);
      if (code && code !== value) onChange(code);
    },
    leave: () => setTyped(null),
  };
}

/** What an amount is paid in. Sent as its three letters. */
export function CurrencyField({ name, ...chosen }: Chosen & { name: string }) {
  const { leave, ...typed } = useTyped(chosen, nameOf);
  return (
    <div onBlur={leave}>
      <SuggestField
        label="Currency"
        name={`${name}Words`}
        {...typed}
        onFocus={(event) => event.target.select()}
        maxLength={60}
      />
      <input type="hidden" name={name} value={chosen.value} />
    </div>
  );
}

/** The same as a gap in a sentence: "₹" or "AED". */
export function CurrencyGap({
  name,
  className,
  children,
  ...chosen
}: Chosen & {
  name: string;
  className?: string;
  children: (input: InputHTMLAttributes<HTMLInputElement>) => ReactNode;
}) {
  const { leave, ...typed } = useTyped(chosen, (code) => (code === 'INR' ? '₹' : code));
  return (
    <span onBlur={leave}>
      <Suggest {...typed} className={className}>
        {children}
      </Suggest>
      <input type="hidden" name={name} value={chosen.value} />
    </span>
  );
}
