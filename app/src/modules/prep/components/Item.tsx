import type { ReactNode } from 'react';
import { Icon } from '@/components/ui';

/** One thing to have done before the interview. */
export function Item({
  isDone,
  title,
  children,
}: {
  isDone: boolean;
  title: string;
  children: ReactNode;
}) {
  return (
    <li data-done={isDone || undefined}>
      <i aria-hidden="true">{isDone ? <Icon name="check" size="sm" /> : null}</i>
      <span>
        <b>{title}</b>
        {children}
      </span>
    </li>
  );
}
