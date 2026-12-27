'use client';

import Link from 'next/link';
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Button, Icon, useReorder, type IconName } from '@/components/ui';
import styles from './moves.module.css';

export interface Move {
  key: string;
  icon: IconName;
  title: string;
  /** The role and the company. Untrusted text: shown as text only. */
  about: ReactNode;
  /** The company alone: what tells two like it apart while it waits its turn. */
  who: string | null;
  when: string | null;
  isUrgent: boolean;
  /** The figure it is about, large beside it: what is offered, the time that is booked. */
  figure?: { value: string; label: string };
  /** The one thing to do about it. */
  action: ReactNode;
}

const SHOWN = 3;
/** Past this a swipe puts the move off; before it the card comes back. */
const SWIPE_PX = 72;
const WORD = ['', 'One move', 'Two moves', 'Three moves'];

/**
 * What waits for the person, most pressing on top. "Later" or a swipe puts the top one behind
 * the others: nothing is marked as done here, a move goes away once it is really done.
 */
export function MoveStack({ moves }: { moves: Move[] }) {
  const [putOff, setPutOff] = useState<string[]>([]);
  const [said, setSaid] = useState('');
  const swipe = useRef<{ x: number; id: number } | null>(null);
  // Those put off stand last, in the order they were put off. New ones keep their own place.
  const later = putOff.filter((key) => moves.some((move) => move.key === key));
  const order = [
    ...moves.filter((move) => !later.includes(move.key)),
    ...later.flatMap((key) => moves.filter((move) => move.key === key)),
  ];
  const shown = order.slice(0, SHOWN);
  const list = useReorder<HTMLOListElement>(shown.map((move) => move.key).join());

  const toFront = (key: string) => {
    const before = order.slice(
      0,
      order.findIndex((move) => move.key === key),
    );
    const passed = before.map((move) => move.key);
    setPutOff([...later.filter((item) => item !== key && !passed.includes(item)), ...passed]);
    setSaid(`Now on top: ${moves.find((move) => move.key === key)?.title ?? ''}`);
    // The button pressed is gone or has moved: the keyboard goes on from the new top one.
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>('[data-front] a, [data-front] button')
        ?.focus({ preventScroll: true }),
    );
  };
  const next = shown[1];

  const onDown = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse' || !next) return;
    swipe.current = { x: event.clientX, id: event.pointerId };
  };
  const onMove = (event: PointerEvent<HTMLElement>) => {
    if (swipe.current?.id !== event.pointerId) return;
    const by = event.clientX - swipe.current.x;
    event.currentTarget.style.transform = `translateX(${by}px) rotate(${by / 60}deg)`;
  };
  const onEnd = (event: PointerEvent<HTMLElement>) => {
    const start = swipe.current;
    if (start?.id !== event.pointerId) return;
    swipe.current = null;
    const by = event.type === 'pointerup' ? event.clientX - start.x : 0;
    const from = event.currentTarget.style.transform;
    event.currentTarget.style.transform = '';
    if (Math.abs(by) > SWIPE_PX && next) toFront(next.key);
    else if (from) {
      event.currentTarget.animate([{ transform: from }, { transform: 'none' }], {
        duration: 200,
        easing: 'ease-out',
      });
    }
  };

  return (
    <section className={styles.moves} data-testid="next-steps" aria-labelledby="next-title">
      <header>
        <h2 id="next-title">{WORD[shown.length]} for today</h2>
        {moves.length > SHOWN ? <Link href="/tracker">{moves.length - SHOWN} more</Link> : null}
      </header>
      <ol ref={list}>
        {shown.map((move, index) =>
          index === 0 ? (
            <li
              key={move.key}
              data-move-key={move.key}
              data-front
              data-urgent={move.isUrgent || undefined}
              data-figure={move.figure ? true : undefined}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onEnd}
              onPointerCancel={onEnd}
            >
              <span className={styles.icon}>
                <Icon name={move.icon} />
              </span>
              <div className={styles.words}>
                <h3>{move.title}</h3>
                <p>{move.about}</p>
                {move.when ? (
                  <p className={styles.when}>
                    <Icon name="clock" size="sm" /> {move.when}
                  </p>
                ) : null}
              </div>
              {move.figure ? (
                <p className={styles.figure}>
                  <b>{move.figure.value}</b>
                  <span>{move.figure.label}</span>
                </p>
              ) : null}
              <div className={styles.actions}>
                {move.action}
                {next ? (
                  <Button variant="ghost" onClick={() => toFront(next.key)}>
                    Later<span className="visually-hidden">: {move.title}</span>
                  </Button>
                ) : null}
              </div>
            </li>
          ) : (
            <li key={move.key} data-move-key={move.key} data-urgent={move.isUrgent || undefined}>
              <button type="button" onClick={() => toFront(move.key)}>
                <Icon name={move.icon} size="sm" />
                <span className={styles.name}>{move.title}</span>
                <span className={styles.short}>{move.who}</span>
                <span className="visually-hidden">Bring to the top</span>
              </button>
            </li>
          ),
        )}
      </ol>
      <p className="visually-hidden" role="status">
        {said}
      </p>
    </section>
  );
}
