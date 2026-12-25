import Link from 'next/link';
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react';
import styles from './Button.module.css';

export type ButtonVariant = 'outline' | 'primary' | 'quiet' | 'ghost';
export type ButtonSize = 'md' | 'sm';

interface LookProps {
  /** outline: default action. primary: the one main action. quiet: neutral. ghost: text only. */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Fill the width of the container. */
  block?: boolean;
}

function classes({ variant = 'outline', size = 'md', block }: LookProps, extra?: string): string {
  return [
    styles.btn,
    variant !== 'outline' && styles[variant],
    size === 'sm' && styles.sm,
    block && styles.block,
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
      className={classes({ variant, size, block }, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy ? <span className={styles.dot} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export type ButtonLinkProps = ComponentProps<typeof Link> & LookProps;

export function ButtonLink({ variant, size, block, className, ...rest }: ButtonLinkProps) {
  return <Link {...rest} className={classes({ variant, size, block }, className)} />;
}
