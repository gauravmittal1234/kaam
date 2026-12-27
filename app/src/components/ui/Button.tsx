import Link from 'next/link';
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react';
import styles from './Button.module.css';

export type ButtonVariant = 'outline' | 'primary' | 'quiet' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm';

interface LookProps {
  /**
   * primary: the next step, once in a view. outline (and quiet, the same): beside it.
   * ghost: text only. danger: the last confirmation of something that cannot be undone.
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

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, LookProps {
  /** Work in progress: shows a spinner and disables the button. */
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
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      data-variant={variant}
      className={classes({ variant, size, block, iconOnly }, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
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
      className={classes({ variant, size, block, iconOnly }, className)}
    />
  );
}
