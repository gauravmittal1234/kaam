'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { companyIn, nameIn } from './typed-name';

const Typed = createContext<{ email: string; setEmail: (email: string) => void }>({
  email: '',
  setEmail: () => undefined,
});

/** What is typed in the form, for the example beside it. It stays in the browser. */
export function TypedProvider({ children }: { children: ReactNode }) {
  const [email, setEmail] = useState('');
  return <Typed value={useMemo(() => ({ email, setEmail }), [email])}>{children}</Typed>;
}

export const useTyped = () => useContext(Typed);

/** The first name being typed, or the one of the example. */
export function TypedName({ or }: { or: string }) {
  return nameIn(useTyped().email) ?? or;
}

/** The company being typed, or the one of the example. */
export function TypedCompany({ or }: { or: string }) {
  return companyIn(useTyped().email) ?? or;
}
