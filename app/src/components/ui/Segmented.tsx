import Link from 'next/link';
import styles from './Segmented.module.css';

interface Segment<Value extends string> {
  value: Value;
  label: string;
  count?: number;
  /** A segment that is an address. Without one, give `onChange` from a client part. */
  href?: string;
}

/** Two to four ways to look at the same thing. Always whole on a phone. More than four: `Tabs`. */
export function Segmented<Value extends string>({
  label,
  options,
  current,
  onChange,
  isBlock,
}: {
  label: string;
  options: Segment<Value>[];
  current: Value;
  onChange?: (value: Value) => void;
  /** Across the whole width at every size, not only on a phone. */
  isBlock?: boolean;
}) {
  const at = Math.max(
    0,
    options.findIndex((option) => option.value === current),
  );
  const isLinks = options.every((option) => option.href !== undefined);
  const Group = isLinks ? 'nav' : 'div';
  const words = ({ label: text, count }: Segment<Value>) => (
    <>
      <span>{text}</span>
      {count === undefined ? null : <b>{count.toLocaleString('en-IN')}</b>}
    </>
  );
  return (
    <Group
      role={isLinks ? undefined : 'group'}
      aria-label={label}
      className={styles.group}
      data-of={Math.min(options.length, 4)}
      data-at={at}
      data-block={isBlock || undefined}
    >
      {options.map((option) =>
        option.href === undefined ? (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === current}
            onClick={() => onChange?.(option.value)}
          >
            {words(option)}
          </button>
        ) : (
          <Link
            key={option.value}
            href={option.href}
            scroll={false}
            aria-current={option.value === current ? 'page' : undefined}
          >
            {words(option)}
          </Link>
        ),
      )}
      <i className={styles.marker} aria-hidden="true" />
    </Group>
  );
}
