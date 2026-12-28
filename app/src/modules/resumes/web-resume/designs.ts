/**
 * The looks a web resume comes in. A design is a layout with its own type; a palette belongs to
 * its design. Kept free of everything else: the database, the page and the editor all read it.
 */

export const WEB_DESIGNS = [
  'tiles',
  'editor',
  'metro',
  'poster',
  'frontpage',
  'grid',
  'print',
  'letterhead',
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
  tiles: {
    label: 'Tiles',
    note: 'Big numbers on a wall of tiles.',
    roles: ['product', 'business', 'tech'],
    palettes: [
      palette('sky', 'Sky', '#e4ecf7', '#1d3fbb', '#ffd24a'),
      palette('coral', 'Coral', '#f6e6e1', '#c2341d', '#b9d8f2'),
      palette('mint', 'Mint', '#dfeee6', '#0c5a45', '#f7c6d9'),
      palette('night', 'Night', '#14151f', '#8f9bff', '#ffcf5c'),
    ],
  },
  editor: {
    label: 'Code editor',
    note: 'Your career as a project, open in an editor.',
    roles: ['tech'],
    palettes: [
      palette('midnight', 'Midnight', '#111a2e', '#ff9e7a', '#7fd6c8'),
      palette('ember', 'Ember', '#1d1613', '#ffb84d', '#e88b8b'),
      palette('pine', 'Pine', '#0f201c', '#f0d072', '#86d9a5'),
      palette('daylight', 'Daylight', '#fbfbf9', '#a8360f', '#0c6a5e'),
    ],
  },
  metro: {
    label: 'Metro line',
    note: 'Each job is a station on your own line.',
    roles: ['first_job', 'business', 'product'],
    palettes: [
      palette('blue', 'Blue line', '#eef3f8', '#0067b9', '#12202e'),
      palette('purple', 'Purple line', '#f3eff7', '#7b2d8e', '#23162a'),
      palette('yellow', 'Yellow line', '#f6f4ec', '#ffc20e', '#1d1d1b'),
      palette('red', 'Red line', '#f8f0ef', '#d3222a', '#2a1516'),
    ],
  },
  poster: {
    label: 'Poster',
    note: 'Your name as large as the screen.',
    roles: ['marketing', 'design'],
    palettes: [
      palette('tomato', 'Tomato', '#ff4b2e', '#1c0f2b', '#ffc4dd'),
      palette('cobalt', 'Cobalt', '#1f35e0', '#d8ff52', '#ffffff'),
      palette('marigold', 'Marigold', '#ffb400', '#5a0f3c', '#ffffff'),
      palette('jade', 'Jade', '#00694c', '#ffd1f0', '#f4ff8a'),
    ],
  },
  frontpage: {
    label: 'Front page',
    note: 'You are the lead story of a newspaper.',
    roles: ['marketing', 'business', 'leadership'],
    palettes: [
      palette('pink', 'Pink paper', '#fde9dc', '#201a17', '#9c2a1c'),
      palette('white', 'White paper', '#ffffff', '#141414', '#0b4a8f'),
      palette('green', 'Green paper', '#e6eee3', '#14211a', '#7a3b00'),
      palette('late', 'Late edition', '#191a1d', '#f1eee6', '#ffb199'),
    ],
  },
  grid: {
    label: 'Grid',
    note: 'Swiss poster order, with your years drawn as rings.',
    roles: ['design', 'product', 'tech'],
    palettes: [
      palette('red', 'Red', '#ffffff', '#e2231a', '#111111'),
      palette('blue', 'Blue', '#eceff1', '#0037ff', '#0c1220'),
      palette('yellow', 'Yellow', '#ffdf00', '#111111', '#ffffff'),
      palette('black', 'Black', '#101010', '#ff5a36', '#f4f4f4'),
    ],
  },
  print: {
    label: 'Block print',
    note: 'A pattern made from the letters of your name.',
    roles: ['first_job', 'design', 'marketing'],
    palettes: [
      palette('indigo', 'Indigo', '#20307a', '#f6a821', '#f3d9cf'),
      palette('madder', 'Madder', '#9b2335', '#f5b9a5', '#f0c04a'),
      palette('leaf', 'Leaf', '#1c5b3c', '#c8d94f', '#f7d5dc'),
      palette('peacock', 'Peacock', '#0a5c6b', '#f58f6c', '#cfe8d8'),
    ],
  },
  letterhead: {
    label: 'Letterhead',
    note: 'Quiet and classic, with results in the margin.',
    roles: ['leadership', 'business'],
    // The four colours of the printed resume: a page from before there were designs keeps its own.
    palettes: [
      palette('ink', 'Ink', '#ffffff', '#1f2433', '#dfe1e8'),
      palette('navy', 'Navy', '#ffffff', '#1c3f77', '#dbe3f0'),
      palette('green', 'Green', '#ffffff', '#14573f', '#d9e8e0'),
      palette('wine', 'Wine', '#ffffff', '#7a2340', '#f0dde3'),
    ],
  },
};

export interface WebLook {
  design: WebDesign;
  palette: string;
}

export const isDesign = (value: unknown): value is WebDesign =>
  (WEB_DESIGNS as readonly unknown[]).includes(value);

/** A look that exists: a palette the design does not have becomes its first. */
export function lookOf(design: unknown, wanted?: unknown): WebLook {
  const known = isDesign(design) ? design : 'letterhead';
  const palettes = DESIGN[known].palettes;
  return {
    design: known,
    palette: (palettes.find((item) => item.id === wanted) ?? palettes[0]).id,
  };
}

/** What stands for a page or settings from before there were designs: the calm one, same colour. */
export const lookFromAccent = (accent: string): WebLook => lookOf('letterhead', accent);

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
