'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { Drawer } from './Overlay';
import phone from './phone.module.css';
import styles from './SheetRow.module.css';
import { useIsPhone } from './Unfold';

/** Rows of settings under each other. With room they are what the rows would open, one by one. */
export function SheetRows({ children }: { children: ReactNode }) {
  return <div className={styles.rows}>{children}</div>;
}

/**
 * A part of a page that a phone keeps behind one row: its icon, its name and how it is set now. A
 * press opens it as a sheet. With room it simply stands there. What is inside may come from the
 * server.
 */
export function SheetRow({
  id,
  icon,
  title,
  value,
  children,
}: {
  /** The `id` of what is inside: an address that ends in it opens the sheet. */
  id?: string;
  icon: IconName;
  title: string;
  /** How it is set now, in one or two words. */
  value?: string | null;
  children: ReactNode;
}) {
  const isPhone = useIsPhone();
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    if (!id) return;
    const look = () => {
      if (window.location.hash === `#${id}`) setOpen(true);
    };
    look();
    window.addEventListener('hashchange', look);
    return () => window.removeEventListener('hashchange', look);
  }, [id]);
  return (
    <>
      <button
        type="button"
        className={`${styles.row} ${phone.phone}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Icon name={icon} />
        <span>{title}</span>
        {value ? <small>{value}</small> : null}
        <Icon name="next" size="sm" />
      </button>
      {isPhone ? (
        <Drawer title={title} isOpen={isOpen} onClose={() => setOpen(false)}>
          <div className={styles.inside}>{children}</div>
        </Drawer>
      ) : (
        <div className={`${styles.through} ${phone.wide}`}>{children}</div>
      )}
    </>
  );
}
