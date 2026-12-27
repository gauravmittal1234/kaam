import styles from './Avatar.module.css';

const TINTS = [styles.t0, styles.t1, styles.t2, styles.t3, styles.t4, styles.t5, styles.t6];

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
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const tintFor = (name: string) =>
  TINTS[
    [...name].reduce((total, char) => (total * 31 + char.charCodeAt(0)) % 9973, 7) % TINTS.length
  ];

/** Initials on a tint chosen from the name. Decorative: put the name next to it. */
export function Avatar({ name, size = 'md' }: AvatarProps) {
  return (
    <span
      className={[styles.av, size !== 'md' && styles[size], tintFor(name)]
        .filter(Boolean)
        .join(' ')}
      aria-hidden="true"
    >
      {initialsFor(name)}
    </span>
  );
}

export interface CompanyMarkProps extends AvatarProps {
  /** The address of the company's logo, from `getCompanyLogos`. Without one: its letter. */
  logo?: string | null;
}

const MARK_SIDE = { sm: 32, md: 40, lg: 48, xl: 64 } as const;

/**
 * A company's logo, or its first letter on a tint of its own, at the same size. Decorative:
 * put the name next to it.
 */
export function CompanyMark({ name, size = 'md', logo }: CompanyMarkProps) {
  if (logo) {
    return (
      // Already small and kept by the browser for a year: nothing for next/image to add.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className={[styles.av, size !== 'md' && styles[size], styles.mark, styles.logo]
          .filter(Boolean)
          .join(' ')}
        src={logo}
        alt=""
        width={MARK_SIDE[size]}
        height={MARK_SIDE[size]}
        loading="lazy"
        decoding="async"
      />
    );
  }
  const letter = /[\p{L}\p{N}]/u.exec(name)?.[0]?.toUpperCase() ?? '?';
  return (
    <span
      className={[styles.av, size !== 'md' && styles[size], styles.mark, tintFor(name)]
        .filter(Boolean)
        .join(' ')}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
