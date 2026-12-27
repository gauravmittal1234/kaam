import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './DataTable.module.css';

export interface Column<Row> {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** Figures and amounts stand at the end, one under the other. */
  isNumber?: boolean;
  /** The address that sorts by this column, and how it is sorted now. */
  sort?: { href: string; now?: 'ascending' | 'descending' };
  /** Its place on a phone, where each row becomes a record. Left out: not shown there. */
  onPhone?: 'title' | 'detail' | 'value' | 'action';
}

/** Many records with the same facts, to compare down a column. Fewer than five: `RecordRow`. */
export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  rowHref,
  rowTestId,
}: {
  /** What the table holds, for a screen reader. */
  caption: string;
  /** The first one names the record, and is its link. */
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string | number;
  rowHref?: (row: Row) => string;
  rowTestId?: string;
}) {
  return (
    <table className={styles.table}>
      <caption className="visually-hidden">{caption}</caption>
      <thead>
        <tr>
          {columns.map(({ key, header, isNumber, sort }) => (
            <th
              key={key}
              scope="col"
              data-number={isNumber || undefined}
              aria-sort={sort ? (sort.now ?? 'none') : undefined}
            >
              {sort ? (
                <Link href={sort.href} scroll={false} data-now={sort.now}>
                  {header}
                  <Icon name="down" size="sm" />
                </Link>
              ) : (
                header
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={rowKey(row)} data-testid={rowTestId} data-link={rowHref ? true : undefined}>
            {columns.map(({ key, cell, isNumber, onPhone }, index) => {
              const facts = {
                'data-number': isNumber || undefined,
                'data-phone': onPhone ?? 'hide',
              };
              return index === 0 ? (
                <th key={key} scope="row" {...facts}>
                  {rowHref ? <Link href={rowHref(row)}>{cell(row)}</Link> : cell(row)}
                </th>
              ) : (
                <td key={key} {...facts}>
                  {cell(row)}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
