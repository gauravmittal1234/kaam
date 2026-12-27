/** The parts a pack is read in. Each is its own address, so one can be reopened or shared. */
export const PARTS = [
  { id: 'start', label: 'Read this first' },
  { id: 'company', label: 'The company' },
  { id: 'questions', label: 'Questions to expect' },
  { id: 'ask', label: 'Questions to ask' },
  { id: 'practice', label: 'Estimates and cases' },
  { id: 'sources', label: 'Sources' },
] as const;
export type Part = (typeof PARTS)[number]['id'];

export const partOf = (value: unknown): Part =>
  PARTS.find((part) => part.id === value)?.id ?? 'start';
