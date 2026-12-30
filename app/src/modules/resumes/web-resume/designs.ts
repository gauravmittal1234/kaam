/**
 * The looks a web resume comes in. A design is a layout with its own type; a palette belongs to
 * its design. Kept free of everything else: the database, the page and the editor all read it.
 */

export const WEB_DESIGNS = ['profile', 'career', 'cases', 'brief', 'document'] as const;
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
export interface WebPalette {
  id: string;
  label: string;
  /** Paper, field and ink or accent: what its swatch shows. The page's own are in its CSS. */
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
  profile: {
    label: 'Profile',
    note: 'For most people. You first, in one large line, then your results and your work.',
    roles: ['product', 'tech', 'business', 'marketing', 'design', 'leadership', 'first_job'],
    palettes: [
      palette('ink', 'Ink', '#ffffff', '#c9d7ee', '#2348c8'),
      palette('pine', 'Pine', '#ffffff', '#0e3b2c', '#c7f06a'),
      palette('clay', 'Clay', '#fffaf7', '#f3a683', '#2b120a'),
      palette('night', 'Night', '#0e1118', '#161d2e', '#a9c1ff'),
    ],
  },
  career: {
    label: 'Career map',
    note: 'For a career of three jobs or more. Your years drawn to scale, and each job opens.',
    roles: ['leadership', 'tech', 'business', 'product'],
    palettes: [
      palette('harbour', 'Harbour', '#ffffff', '#0a2536', '#8ee4ef'),
      palette('violet', 'Violet', '#ebe6fb', '#ad9aec', '#35189c'),
      palette('moss', 'Moss', '#e9f0cf', '#9dbb55', '#1f3a0c'),
      palette('graphite', 'Graphite', '#121316', '#383b43', '#ffbd5c'),
    ],
  },
  cases: {
    label: 'Case by case',
    note: 'For people with results to show. Each one is a chapter with one huge figure.',
    roles: ['product', 'marketing', 'design', 'business'],
    palettes: [
      palette('signal', 'Signal', '#ffffff', '#ff5b37', '#1d0f0a'),
      palette('cobalt', 'Cobalt', '#e3e9ff', '#2140e8', '#0a1030'),
      palette('leaf', 'Leaf', '#d8f3e1', '#0c4130', '#7fe6ac'),
      palette('plum', 'Plum', '#fde8f2', '#f8c6dd', '#3b0b2e'),
    ],
  },
  brief: {
    label: 'One minute',
    note: 'For busy readers. One screen says it all, and unfolds to the full story.',
    roles: ['leadership', 'first_job', 'marketing', 'tech'],
    palettes: [
      palette('sky', 'Sky', '#ffffff', '#a9cff2', '#0b3f78'),
      palette('sage', 'Sage', '#f9fcf4', '#c4d6b4', '#1d4a2c'),
      palette('rose', 'Rose', '#fff7f8', '#a11d45', '#360a19'),
      palette('slate', 'Slate', '#090b0f', '#2a2f39', '#7ce8cf'),
    ],
  },
  document: {
    label: 'Document',
    note: 'For people who like it quiet. A resume typeset like a fine book.',
    roles: ['business', 'design', 'first_job', 'leadership'],
    palettes: [
      palette('ink', 'Ink', '#ffffff', '#e5e6ea', '#15171c'),
      palette('navy', 'Navy', '#e6eef9', '#a6bcdf', '#0f2a5e'),
      palette('green', 'Green', '#12352a', '#1e4437', '#f1d27a'),
      palette('wine', 'Wine', '#fbebe8', '#e0a9ab', '#6d1027'),
    ],
  },
};

/**
 * Designs that were replaced, on 29 and on 30 December 2026, and what a page made in one of them
 * wears now. Never remove one: a page that is up may still name it.
 */
const REPLACED: Record<string, [design: WebDesign, palettes: Record<string, string>]> = {
  feature: ['cases', { bottle: 'leaf', ink: 'cobalt', plum: 'plum', sky: 'cobalt' }],
  launch: ['cases', { dawn: 'signal', sea: 'leaf', orchid: 'plum', moon: 'cobalt' }],
  index: ['brief', { signal: 'rose', field: 'sage', ultra: 'sky', night: 'slate' }],
  timeline: ['career', { dusk: 'violet', coast: 'harbour', orchard: 'moss', berry: 'violet' }],
  studio: ['profile', { garden: 'ink', monsoon: 'pine', fig: 'clay', night: 'night' }],
  docs: ['profile', { paper: 'ink', graphite: 'night', moss: 'pine', plum: 'night' }],
  bento: ['brief', { cloud: 'sky', peach: 'rose', sage: 'sage', onyx: 'slate' }],
  quiet: ['document', { stone: 'ink', bottle: 'green', slate: 'navy', oxblood: 'wine' }],
  kite: ['profile', { morning: 'ink', basant: 'clay', evening: 'clay', starry: 'night' }],
  numbers: ['cases', { press: 'signal', lagoon: 'leaf', violet: 'cobalt', dark: 'cobalt' }],
  tiles: ['brief', { sky: 'sky', coral: 'rose', mint: 'sage', night: 'slate' }],
  editor: ['profile', { midnight: 'night', ember: 'night', pine: 'pine', daylight: 'ink' }],
  metro: ['career', { blue: 'harbour', red: 'violet', yellow: 'moss', purple: 'violet' }],
  poster: ['profile', { tomato: 'clay', cobalt: 'ink', marigold: 'clay', jade: 'pine' }],
  frontpage: ['cases', { pink: 'plum', white: 'cobalt', green: 'leaf', late: 'cobalt' }],
  grid: ['brief', { red: 'rose', blue: 'sky', yellow: 'sage', black: 'slate' }],
  print: ['profile', { indigo: 'ink', madder: 'clay', peacock: 'pine', leaf: 'pine' }],
  letterhead: ['document', { ink: 'ink', navy: 'navy', green: 'green', wine: 'wine' }],
};

export interface WebLook {
  design: WebDesign;
  palette: string;
}

export const isDesign = (value: unknown): value is WebDesign =>
  (WEB_DESIGNS as readonly unknown[]).includes(value);

/** A look that exists: a palette the design does not have becomes its first. */
export function lookOf(design: unknown, wanted?: unknown): WebLook {
  const known = isDesign(design) ? design : 'document';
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

/** What stands for a page or settings from before there were designs: the plain one, same colour. */
export const lookFromAccent = (accent: string): WebLook =>
  lookOf('document', REPLACED.letterhead?.[1][accent]);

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
