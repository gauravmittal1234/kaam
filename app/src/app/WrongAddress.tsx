'use client';

import { usePathname } from 'next/navigation';

/** The address that leads nowhere, so that a slip in it can be seen. Shown as text only. */
export function WrongAddress() {
  return <strong>{usePathname()}</strong>;
}
