import styles from './Avatar.module.css';

const TINTS = [styles.t0, styles.t1, styles.t2, styles.t3, styles.t4];

/** Up to two initials from a name; the first letter of an email; "?" for nothing. */
export function initialsFor(nameOrEmail: string): string {
  const value = nameOrEmail.trim();
  if (!value) return '?';
  if (value.includes('@')) return value.charAt(0).toUpperCase();
  return value
    .split(/\s+/)
    .map((word) => word.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export interface AvatarProps {
  /** The person's name, or their email if they have not given one. */
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

/** Initials on a tint chosen from the name. Decorative: put the name next to it. */
export function Avatar({ name, size = 'md' }: AvatarProps) {
  const sum = [...name].reduce((total, char) => total + char.charCodeAt(0), 0);
  const tint = TINTS[sum % TINTS.length];
  return (
    <span
      className={[styles.av, size !== 'md' && styles[size], tint].filter(Boolean).join(' ')}
      aria-hidden="true"
    >
      {initialsFor(name)}
    </span>
  );
}
