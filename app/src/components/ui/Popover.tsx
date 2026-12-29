import { useId, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './Popover.module.css';

/**
 * A few words that not everybody needs, behind a small link: the browser's own popover. Escape
 * or a press elsewhere closes it and the keyboard goes back to the link. It never holds what a
 * person must see before doing something: that belongs in the dialog that asks.
 */
export function Popover({
  label = 'How this works',
  icon = 'info',
  isIconOnly,
  title,
  isAtEnd,
  children,
}: {
  label?: string;
  icon?: IconName;
  /** Only the icon shows; the label is its name. */
  isIconOnly?: boolean;
  title?: string;
  /** The link stands at the end of its column: the words open back over it, not past it. */
  isAtEnd?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <span className={styles.root}>
      <button
        type="button"
        className={styles.link}
        popoverTarget={id}
        aria-label={isIconOnly ? label : undefined}
        title={isIconOnly ? label : undefined}
        data-icon-only={isIconOnly || undefined}
      >
        <Icon name={icon} size="sm" />
        {isIconOnly ? null : label}
      </button>
      <div
        id={id}
        popover="auto"
        role="group"
        aria-label={title ?? label}
        className={styles.pop}
        data-at-end={isAtEnd || undefined}
      >
        {title ? <p className={styles.title}>{title}</p> : null}
        <div className={styles.words}>{children}</div>
      </div>
    </span>
  );
}
