import type { ReactNode } from 'react';
import { Badge, Card, Icon, Popover } from '@/components/ui';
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

/** A part of a staff page: a small title on the ground, how it works behind it, one card. */
export function Part({
  title,
  help,
  actions,
  children,
  ...rest
}: {
  title: string;
  /** What not everybody needs each time. */
  help?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <section className={styles.part} aria-label={title} data-testid={rest['data-testid']}>
      <header>
        <h2>{title}</h2>
        {help ? (
          <Popover label={`About: ${title}`} title={title} isIconOnly>
            <p>{help}</p>
          </Popover>
        ) : null}
        {actions ? <div>{actions}</div> : null}
      </header>
      <Card>{children}</Card>
    </section>
  );
}

/**
 * A dense list, one line for each record. On a phone a row is its first cell, then the facts on
 * one quiet line, then its buttons.
 */
export function Table({
  label,
  columns,
  children,
}: {
  label: string;
  /** Empty text for a column of buttons. */
  columns: string[];
  children: ReactNode;
}) {
  return (
    <table className={styles.table} aria-label={label}>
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
  kind,
}: {
  /** Said before the value on a phone, where the column has no heading. */
  label?: string;
  children: ReactNode;
  isNumber?: boolean;
  /** Nothing in it: left out on a phone. */
  isEmpty?: boolean;
  /** main: names the record. actions: its buttons, at the end. */
  kind?: 'main' | 'actions';
}) {
  return (
    <td
      data-label={label}
      data-kind={kind}
      data-number={isNumber ? '' : undefined}
      data-empty={isEmpty ? '' : undefined}
    >
      {kind === 'actions' ? <div className={styles.buttons}>{children}</div> : children}
    </td>
  );
}

/** A queue with nobody in it. */
export function NoneWaiting({ children }: { children: ReactNode }) {
  return (
    <p className={styles.none}>
      <Icon name="check" size="sm" />
      {children}
    </p>
  );
}

/** Find something by the name people know it by. */
export function Search({
  action,
  name,
  label,
  value,
  hidden,
}: {
  action: string;
  name: string;
  label: string;
  value: string;
  /** What the address keeps beside the search. */
  hidden?: Record<string, string>;
}) {
  return (
    <form method="get" action={action} role="search" className={styles.search}>
      {Object.entries(hidden ?? {}).map(([key, kept]) => (
        <input key={key} type="hidden" name={key} value={kept} />
      ))}
      <Icon name="search" size="sm" />
      <input
        type="search"
        name={name}
        aria-label={label}
        placeholder={label}
        defaultValue={value}
        maxLength={120}
        autoComplete="off"
      />
    </form>
  );
}
