import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import styles from './Button.module.css';

export type ButtonVariant = 'outline' | 'primary' | 'tonal' | 'quiet' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm';

interface LookProps {
  /**
   * primary: the next step, once in a region. tonal: the second step, or the way to add something.
   * quiet: a second choice on white. outline: one of several. ghost: text only, in ink. danger: the last confirmation of something that cannot be undone.
   */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Fill the width of the container. */
  block?: boolean;
  /** Only an icon: give it an `aria-label` and a `title`. */
  iconOnly?: boolean;
}

function classes(
  { variant = 'outline', size = 'md', block, iconOnly }: LookProps,
  extra?: string,
): string {
  return [
    styles.btn,
    variant !== 'outline' && styles[variant],
    size === 'sm' && styles.sm,
    block && styles.block,
    iconOnly && styles.iconOnly,
    extra,
  ]
    .filter(Boolean)
    .join(' ');
}

export interface ButtonProps extends ComponentProps<'button'>, LookProps {
  /**
   * Work in progress: shows a spinner, and pressing it does nothing. It is not `disabled`,
   * which would drop the keyboard to the top of the page.
   */
  busy?: boolean;
  children: ReactNode;
}

export function Button({
  variant,
  size,
  block,
  iconOnly,
  busy,
  className,
  children,
  type = 'button',
  disabled,
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      data-variant={variant}
      data-icon-only={iconOnly || undefined}
      className={classes({ variant, size, block, iconOnly }, className)}
      disabled={disabled}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      // Stopping the click also stops a form from being sent twice, with Enter as well.
      onClick={busy ? (event) => event.preventDefault() : onClick}
    >
      {busy ? <span className={styles.dot} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export type ButtonLinkProps = ComponentProps<typeof Link> & LookProps;

export function ButtonLink({
  variant,
  size,
  block,
  iconOnly,
  className,
  ...rest
}: ButtonLinkProps) {
  return (
    <Link
      {...rest}
      data-variant={variant}
      data-icon-only={iconOnly || undefined}
      className={classes({ variant, size, block, iconOnly }, className)}
    />
  );
}
