'use client';

import Link from 'next/link';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import styles from './Tabs.module.css';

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

/** Says on the row itself, as `data-more`, at which ends there is more to scroll to. */
function useMoreAtEdges(row: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const nav = row.current;
    if (!nav) return;
    const look = () => {
      const rest = nav.scrollWidth - nav.clientWidth - nav.scrollLeft;
      const more = [nav.scrollLeft > 4 ? 'start' : '', rest > 4 ? 'end' : ''].filter(Boolean);
      if (more.length > 0) nav.setAttribute('data-more', more.join(' '));
      else nav.removeAttribute('data-more');
    };
    look();
    nav.addEventListener('scroll', look, { passive: true });
    const sizes = new ResizeObserver(look);
    sizes.observe(nav);
    return () => {
      nav.removeEventListener('scroll', look);
      sizes.disconnect();
    };
  }, [row]);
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
  useMoreAtEdges(row);
  return (
    <nav ref={row} className={className} aria-label={label}>
      {children}
    </nav>
  );
}

/** Five parts or more: a row that scrolls, fades where there is more, and opens at the current. */
export function Tabs({
  label,
  options,
  current,
  ...rest
}: {
  label: string;
  options: { value: string; label: string; href: string; count?: number }[];
  current: string;
  'data-testid'?: string;
}) {
  const row = useRef<HTMLElement>(null);
  useCurrentInView(row, current);
  useMoreAtEdges(row);
  return (
    <nav ref={row} className={styles.tabs} aria-label={label} data-testid={rest['data-testid']}>
      {options.map((option) => (
        <Link
          key={option.value}
          href={option.href}
          scroll={false}
          aria-current={option.value === current ? 'page' : undefined}
        >
          {option.label}
          {option.count === undefined ? null : <span>{option.count.toLocaleString('en-IN')}</span>}
        </Link>
      ))}
    </nav>
  );
}
