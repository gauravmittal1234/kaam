import type { CompanyBrief } from '../types';
import styles from './prep.module.css';

/** "68", "1,240.5": the figure of a cell. Null when it holds none, or a loss. */
const figure = (cell: string | undefined) => {
  const found = /-?\d[\d,]*(?:\.\d+)?/.exec(cell ?? '');
  return found && !/[(-]/.test((cell ?? '').trim().charAt(0))
    ? Number(found[0].replace(/,/g, ''))
    : null;
};
const HIGH = 120;
/** "68" in "₹ crore" is written "₹68 crore". */
const inUnit = (cell: string, unit: string) =>
  unit.startsWith('₹') ? `₹${cell.replace(/^₹\s*/, '')}${unit.slice(1)}` : `${cell} ${unit}`;

/** The first line of the table that can be drawn, as columns: a figure in every period, two or more. */
export function MoneyColumns({
  table,
  isDark,
}: {
  table: CompanyBrief['moneyTable'];
  isDark?: boolean;
}) {
  const { periods } = table;
  const row = table.rows.find(
    ({ values }) =>
      periods.length > 1 && periods.every((_, index) => figure(values[index]) !== null),
  );
  if (!row) return null;
  const values = periods.map((_, index) => figure(row.values[index]) ?? 0);
  const most = Math.max(...values);
  const last = periods.length - 1;
  if (most <= 0) return null;
  return (
    <figure className={styles.money} data-dark={isDark || undefined}>
      <figcaption>
        {row.label}, {periods[last]}
        <strong>{inUnit(row.values[last] ?? '', table.unit ?? '')}</strong>
      </figcaption>
      <ol>
        {periods.map((period, index) => {
          const high = Math.max(4, Math.round(((values[index] ?? 0) / most) * HIGH));
          return (
            <li key={index} data-last={index === last || undefined}>
              <b>{row.values[index]}</b>
              <svg aria-hidden="true" width="100%" height={high}>
                <rect width="100%" height={high} rx="6" />
              </svg>
              <span>{period}</span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
