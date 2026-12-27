/** "Your CV" and the like. "CV" alone stays: in a posting it can be computer vision. */
const THE_CV = /\b(your|the|this|my|their|a)(\s+)CV\b/giu;

/**
 * A pack with "resume" where the AI wrote "CV", for the packs written before it was told to.
 * Quotes are left alone: they are the exact words of the resume or the job.
 */
export function sayResume<T>(value: T): T {
  if (typeof value === 'string') return value.replace(THE_CV, '$1$2resume') as T;
  if (Array.isArray(value)) return value.map((item: unknown) => sayResume(item)) as T;
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, key === 'quote' ? item : sayResume(item)]),
  ) as T;
}
