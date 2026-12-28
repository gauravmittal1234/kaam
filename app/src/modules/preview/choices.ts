/** What the form offers. Pure, and safe to import from client components. */
export const KINDS = {
  engineering: 'Engineering',
  product: 'Product',
  design: 'Design',
  data: 'Data',
  marketing: 'Marketing',
  sales: 'Sales',
  customer: 'Customer support and success',
  operations: 'Operations',
  finance: 'Finance',
  people: 'HR and hiring',
  legal: 'Legal and compliance',
} as const;
export type Kind = keyof typeof KINDS;
export const KIND_LIST = Object.keys(KINDS) as Kind[];

export const ANYWHERE = 'anywhere';
export const REMOTE = 'remote';
export const MAX_YEARS = 40;
