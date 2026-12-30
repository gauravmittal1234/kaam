'use client';

import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './TipSlot.module.css';

export interface OpenTip {
  id: string;
  title: string;
  text: string;
  /** All of it on a phone, in one line. */
  short: string;
}
/** The one tip of this page, from the frame around it. Null: there is none, or it was closed. */
const Open = createContext<{ tip: OpenTip; close: () => void } | null>(null);

export function TipProvider({
  tip,
  onClose,
  children,
}: {
  tip: OpenTip | null;
  onClose: () => void;
  children: ReactNode;
}) {
  return <Open.Provider value={tip ? { tip, close: onClose } : null}>{children}</Open.Provider>;
}

/**
 * Where a tip stands: a line of its own in the page, right above what it speaks about. It takes
 * room instead of lying over something, so it can hide neither its subject nor a button. Nothing
 * is drawn when the tip is not the one for this page. It is quieter than anything the page asks
 * for, and a page with an urgent next step leaves the slot out.
 */
export function TipSlot({ id, isInset }: { id: string; isInset?: boolean }) {
  const open = useContext(Open);
  const title = useId();
  // The control is marked only once React has taken this part of the page over: a mark set
  // earlier would differ from what the server sent.
  const [isLive, setLive] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setLive(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  if (open?.tip.id !== id) return null;
  return (
    <div
      className={styles.tip}
      role="group"
      aria-labelledby={title}
      data-inset={isInset || undefined}
      data-testid="tip"
      data-tip-id={id}
      data-live={isLive || undefined}
    >
      <Icon name="idea" />
      <p>
        <span className={styles.whole}>
          <b id={title}>{open.tip.title}</b> {open.tip.text}
        </span>
        <span className={styles.short}>{open.tip.short}</span>
      </p>
      <button type="button" onClick={open.close}>
        Got it
      </button>
    </div>
  );
}
