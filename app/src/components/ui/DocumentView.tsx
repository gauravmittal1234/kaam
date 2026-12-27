'use client';

import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { Drawer } from './Overlay';
import styles from './DocumentView.module.css';

export interface RailItem {
  key: string;
  icon: IconName;
  /** One word: "People", "Proof", "Files". */
  label: string;
  /** How many it holds. */
  count?: number;
  /** Something in it needs the reader. */
  isYours?: boolean;
  /** The title of its drawer, when the word is not enough. */
  title?: string;
  content: ReactNode;
}

/**
 * Something to read in the middle, at the width of a letter. What belongs to it stands behind at
 * most four buttons at the side, each opening a drawer. On a phone those buttons and the main
 * action share one bar at the foot, and a drawer comes up as a sheet.
 */
export function DocumentView({
  rail,
  action,
  note,
  children,
}: {
  rail: RailItem[];
  /** The one filled button, such as "Approve and send". */
  action?: ReactNode;
  /** What the action does, in a line. */
  note?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className={styles.view} data-action={action ? true : undefined}>
      <div className={styles.page}>{children}</div>
      <div className={styles.foot}>
        <div className={styles.rail} role="group" aria-label="About this">
          {rail.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-haspopup="dialog"
              onClick={() => setOpen(item.key)}
            >
              <span className={styles.icon} data-yours={item.isYours || undefined}>
                <Icon name={item.icon} />
              </span>
              <span>
                {item.label}
                {item.count ? <b> {item.count}</b> : null}
                {item.isYours ? <span className="visually-hidden">, needs you</span> : null}
              </span>
            </button>
          ))}
        </div>
        {action ? (
          <div className={styles.action}>
            {note ? <p>{note}</p> : null}
            {action}
          </div>
        ) : null}
      </div>
      {rail.map((item) => (
        <Drawer
          key={item.key}
          title={item.title ?? item.label}
          isOpen={open === item.key}
          onClose={() => setOpen(null)}
        >
          {item.content}
        </Drawer>
      ))}
    </div>
  );
}
