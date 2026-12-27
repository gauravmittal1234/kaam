'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** The parts of a preparation. On a phone they are one line that scrolls: the open one is kept in sight. */
export function PartsNav({ className, children }: { className?: string; children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const line = nav.current;
    const open = line?.querySelector<HTMLElement>('[aria-current]');
    if (line && open) line.scrollLeft = open.offsetLeft - (line.clientWidth - open.offsetWidth) / 2;
  }, []);
  return (
    <nav ref={nav} className={className} aria-label="Parts of your preparation">
      {children}
    </nav>
  );
}
