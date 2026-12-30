'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Icon } from '@/components/ui';
import { MatchesComputing } from './MatchesComputing';
import styles from './rail.module.css';

/**
 * A few jobs, side by side to push along with a finger, a wheel or the arrows, or as a list. While they are being
 * looked for it holds their places and asks again; what then comes in, comes in one by one.
 */
export function JobsRail({
  title,
  about,
  link,
  label,
  isWaiting = false,
  isList = false,
  children,
}: {
  title: string;
  about?: ReactNode;
  link?: ReactNode;
  /** The name of the list. */
  label: string;
  isWaiting?: boolean;
  /** One under the other in a card, for `brief` rows: nothing to push along. */
  isList?: boolean;
  /** One `li` for each. */
  children: ReactNode;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [ends, setEnds] = useState({ isStart: true, isEnd: true });
  // Known only to a page that saw them on their way: opening Home later moves nothing.
  const [hasWaited, setHasWaited] = useState(isWaiting);
  if (isWaiting && !hasWaited) setHasWaited(true);

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const measure = () => {
      const isStart = element.scrollLeft < 8;
      const isEnd = element.scrollLeft + element.clientWidth > element.scrollWidth - 8;
      setEnds((was) => (was.isStart === isStart && was.isEnd === isEnd ? was : { isStart, isEnd }));
    };
    measure();
    element.addEventListener('scroll', measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      element.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [children]);

  const push = (way: 1 | -1) => {
    const element = list.current;
    if (!element) return;
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollBy({
      left: way * element.clientWidth * 0.8,
      behavior: isStill ? 'auto' : 'smooth',
    });
  };
  const canMove = !(ends.isStart && ends.isEnd);

  return (
    <section
      className={styles.rail}
      data-list={isList || undefined}
      data-edge={isList || undefined}
      aria-label={title}
    >
      <header>
        <div>
          <h2>{title}</h2>
          {about ? <p>{about}</p> : null}
        </div>
        {link}
        {canMove ? (
          <div className={styles.arrows}>
            <Button
              iconOnly
              aria-label="Earlier jobs"
              disabled={ends.isStart}
              onClick={() => push(-1)}
            >
              <Icon name="back" />
            </Button>
            <Button iconOnly aria-label="More jobs" disabled={ends.isEnd} onClick={() => push(1)}>
              <Icon name="next" />
            </Button>
          </div>
        ) : null}
      </header>
      <ol
        ref={list}
        aria-label={label}
        aria-busy={isWaiting || undefined}
        data-arrived={(hasWaited && !isWaiting) || undefined}
      >
        {children}
      </ol>
      {isWaiting ? <MatchesComputing /> : null}
    </section>
  );
}
