'use client';

import { useState, type ReactNode } from 'react';
import { Drawer } from '@/components/ui';

/** One thing on the calendar that opens where it stands: all about it, in a drawer. */
export function OpenMark({
  name,
  title,
  className,
  kind,
  label,
  children,
}: {
  /** Read out, and shown on hover. */
  name: string;
  title: string;
  className?: string;
  kind: string;
  /** What the day has room for. */
  label: ReactNode;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        data-kind={kind}
        title={name}
        aria-label={name}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      <Drawer title={title} isOpen={isOpen} onClose={() => setOpen(false)}>
        {children}
      </Drawer>
    </>
  );
}

/**
 * Something that waits for an answer, in a list of only those. Once it is answered here it stays
 * where it was, to say what came of it, until the page is opened again.
 */
export function WhileWaiting({ isWaiting, children }: { isWaiting: boolean; children: ReactNode }) {
  const [wasWaiting] = useState(isWaiting);
  return isWaiting || wasWaiting ? children : null;
}

/** Shown only if it was there when the page was opened: it never comes in beside an answer. */
export function FromTheStart({ isShown, children }: { isShown: boolean; children: ReactNode }) {
  const [wasShown] = useState(isShown);
  return isShown && wasShown ? children : null;
}
