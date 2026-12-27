import styles from './insiders.module.css';

/** Ground, shoulders and head, in the colours Rolish already has. */
const LOOKS = [
  ['var(--ind-soft)', 'var(--ind)', 'var(--mar)'],
  ['var(--tint-teal)', 'var(--tint-teal-text)', 'var(--mar-soft)'],
  ['var(--mar-soft)', 'var(--ink)', 'var(--mar)'],
  ['var(--tint-plum)', 'var(--tint-plum-text)', 'var(--surface)'],
  ['var(--tint-rose)', 'var(--ind-press)', 'var(--tint-rose-text)'],
  ['var(--tint-sky)', 'var(--tint-sky-text)', 'var(--mar)'],
] as const;

/** What stands behind them. */
const BACKS = [
  <circle key="sun" cx="66" cy="22" r="22" />,
  <path key="arch" d="M14 80V38a26 26 0 0 1 52 0v42z" />,
  <path key="slope" d="M0 0h80L0 80z" />,
  <path key="bars" d="M8 0h12v80H8zM34 0h12v80H34zM60 0h12v80H60z" />,
];

/** Shoulders. */
const BODIES = [
  'M10 80a30 30 0 0 1 60 0z',
  'M12 80V68a16 16 0 0 1 16-16h24a16 16 0 0 1 16 16v12z',
  'M8 80l20-28h24l20 28z',
];

/**
 * A drawing for a person who gave no picture: plain shapes, always the same for the same
 * insider. It says nothing about how they look. Decorative: their name stands beside it.
 */
export function InsiderFace({ id, size = 'xl' }: { id: number; size?: 'md' | 'lg' | 'xl' }) {
  const [ground, body, head] = LOOKS[id % LOOKS.length]!;
  const pick = Math.floor(id / LOOKS.length) + id;
  return (
    <svg className={styles.face} data-size={size} viewBox="0 0 80 80" aria-hidden="true">
      <rect width="80" height="80" fill={ground} />
      <g fill={body} opacity="0.16">
        {BACKS[pick % BACKS.length]}
      </g>
      <path d={BODIES[pick % BODIES.length]} fill={body} />
      <circle cx="40" cy="36" r="14" fill={head} stroke={ground} strokeWidth="3" />
    </svg>
  );
}
