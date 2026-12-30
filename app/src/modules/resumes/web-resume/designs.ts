/**
 * The looks a web resume comes in. A design is a layout with its own type; a palette belongs to
 * its design. Kept free of everything else: the database, the page and the editor all read it.
 */

export const WEB_DESIGNS = ['professional', 'creative', 'data'] as const;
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
  professional: {
    label: 'Professional',
    note: 'Calm and clear. Your photo, your best results, then your work in order.',
    roles: ['business', 'leadership', 'first_job', 'product', 'tech', 'marketing', 'design'],
    palettes: [
      palette('navy', 'Navy', '#ffffff', '#eef1f5', '#14284b'),
      palette('ink', 'Ink', '#ffffff', '#f1f1ef', '#22262b'),
      palette('green', 'Forest', '#ffffff', '#edf2ee', '#173d2e'),
      palette('wine', 'Wine', '#ffffff', '#f5f0f0', '#571c2c'),
    ],
  },
  creative: {
    label: 'Creative',
    note: 'Your name large, one line about you, and your work told as stories with pictures.',
    roles: ['design', 'marketing', 'product', 'first_job'],
    palettes: [
      palette('olive', 'Olive', '#ffffff', '#f0f0ea', '#33382a'),
      palette('clay', 'Clay', '#ffffff', '#f5efe9', '#4a2c20'),
      palette('dusk', 'Dusk', '#ffffff', '#edf0f4', '#262f45'),
    ],
  },
  data: {
    label: 'Data',
    note: 'Your career, results and skills drawn as charts. Readers can search and filter it.',
    roles: ['tech', 'product', 'business', 'marketing', 'leadership'],
    palettes: [
      palette('pine', 'Pine', '#ffffff', '#a5d2c5', '#0b6e5b'),
      palette('blue', 'Blue', '#ffffff', '#b0cbee', '#1c56a6'),
      palette('plum', 'Plum', '#ffffff', '#d6bfe0', '#6d3a86'),
    ],
  },
};

/**
 * Designs that were replaced, on 29 and 30 December 2026, and what a page made in one of them
 * wears now. Never remove one: a page that is up may still name it.
 */
const REPLACED: Record<string, [design: WebDesign, palettes: Record<string, string>]> = {
  profile: ['professional', { ink: 'navy', pine: 'green', clay: 'wine', night: 'ink' }],
  career: ['data', { harbour: 'blue', violet: 'plum', moss: 'pine', graphite: 'blue' }],
  cases: ['creative', { signal: 'clay', cobalt: 'dusk', leaf: 'olive', plum: 'clay' }],
  brief: ['data', { sky: 'blue', sage: 'pine', rose: 'plum', slate: 'pine' }],
  document: ['professional', { ink: 'ink', navy: 'navy', green: 'green', wine: 'wine' }],
  feature: ['creative', { bottle: 'olive', ink: 'dusk', plum: 'clay', sky: 'dusk' }],
  launch: ['creative', { dawn: 'clay', sea: 'olive', orchid: 'clay', moon: 'dusk' }],
  index: ['data', { signal: 'plum', field: 'pine', ultra: 'blue', night: 'pine' }],
  timeline: ['data', { dusk: 'plum', coast: 'blue', orchard: 'pine', berry: 'plum' }],
  studio: ['professional', { garden: 'navy', monsoon: 'green', fig: 'wine', night: 'ink' }],
  docs: ['professional', { paper: 'navy', graphite: 'ink', moss: 'green', plum: 'ink' }],
  bento: ['data', { cloud: 'blue', peach: 'plum', sage: 'pine', onyx: 'pine' }],
  quiet: ['professional', { stone: 'ink', bottle: 'green', slate: 'navy', oxblood: 'wine' }],
  kite: ['professional', { morning: 'navy', basant: 'wine', evening: 'wine', starry: 'ink' }],
  numbers: ['creative', { press: 'clay', lagoon: 'olive', violet: 'dusk', dark: 'dusk' }],
  tiles: ['data', { sky: 'blue', coral: 'plum', mint: 'pine', night: 'pine' }],
  editor: ['professional', { midnight: 'ink', ember: 'ink', pine: 'green', daylight: 'navy' }],
  metro: ['data', { blue: 'blue', red: 'plum', yellow: 'pine', purple: 'plum' }],
  poster: ['professional', { tomato: 'wine', cobalt: 'navy', marigold: 'wine', jade: 'green' }],
  frontpage: ['creative', { pink: 'clay', white: 'dusk', green: 'olive', late: 'dusk' }],
  grid: ['data', { red: 'plum', blue: 'blue', yellow: 'pine', black: 'pine' }],
  print: ['professional', { indigo: 'navy', madder: 'wine', peacock: 'green', leaf: 'green' }],
  letterhead: ['professional', { ink: 'ink', navy: 'navy', green: 'green', wine: 'wine' }],
};

export interface WebLook {
  design: WebDesign;
  palette: string;
}

export const isDesign = (value: unknown): value is WebDesign =>
  (WEB_DESIGNS as readonly unknown[]).includes(value);

/** A look that exists: a palette the design does not have becomes its first. */
export function lookOf(design: unknown, wanted?: unknown): WebLook {
  const known = isDesign(design) ? design : 'professional';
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
  lookOf('professional', REPLACED.letterhead?.[1][accent] ?? 'ink');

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
