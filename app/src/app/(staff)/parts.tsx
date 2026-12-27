import type { ReactNode } from 'react';
import { Badge, Card, CardBody } from '@/components/ui';
import { formatClock } from './format';
import styles from './staff.module.css';

/** A time limit still running: how long is left, or that it has passed. In a table its column names it. */
export function Clock({ label, dueAt, now }: { label?: string; dueAt: Date; now: Date }) {
  const { text, isLate } = formatClock(dueAt, now);
  const isSoon = dueAt.getTime() - now.getTime() < 3 * 3_600_000;
  return (
    <Badge tone={isLate ? 'red' : isSoon ? 'amber' : 'neutral'}>
      {label ? `${label}: ${text}` : text}
    </Badge>
  );
}

/** Words somebody else wrote. React escapes them; they are never shown as markup or links. */
export function Quote({ children }: { children: string }) {
  return <blockquote className={styles.quote}>{children}</blockquote>;
}

export function Facts({ children }: { children: ReactNode }) {
  return <div className={styles.facts}>{children}</div>;
}

/** Label and value, one under the other, for a record's own page. */
export function FactList({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className={styles.factList}>
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A dense list. On a phone each row stands as a block, with its headings beside the values. */
export function Table({
  label,
  columns,
  isCompact,
  children,
}: {
  label: string;
  /** On a phone: the first column on its own line, the rest beside each other, no headings. */
  isCompact?: boolean;
  /** Empty text for a column of buttons. */
  columns: string[];
  children: ReactNode;
}) {
  return (
    <table className={styles.table} aria-label={label} data-compact={isCompact ? '' : undefined}>
      <thead>
        <tr>
          {columns.map((column, index) => (
            <th key={index} scope="col">
              {column || <span className="visually-hidden">Actions</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

export function Cell({
  label,
  children,
  isNumber,
  isEmpty,
}: {
  /** The heading, for a phone. */
  label?: string;
  children: ReactNode;
  isNumber?: boolean;
  /** Nothing in it: left out on a phone. */
  isEmpty?: boolean;
}) {
  return (
    <td
      data-label={label}
      data-number={isNumber ? '' : undefined}
      data-empty={isEmpty ? '' : undefined}
    >
      {children}
    </td>
  );
}

/** A queue with nobody in it. */
export function NoneWaiting({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardBody className={styles.none}>{children}</CardBody>
    </Card>
  );
}
