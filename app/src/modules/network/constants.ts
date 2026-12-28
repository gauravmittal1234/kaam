/** Limits and fixed lists for the Network section. */

/** The largest connections file accepted. LinkedIn caps connections at 30,000. */
export const MAX_CONNECTIONS_FILE_BYTES = 5 * 1024 * 1024;
/** The most rows read from one file. */
export const MAX_CONNECTION_ROWS = 30_000;
/** The most connections kept per candidate, people no longer in their export included. */
export const MAX_CONNECTIONS_KEPT = 60_000;
/** How far down a file the header row may sit (LinkedIn puts notes above it). */
export const MAX_PREAMBLE_ROWS = 30;
/** Uploads per candidate in 24 hours. */
export const CONNECTION_IMPORTS_PER_DAY = 10;
/** Rows shown per page of the list. */
export const CONNECTIONS_PAGE_SIZE = 50;
/** Connections whose company can be set in one go. */
export const BULK_COMPANY_MAX = 200;
/** People listed under "You know N people at this company". */
export const KNOWN_PEOPLE_SHOWN = 20;
/** Optional AI sorts per candidate in 24 hours, and the most titles sent in one. */
export const AI_SORTS_PER_DAY = 5;
export const AI_SORT_TITLES_MAX = 150;

/** How a candidate knows somebody they added by hand. */
export const KNOWN_FROM = ['work', 'college', 'friend', 'other'] as const;
export type KnownFrom = (typeof KNOWN_FROM)[number];

export const FIELD_MAX = { name: 120, company: 200, position: 200, url: 300 } as const;

export const ROLE_GROUPS = [
  'recruiting',
  'engineering',
  'product',
  'design',
  'sales_marketing',
  'leadership',
  'other',
] as const;
export type RoleGroup = (typeof ROLE_GROUPS)[number];

export const ROLE_GROUP_LABEL: Record<RoleGroup, string> = {
  recruiting: 'Recruiting and HR',
  engineering: 'Engineering',
  product: 'Product',
  design: 'Design',
  sales_marketing: 'Sales and marketing',
  leadership: 'Founders and leadership',
  other: 'Other',
};

export const IMPORT_FORMATS = ['with_company', 'names_only'] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];
