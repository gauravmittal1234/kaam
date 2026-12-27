'use client';

import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

/** In a row that scrolls sideways, as on a phone, brings the current part to the middle. */
export function useCurrentInView(row: RefObject<HTMLElement | null>, at: string): void {
  useEffect(() => {
    const nav = row.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current]');
    if (!nav || !current || nav.scrollWidth <= nav.clientWidth) return;
    const from = current.getBoundingClientRect().left - nav.getBoundingClientRect().left;
    nav.scrollBy({ left: from - (nav.clientWidth - current.offsetWidth) / 2, behavior: 'instant' });
  }, [row, at]);
}

/** Links to the parts of one section, with the current one always on the screen. */
export function TabRow({
  label,
  current,
  className,
  children,
}: {
  label: string;
  current: string;
  className?: string | undefined;
  children: ReactNode;
}) {
  const row = useRef<HTMLElement>(null);
  useCurrentInView(row, current);
  return (
    <nav ref={row} className={className} aria-label={label}>
      {children}
    </nav>
  );
}
