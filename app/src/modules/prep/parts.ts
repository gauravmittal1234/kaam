/** The parts a pack is read in. Each is its own address, so one can be reopened or shared. */
export const PARTS = ['start', 'company', 'questions', 'ask', 'practice', 'sources'] as const;
/** What stands in the line of tabs. Four fit a phone; two parts are reached from inside another. */
export const TABS: { id: Part; label: string; holds: Part[] }[] = [
  { id: 'start', label: 'Read first', holds: ['start'] },
  { id: 'company', label: 'Company', holds: ['company', 'sources'] },
  { id: 'questions', label: 'Questions', holds: ['questions', 'ask'] },
  { id: 'practice', label: 'Estimates', holds: ['practice'] },
];

export type Part = (typeof PARTS)[number];

export const partOf = (value: unknown): Part => PARTS.find((part) => part === value) ?? 'start';
