import type { ReactNode } from 'react';
import styles from './DotLine.module.css';

/**
 * Short facts on one line with a dot between them: a role, a place, a date. Each fact stays
 * whole when there is room for it, and one that moves to the next line leaves its dot behind,
 * so no line ends or begins with one. Empty facts are left out.
 */
export function DotLine({ items, className }: { items: ReactNode[]; className?: string }) {
  const shown = items.filter((item) => item !== null && item !== undefined && item !== false);
  return (
    <span className={[styles.line, className].filter(Boolean).join(' ')}>
      <span>
        {shown.map((item, index) => (
          <span key={index}>
            {index > 0 ? <span className="visually-hidden">, </span> : null}
            {item}
          </span>
        ))}
      </span>
    </span>
  );
}
