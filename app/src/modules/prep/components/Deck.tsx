'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Button, Icon, Segmented } from '@/components/ui';
import styles from './deck.module.css';

export interface Slide {
  id: string;
  title: string;
  /** From which plan on it is read. */
  from: Minutes;
  content: ReactNode;
}
const PLANS = [5, 15, 60] as const;
type Minutes = (typeof PLANS)[number];
const SWIPE = 56;

/** A briefing read one card at a time, as long as there is time for. */
export function Deck({ slides }: { slides: Slide[] }) {
  const [minutes, setMinutes] = useState<Minutes>(15);
  const [open, setOpen] = useState(0);
  const from = useRef<{ x: number; y: number } | null>(null);
  const deck = useRef<HTMLDivElement>(null);
  const shown = slides.filter((slide) => slide.from <= minutes);
  const at = Math.min(open, shown.length - 1);

  function go(to: number) {
    if (to < 0 || to >= shown.length) return;
    setOpen(to);
    // The top of the next card, not the middle of it.
    const top = deck.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) deck.current?.scrollIntoView({ block: 'start' });
  }

  return (
    <div className={styles.deck}>
      <div className={styles.bar}>
        <Segmented
          label="How long do you have?"
          options={PLANS.map((plan) => ({ value: String(plan), label: `${plan} min` }))}
          current={String(minutes)}
          onChange={(value) => {
            setMinutes(Number(value) as Minutes);
            setOpen(0);
          }}
        />
        <ol className={styles.dots} aria-label="Cards">
          {shown.map((slide, index) => (
            <li key={slide.id}>
              <button
                type="button"
                aria-label={`${index + 1}. ${slide.title}`}
                aria-current={index === at ? 'step' : undefined}
                data-read={index < at || undefined}
                onClick={() => go(index)}
              />
            </li>
          ))}
        </ol>
      </div>
      <div
        ref={deck}
        className={styles.stage}
        role="group"
        aria-roledescription="cards"
        aria-label={`Card ${at + 1} of ${shown.length}`}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'ArrowRight') go(at + 1);
          if (event.key === 'ArrowLeft') go(at - 1);
        }}
        onTouchStart={(event) => {
          const touch = event.touches[0];
          from.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={(event) => {
          const touch = event.changedTouches[0];
          if (!from.current || !touch) return;
          const across = touch.clientX - from.current.x;
          const down = Math.abs(touch.clientY - from.current.y);
          if (Math.abs(across) > SWIPE && Math.abs(across) > down * 2) {
            go(across < 0 ? at + 1 : at - 1);
          }
        }}
      >
        {slides.map((slide) => (
          <article
            key={slide.id}
            className={styles.slide}
            data-open={slide.id === shown[at]?.id || undefined}
          >
            {slide.content}
          </article>
        ))}
      </div>
      <div className={styles.foot}>
        <Button variant="ghost" disabled={at === 0} onClick={() => go(at - 1)}>
          Back
        </Button>
        <p aria-live="polite">
          {at + 1} of {shown.length}
        </p>
        {at < shown.length - 1 ? (
          <Button variant="primary" onClick={() => go(at + 1)}>
            {shown[at + 1]?.title}
            <Icon name="next" size="sm" />
          </Button>
        ) : (
          <Button onClick={() => go(0)}>From the start</Button>
        )}
      </div>
    </div>
  );
}
