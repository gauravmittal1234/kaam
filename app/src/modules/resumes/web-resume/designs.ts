/**
 * The looks a web resume comes in. A design is a layout with its own type; a palette belongs to
 * its design. Kept free of everything else: the database, the page and the editor all read it.
 */

export const WEB_DESIGNS = [
  'feature',
  'launch',
  'index',
  'timeline',
  'studio',
  'docs',
  'bento',
  'quiet',
  'kite',
  'numbers',
] as const;
export type WebDesign = (typeof WEB_DESIGNS)[number];

export const WEB_ROLES = [
  'product',
  'tech',
  'marketing',
  'design',
  'business',
  'leadership',
  'first_job',
] as const;
export type WebRole = (typeof WEB_ROLES)[number];
export const ROLE_LABEL: Record<WebRole, string> = {
  product: 'Product',
  tech: 'Tech',
  marketing: 'Marketing',
  design: 'Design',
  business: 'Business',
  leadership: 'Leadership',
  first_job: 'First job',
};

export interface WebPalette {
  id: string;
  label: string;
  /** Ground, main colour, second colour: what its swatch shows. The page's own are in its CSS. */
  swatch: readonly [string, string, string];
}

export interface DesignInfo {
  label: string;
  note: string;
  roles: readonly WebRole[];
  palettes: readonly [WebPalette, ...WebPalette[]];
}

const palette = (id: string, label: string, ...swatch: [string, string, string]): WebPalette => ({
  id,
  label,
  swatch,
});

export const DESIGN: Record<WebDesign, DesignInfo> = {
  feature: {
    label: 'Feature',
    note: 'A magazine profile. The chapters follow you down the page.',
    roles: ['marketing', 'leadership', 'business'],
    palettes: [
      palette('bottle', 'Bottle', '#123a2f', '#d6f0c2', '#ffffff'),
      palette('ink', 'Ink', '#1b2559', '#ffd9c7', '#ffffff'),
      palette('plum', 'Plum', '#4a1238', '#ffd0e4', '#ffffff'),
      palette('sky', 'Sky', '#bfe0f5', '#10324a', '#ffffff'),
    ],
  },
  launch: {
    label: 'Launch',
    note: 'A keynote about you. The sun rises as the results count up.',
    roles: ['product', 'tech', 'leadership'],
    palettes: [
      palette('dawn', 'Dawn', '#0c0b14', '#ff7a3d', '#ffd9a8'),
      palette('sea', 'Sea', '#04141a', '#1fb6a6', '#d6fff0'),
      palette('orchid', 'Orchid', '#120a1c', '#d65bb8', '#ffd9ec'),
      palette('moon', 'Moon', '#0d0f12', '#aab4c2', '#f3f5f7'),
    ],
  },
  index: {
    label: 'Index',
    note: 'One table of everything you have done. Each row opens.',
    roles: ['design', 'business', 'product'],
    palettes: [
      palette('signal', 'Signal', '#ffffff', '#0b0b0c', '#ff4f1f'),
      palette('field', 'Field', '#ffffff', '#10201a', '#19a463'),
      palette('ultra', 'Ultra', '#ffffff', '#0d1030', '#3d4cff'),
      palette('night', 'Night', '#101113', '#f2f2f0', '#e8ff5a'),
    ],
  },
  timeline: {
    label: 'Timeline',
    note: 'Your years on a dial. Drag it to go back.',
    roles: ['business', 'tech', 'product'],
    palettes: [
      palette('dusk', 'Dusk', '#ffd3b8', '#c8402a', '#2b1a3d'),
      palette('coast', 'Coast', '#cfe8ee', '#0c6f86', '#08283a'),
      palette('orchard', 'Orchard', '#e0ebc4', '#4d7a1f', '#1b2d14'),
      palette('berry', 'Berry', '#f7cfe0', '#b01e5f', '#35102a'),
    ],
  },
  studio: {
    label: 'Studio',
    note: 'Paper cut-outs that are only yours, and sheets that stack.',
    roles: ['design', 'marketing', 'first_job'],
    palettes: [
      palette('garden', 'Garden', '#f4f1ff', '#2f3fd6', '#ff6a3d'),
      palette('monsoon', 'Monsoon', '#e6f2ef', '#0f5c5c', '#f2a900'),
      palette('fig', 'Fig', '#fbeef0', '#6b1d4f', '#ff8f6b'),
      palette('night', 'Night', '#17182b', '#ffc857', '#5ec8b0'),
    ],
  },
  docs: {
    label: 'Docs',
    note: 'You, documented. Press K to find anything.',
    roles: ['tech'],
    palettes: [
      palette('paper', 'Paper', '#ffffff', '#171717', '#0a66ff'),
      palette('graphite', 'Graphite', '#0f1012', '#ededed', '#7aa7ff'),
      palette('moss', 'Moss', '#fbfcfa', '#17201a', '#1c7c4a'),
      palette('plum', 'Plum', '#141018', '#efe9f5', '#c79bff'),
    ],
  },
  bento: {
    label: 'Bento',
    note: 'Live tiles. One dot for every month you have worked.',
    roles: ['product', 'tech', 'business'],
    palettes: [
      palette('cloud', 'Cloud', '#e6eaf1', '#1746d1', '#ffb9d6'),
      palette('peach', 'Peach', '#f5e6dd', '#c93a17', '#ffc9ae'),
      palette('sage', 'Sage', '#dfe7db', '#14533a', '#e9f56b'),
      palette('onyx', 'Onyx', '#0b0c0e', '#ffb84d', '#2f3a52'),
    ],
  },
  quiet: {
    label: 'Quiet',
    note: 'Two calm halves. The left one turns as you read.',
    roles: ['leadership', 'business'],
    palettes: [
      palette('stone', 'Stone', '#b9bfbe', '#1d2224', '#eef0ef'),
      palette('bottle', 'Bottle', '#142b26', '#d5b98a', '#e9efe9'),
      palette('slate', 'Slate', '#2f4b5e', '#cfe0ea', '#edf2f5'),
      palette('oxblood', 'Oxblood', '#3b1219', '#e8b3a4', '#f6eceb'),
    ],
  },
  kite: {
    label: 'Kite',
    note: 'A drawn morning over the rooftops, and a kite that climbs.',
    roles: ['first_job', 'marketing'],
    palettes: [
      palette('morning', 'Morning', '#bfe6ff', '#ff5a4f', '#ffd166'),
      palette('basant', 'Basant', '#ffe08a', '#d81e6b', '#1f8f7a'),
      palette('evening', 'Evening', '#ffb8a1', '#5b2a86', '#ffe08a'),
      palette('starry', 'Starry', '#1d2a5c', '#ffd166', '#ff7aa8'),
    ],
  },
  numbers: {
    label: 'Numbers',
    note: 'Each result drawn as a small chart from the figures you wrote.',
    roles: ['product', 'business', 'marketing'],
    palettes: [
      palette('press', 'Press', '#ffffff', '#1c1c28', '#e4572e'),
      palette('lagoon', 'Lagoon', '#f2f8f8', '#0d2b33', '#0a8f8f'),
      palette('violet', 'Violet', '#f7f5fc', '#1f1838', '#6a3df0'),
      palette('dark', 'Dark', '#12151c', '#eef1f6', '#ffb703'),
    ],
  },
};

/** Designs that were replaced on 29 December 2026, and what a page made in one of them wears now. */
const REPLACED: Record<string, [design: WebDesign, palettes: Record<string, string>]> = {
  tiles: ['bento', { sky: 'cloud', coral: 'peach', mint: 'sage', night: 'onyx' }],
  editor: ['docs', { midnight: 'graphite', ember: 'plum', pine: 'moss', daylight: 'paper' }],
  metro: ['timeline', { blue: 'coast', red: 'dusk', yellow: 'orchard', purple: 'berry' }],
  poster: ['studio', { tomato: 'garden', cobalt: 'garden', marigold: 'fig', jade: 'monsoon' }],
  frontpage: ['feature', { pink: 'plum', white: 'ink', green: 'bottle', late: 'ink' }],
  grid: ['index', { red: 'signal', blue: 'ultra', yellow: 'field', black: 'night' }],
  print: ['studio', { indigo: 'garden', madder: 'fig', peacock: 'monsoon', leaf: 'monsoon' }],
  letterhead: ['quiet', { ink: 'stone', navy: 'slate', green: 'bottle', wine: 'oxblood' }],
};

export interface WebLook {
  design: WebDesign;
  palette: string;
}

export const isDesign = (value: unknown): value is WebDesign =>
  (WEB_DESIGNS as readonly unknown[]).includes(value);

/** A look that exists: a palette the design does not have becomes its first. */
export function lookOf(design: unknown, wanted?: unknown): WebLook {
  const known = isDesign(design) ? design : 'quiet';
  const palettes = DESIGN[known].palettes;
  return {
    design: known,
    palette: (palettes.find((item) => item.id === wanted) ?? palettes[0]).id,
  };
}

/** A stored look by today's names. Anything that was never a look is given back as it is. */
export function renamedLook(stored: unknown): unknown {
  if (!stored || typeof stored !== 'object') return stored;
  const { design, palette } = stored as { design?: unknown; palette?: unknown };
  const now = typeof design === 'string' ? REPLACED[design] : undefined;
  return now ? lookOf(now[0], now[1][String(palette)]) : stored;
}

/** The replaced looks that are read as this one today. */
export const formerLooks = (look: WebLook): { design: string; palette: string }[] =>
  Object.entries(REPLACED).flatMap(([design, [now, palettes]]) =>
    now !== look.design
      ? []
      : Object.entries(palettes).flatMap(([palette, today]) =>
          today === look.palette ? [{ design, palette }] : [],
        ),
  );

/** What stands for a page or settings from before there were designs: the calm one, same colour. */
export const lookFromAccent = (accent: string): WebLook =>
  lookOf('quiet', REPLACED.letterhead?.[1][accent]);

const WORDS: [WebRole, RegExp][] = [
  ['first_job', /\b(?:student|fresher|graduate|intern|trainee|apprentice)\b/i],
  ['leadership', /\b(?:chief|c[efmopt]o|founder|vice president|vp|director|president|partner)\b/i],
  ['product', /\bproduct\b/i],
  ['design', /\b(?:designer|design|ux|ui|illustrator|architect(?:ure)? student|art)\b/i],
  [
    'tech',
    /\b(?:engineer|developer|programmer|software|data|devops|sre|cloud|machine learning|ml|ai|security|qa|full.?stack|back.?end|front.?end|architect)\b/i,
  ],
  ['marketing', /\b(?:marketing|brand|content|copywriter|social|growth|media|communications?)\b/i],
];

/** What kind of work a headline names. A rule on its words; business when none is known. */
export const roleFrom = (headline: string | null): WebRole =>
  WORDS.find(([, pattern]) => headline !== null && pattern.test(headline))?.[0] ?? 'business';

/** The designs, those made for this kind of work first. */
export function designsFor(role: WebRole): WebDesign[] {
  const rank = (design: WebDesign) => {
    const at = DESIGN[design].roles.indexOf(role);
    return at === -1 ? 9 : at;
  };
  return [...WEB_DESIGNS].sort((a, b) => rank(a) - rank(b));
}
