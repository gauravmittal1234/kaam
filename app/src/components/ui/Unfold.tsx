'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { Drawer } from './Overlay';

const PHONE = '(max-width: 640px)';

const watch = (onChange: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
/** Whether this is a phone's width. On the server and until the page is ready: no. */
export const useIsPhone = () =>
  useSyncExternalStore(
    watch,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );

/**
 * What a row opens. With room it unfolds under the row; on a phone it is a sheet from the foot,
 * so the list stays where it is. Rendered only while the row is open.
 */
export function Unfold({
  title,
  onClose,
  className,
  children,
}: {
  /** The title of the sheet: what the row is called. */
  title: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const isPhone = useIsPhone();
  if (!isPhone) return <div className={className}>{children}</div>;
  return (
    <Drawer title={title} isOpen onClose={onClose}>
      {children}
    </Drawer>
  );
}
