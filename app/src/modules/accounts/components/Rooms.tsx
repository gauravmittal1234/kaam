'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/ui';
import styles from './rooms.module.css';

/** How far a door stands open: to nobody else, to those let in, to whoever comes. */
export type DoorState = 'shut' | 'ajar' | 'open';

const LEAF: Record<DoorState, string> = {
  shut: 'M14 6h28v56H14z',
  ajar: 'M14 6l17 5v56l-17-5z',
  open: 'M14 6l7 6v58l-7-8z',
};
const LIGHT: Record<DoorState, string | null> = {
  shut: null,
  ajar: 'M31 62h11l10 10H37z',
  open: 'M14 62h28l12 10H20z',
};
const KNOB: Record<DoorState, [number, number]> = {
  shut: [37, 35],
  ajar: [27, 39],
  open: [19, 40],
};

/** A door, drawn: what is behind it is private, shared or public. The words beside it say which. */
export function Door({ state }: { state: DoorState }) {
  const [x, y] = KNOB[state];
  return (
    <svg viewBox="0 0 56 76" className={styles.door} aria-hidden="true" data-state={state}>
      <path d="M10 62V2h36v60" className={styles.jamb} />
      <path d="M14 6h28v56H14z" className={styles.behind} />
      {LIGHT[state] ? <path d={LIGHT[state]} className={styles.light} /> : null}
      <path d={LEAF[state]} className={styles.leaf} />
      <circle cx={x} cy={y} r="2" className={styles.knob} />
      <path d="M4 62h48" className={styles.floor} />
    </svg>
  );
}

/**
 * One room: who has the key, and what stands in it. On a phone the doors come first, all in one
 * look, and a press shows what is behind one of them.
 */
export function Room({
  door,
  title,
  text,
  children,
}: {
  door: DoorState;
  title: string;
  text: string;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const inside = useId();
  return (
    <section className={styles.room} data-door={door} data-open={isOpen || undefined}>
      <header>
        <Door state={door} />
        <div>
          <h3>{title}</h3>
          <p>{text}</p>
        </div>
        <button
          type="button"
          className={styles.look}
          aria-expanded={isOpen}
          aria-controls={inside}
          aria-label={`${title}: see what is in here`}
          onClick={() => setOpen(!isOpen)}
        >
          <Icon name="down" />
        </button>
      </header>
      <ul id={inside}>{children}</ul>
    </section>
  );
}

/** Something in a room. With an address, the whole line opens the place to change it. */
export function RoomItem({
  icon,
  title,
  note,
  href,
}: {
  icon: IconName;
  title: string;
  note?: string | undefined;
  href?: string;
}) {
  return (
    <li>
      <Icon name={icon} size="sm" />
      {href ? <Link href={href}>{title}</Link> : <span className={styles.what}>{title}</span>}
      {note ? <span className={styles.note}>{note}</span> : null}
      {href ? <Icon name="next" size="sm" /> : null}
    </li>
  );
}

export function Rooms({
  children,
  isEven,
  ...rest
}: {
  children: ReactNode;
  /** Every room is as large as the next. Without it the first is dark and stands beside the rest. */
  isEven?: boolean;
  'data-testid'?: string;
}) {
  return (
    <div className={styles.rooms} data-even={isEven || undefined} data-testid={rest['data-testid']}>
      {children}
    </div>
  );
}
