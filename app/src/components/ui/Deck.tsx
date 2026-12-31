'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { useCurrentInView, useMoreAtEdges } from './TabRow';
import { nextSlim, type Slim } from './slim';
import styles from './Deck.module.css';

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** The first line of a page: its title and the ways to look at it, on the white band. */
export function DeckHead({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={join(styles.head, className)}>{children}</div>;
}

/**
 * The line with the bar, the last of the white band. It goes away with the page while reading on,
 * and comes back under the top bar at the first turn back up, so a search is never far. Put it
 * straight into the `Stack` of the page, right after the `DeckHead`: it stays as long as that does.
 */
export function DeckRow({
  children,
  className,
  isBusy,
}: {
  children: ReactNode;
  className?: string;
  /** What it was just told is not in the list yet. */
  isBusy?: boolean;
}) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let was = window.scrollY;
    let now: Slim = 'rest';
    const look = () => {
      const element = row.current;
      const before = element?.previousElementSibling;
      if (!element || !before) return;
      const y = window.scrollY;
      const next = nextSlim({
        now,
        // Its own place in the page is still in view under the top bar.
        isInPlace:
          before.getBoundingClientRect().bottom >=
          (Number.parseFloat(getComputedStyle(element).top) || 0) - 1,
        by: y - was,
        isInUse: element.querySelector(':popover-open') !== null,
      });
      was = y;
      if (next === now) return;
      now = next;
      element.setAttribute('data-slim', next);
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, []);
  return (
    <div ref={row} className={join(styles.row, className)} data-busy={isBusy || undefined}>
      {children}
    </div>
  );
}

/** What a page is searched or steered with, as one box. Put `BarPart`s in it. */
export function Bar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className={styles.bar}>
      {children}
    </div>
  );
}
/** The box itself, for a form that is a bar. */
export const barClass = styles.bar!;

/**
 * One thing a bar asks, as the answer it has now. A press opens it to be changed right there.
 * `isEmpty`: nothing is chosen, and the words say what it is about.
 */
export function BarPart({
  name,
  icon,
  value,
  more = 0,
  isEmpty,
  isGrowing,
  hasLine,
  isAtEnd,
  isNamed,
  children,
}: {
  /** What it is about: read out before the answer. */
  name: string;
  icon: IconName;
  value: string;
  /** How many more than the one that is written. */
  more?: number;
  isEmpty?: boolean;
  /** It takes its share of the bar. Otherwise it is as wide as its words. */
  isGrowing?: boolean;
  /** A line before it, after something that is not a part. */
  hasLine?: boolean;
  isAtEnd?: boolean;
  /** It stands alone: the name is seen, and the answer is in what it opens. */
  isNamed?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div
      className={styles.part}
      data-bar-part
      data-grow={isGrowing || undefined}
      data-line={hasLine || undefined}
      data-alone={isNamed || undefined}
    >
      <button
        type="button"
        popoverTarget={id}
        className={styles.partButton}
        data-empty={isEmpty || undefined}
      >
        <Icon name={icon} size="sm" />
        <span>
          {isNamed ? name : null}
          <span className="visually-hidden">
            {isNamed ? null : name}:{isNamed ? ` ${value}` : ' '}
          </span>
          {isNamed ? null : value}
        </span>
        {more > 0 ? (
          <b>
            +{more}
            <span className="visually-hidden"> more</span>
          </b>
        ) : null}
        <Icon name="down" size="sm" />
      </button>
      <div
        id={id}
        popover="auto"
        role="group"
        aria-label={name}
        className={styles.pop}
        data-at-end={isAtEnd || undefined}
      >
        {children}
      </div>
    </div>
  );
}

/** The line over a list, on the ground: how many, what narrows it, how it is ordered. */
export function Strip({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={join(styles.strip, className)}>{children}</div>;
}

/** Things in one line that scrolls sideways, and fades out where there is more. */
export function Sideways({ children, className }: { children: ReactNode; className?: string }) {
  const line = useRef<HTMLDivElement>(null);
  useMoreAtEdges(line);
  return (
    <div ref={line} className={join(styles.sideways, className)}>
      {children}
    </div>
  );
}

/** A press that narrows the list, or, when it is on, takes that off again. */
export function ChipLink({
  href,
  label,
  count,
  isOn,
}: {
  href: string;
  label: string;
  count?: number;
  isOn?: boolean;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      className={styles.chip}
      data-on={isOn || undefined}
      aria-label={isOn ? `Remove ${label}` : undefined}
    >
      {label}
      {count === undefined ? null : <b>{count.toLocaleString('en-IN')}</b>}
      {isOn ? <Icon name="x" size="sm" /> : null}
    </Link>
  );
}

export interface Choice {
  value: string;
  label: string;
  /** Where it leads. Left out: the list is on the page already, and `onPick` narrows it. */
  href?: string;
  onPick?: () => void;
  count?: number;
  testId?: string;
}

/** Which part of the list is shown, one of several, on the ground over it: the stages. */
export function ChoiceChips({
  label,
  options,
  current,
  className,
  ...rest
}: {
  label: string;
  options: Choice[];
  current: string;
  className?: string;
  'data-testid'?: string;
  /** A short list on a phone is read whole. */
  'data-few'?: boolean;
}) {
  const line = useRef<HTMLElement>(null);
  useCurrentInView(line, current);
  useMoreAtEdges(line);
  return (
    <nav
      ref={line}
      aria-label={label}
      className={join(styles.sideways, styles.choices, className)}
      {...rest}
    >
      {options.map((option) => {
        const words = (
          <>
            {option.label}
            {option.count === undefined ? null : (
              <>
                {' '}
                <b>{option.count.toLocaleString('en-IN')}</b>
              </>
            )}
          </>
        );
        const isOn = option.value === current;
        return option.href === undefined ? (
          <button key={option.value} type="button" aria-pressed={isOn} onClick={option.onPick}>
            {words}
          </button>
        ) : (
          <Link
            key={option.value}
            href={option.href}
            scroll={false}
            aria-current={isOn ? 'page' : undefined}
            data-testid={option.testId}
          >
            {words}
          </Link>
        );
      })}
    </nav>
  );
}
