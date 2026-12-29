'use client';

import { useId, useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui';
import own from './role.module.css';

/**
 * On a phone, what is marked `data-rest` inside waits for one press. On a wider screen all of it
 * is there and there is no button, unless it folds everywhere.
 */
export function PhoneFold({
  label,
  openLabel,
  isEverywhere,
  children,
}: {
  label: string;
  openLabel: string;
  isEverywhere?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  return (
    <div
      className={own.phoneFold}
      data-open={isOpen || undefined}
      data-everywhere={isEverywhere || undefined}
    >
      <div id={id}>{children}</div>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={id}
        onClick={() => setOpen(!isOpen)}
      >
        {isOpen ? openLabel : label}
        <Icon name="down" size="sm" />
      </button>
    </div>
  );
}
