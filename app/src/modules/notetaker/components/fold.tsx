'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '@/components/ui';
import styles from './fold.module.css';

/** Up to here a page is one narrow column, and long parts are closed until asked for. */
const NARROW = '(max-width: 640px)';

/**
 * A part of a note that is a row to press on a phone, and simply stands there on a wide screen.
 * All of it is in the page either way: a link to a place inside, a search in the browser and a
 * printer open it.
 */
export function Fold({
  title,
  as: Title = 'h2',
  fact,
  count,
  isPlain,
  id,
  className,
  children,
  ...rest
}: {
  title: string;
  as?: 'h2' | 'h3' | 'p';
  /** The one thing to know without opening it. */
  fact?: ReactNode;
  count?: number;
  /** One of several like it, inside a part that is open. */
  isPlain?: boolean;
  id?: string;
  className?: string;
  children: ReactNode;
  'data-testid'?: string;
  'data-kind'?: string;
}) {
  const own = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const fold = own.current;
    if (!fold) return;
    const narrow = window.matchMedia(NARROW);
    const fit = () => {
      fold.open = !narrow.matches;
    };
    const reveal = (hash: string, isPressed: boolean) => {
      const place = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
      if (!place || !fold.contains(place) || fold.open) return;
      fold.open = true;
      // A press moves there by itself once it is open.
      if (!isPressed) place.scrollIntoView();
    };
    const pressed = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
      if (link) reveal(link.getAttribute('href') ?? '', true);
    };
    const moved = () => reveal(location.hash, false);
    const print = () => {
      if (fold.open) return;
      fold.open = true;
      window.addEventListener('afterprint', () => (fold.open = false), { once: true });
    };
    // One that was opened before this ran stays open.
    if (!narrow.matches) fold.open = true;
    moved();
    narrow.addEventListener('change', fit);
    document.addEventListener('click', pressed, true);
    window.addEventListener('hashchange', moved);
    window.addEventListener('beforeprint', print);
    return () => {
      narrow.removeEventListener('change', fit);
      document.removeEventListener('click', pressed, true);
      window.removeEventListener('hashchange', moved);
      window.removeEventListener('beforeprint', print);
    };
  }, []);
  return (
    <details
      ref={own}
      id={id}
      className={`${styles.fold} ${className ?? ''}`}
      data-plain={isPlain || undefined}
      // A browser opens the row a link points into before React has read the page.
      suppressHydrationWarning
      {...rest}
    >
      <summary>
        <span>
          <Title>{title}</Title>
          {fact ? <span className={styles.fact}>{fact}</span> : null}
        </span>
        {count && count > 1 ? (
          <span className={styles.count}>
            {count}
            <span className="visually-hidden"> in all</span>
          </span>
        ) : null}
        <Icon name="down" size="sm" />
      </summary>
      {children}
    </details>
  );
}
