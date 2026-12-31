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
  retail: 'Stores and retail',
  hospitality: 'Hotels and restaurants',
  health: 'Health care',
  finance: 'Finance',
  people: 'HR and hiring',
  legal: 'Legal and compliance',
} as const;
export type Kind = keyof typeof KINDS;
export const KIND_LIST = Object.keys(KINDS) as Kind[];

export const ANYWHERE = 'anywhere';
export const REMOTE = 'remote';
export const MAX_YEARS = 40;

/** A visitor's resume: the largest file, and the most pasted text. */
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const MAX_RESUME_LETTERS = 50_000;
export const RESUME_TYPES =
  '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** For the old Word format, and for a Word file with a password: both start the same way. */
export const OLD_WORD =
  'That is an older Word file (.doc), or one with a password. In Word, choose File, then Save As, and pick “Word Document (.docx)” or “PDF”. Then add the new file, or paste the text instead.';
