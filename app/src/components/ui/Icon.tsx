import styles from './Icon.module.css';

/** Line icons in the demo's style: 20px, 1.75 stroke, inherit the text colour. Decorative. */
const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  dash: 'M6 12h12',
  list: 'M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01',
  board: 'M4 5h4.500v14H4zM10 5h4.500v9H10zM16 5h4v6h-4z',
  funnel: 'M4 5h16l-6 7.500V19l-4-2v-4.500L4 5z',
  spark:
    'M12 3.500l2.100 6.400 6.400 2.100-6.400 2.100-2.100 6.400-2.100-6.400L3.500 12l6.400-2.100z',
  plus: 'M12 5v14M5 12h14',
  lock: 'M7 11V8a5 5 0 0110 0v3M6 11h12a1 1 0 011 1v7a1 1 0 01-1 1H6a1 1 0 01-1-1v-7a1 1 0 011-1z',
  shield: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3zM9 12l2 2 4-4',
  upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  mic: 'M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4M9 21h6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  home: 'M4 11l8-7 8 7v8a1 1 0 01-1 1h-4v-6h-6v6H5a1 1 0 01-1-1v-8z',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 20c1-4 4.5-5.5 8-5.5s7 1.500 8 5.5',
  sliders: 'M5 6h8M17 6h2M5 12h2M11 12h8M5 18h10M19 18h0M15 4v4M9 10v4M17 16v4',
  sort: 'M8 5v14M5 16l3 3 3-3M16 19V5M13 8l3-3 3 3',
  file: 'M7 3h7l5 5v12a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zM14 3v5h5M9 13h6M9 17h6',
  alert: 'M12 4l9 16H3l9-16zM12 10v4M12 17h.01',
  text: 'M5 6h14M5 10h14M5 14h10M5 18h7',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  briefcase:
    'M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2M4 8a1 1 0 011-1h14a1 1 0 011 1v10a1 1 0 01-1 1H5a1 1 0 01-1-1V8zM4 13h16',
  external: 'M14 5h5v5M19 5l-8 8M11 7H6a1 1 0 00-1 1v10a1 1 0 001 1h10a1 1 0 001-1v-5',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  bookmark: 'M7 4h10a1 1 0 011 1v15l-6-4-6 4V5a1 1 0 011-1z',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5M12 8h.01',
  send: 'M4 12l16-8-6 16-3-7-7-1zM11 13l9-9',
  chat: 'M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-7l-4 4v-4H5a1 1 0 01-1-1V6a1 1 0 011-1zM8 9h8M8 12h5',
  people:
    'M9 11a3 3 0 100-6 3 3 0 000 6zM3 19c.6-3 3-4.5 6-4.5s5.4 1.5 6 4.5M16 5.5a3 3 0 010 5.5M17.5 14.7c2 .5 3.2 2 3.5 4.3',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  copy: 'M9 9h10a1 1 0 011 1v10a1 1 0 01-1 1H9a1 1 0 01-1-1V10a1 1 0 011-1zM5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0V8zM12 17v4',
  bell: 'M6 16V11a6 6 0 0112 0v5l1.500 2h-15L6 16zM10 21h4',
  calendar:
    'M5 6h14a1 1 0 011 1v12a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1zM4 10.500h16M8 3.500v4M16 3.500v4',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.500 2',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  next: 'M9 5l7 7-7 7',
  back: 'M15 5l-7 7 7 7',
  down: 'M6 9l6 6 6-6',
  pin: 'M12 21c-4.500-4.500-7-7.700-7-11a7 7 0 0114 0c0 3.300-2.500 6.500-7 11zM12 12.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5z',
  rupee: 'M7 5h10M7 9h10M7 5h3.500a4 4 0 010 8H7l6.500 7',
  exit: 'M14 4H6a1 1 0 00-1 1v14a1 1 0 001 1h8M10 12h10M17 9l3 3-3 3',
  star: 'M12 4l2.500 5.200 5.700.7-4.200 3.900 1.100 5.700L12 16.700l-5.100 2.800L8 13.800 3.800 9.900l5.700-.7L12 4z',
  idea: 'M9 17h6M10 20h4M12 4a6 6 0 00-3.500 10.900V17h7v-2.100A6 6 0 0012 4z',
  eye: 'M2 12c2.5-4.5 6-7 10-7s7.5 2.5 10 7c-2.5 4.5-6 7-10 7s-7.5-2.5-10-7zM12 15a3 3 0 100-6 3 3 0 000 6z',
} as const;

export type IconName = keyof typeof PATHS;

/** The sections of the bars, filled, for the one the person is in: a shape and lines cut out. */
const SOLID: Partial<Record<IconName, { fill: string; cut?: string }>> = {
  home: { fill: 'M4 11l8-7 8 7v8a1 1 0 01-1 1h-4v-6h-6v6H5a1 1 0 01-1-1v-8z' },
  briefcase: {
    fill: 'M4 8a1 1 0 011-1h14a1 1 0 011 1v10a1 1 0 01-1 1H5a1 1 0 01-1-1V8z',
    cut: 'M4.500 13h15',
  },
  send: { fill: 'M4 12l16-8-6 16-3-7-7-1z', cut: 'M11.500 12.500L17 7' },
  chat: {
    fill: 'M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-7l-4 4v-4H5a1 1 0 01-1-1V6a1 1 0 011-1z',
    cut: 'M8 9h8M8 12h5',
  },
  file: {
    fill: 'M7 3h7l5 5v12a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1z',
    cut: 'M9.500 13h5M9.500 17h5M14 3.500V8h4.500',
  },
  people: {
    fill: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 19c.6-3 3-4.5 6-4.5s5.4 1.5 6 4.5zM16 5.500a3 3 0 010 5.500M17.500 14.700c2 .5 3.200 2 3.500 4.300h-2z',
  },
  flag: { fill: 'M5 4h11l-2 4 2 4H5z' },
  bell: { fill: 'M6 16V11a6 6 0 0112 0v5l1.500 2h-15z' },
  user: { fill: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 20c1-4 4.500-5.500 8-5.500s7 1.500 8 5.500z' },
};

export function Icon({
  name,
  size = 'md',
  isSolid,
}: {
  name: IconName;
  size?: 'sm' | 'md';
  /** Filled, for the current section or what is on. Icons without a filled form stay as they are. */
  isSolid?: boolean;
}) {
  const solid = isSolid ? SOLID[name] : undefined;
  return (
    <svg
      className={[styles.icon, size === 'sm' && styles.sm].filter(Boolean).join(' ')}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
      {solid ? <path d={solid.fill} className={styles.solid} /> : null}
      {solid?.cut ? <path d={solid.cut} className={styles.cut} /> : null}
    </svg>
  );
}
