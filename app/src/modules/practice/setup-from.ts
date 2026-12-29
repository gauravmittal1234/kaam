import { KINDS, LENGTHS, type PracticeKind } from './types';

/** What an address asks for: `?kind=recruiter&count=3`. Anything else is the usual start. */
export function setupFrom(query: Record<string, string | string[] | undefined>): {
  kind: PracticeKind;
  count: (typeof LENGTHS)[number];
} {
  return {
    kind: KINDS.find((kind) => kind === query.kind) ?? 'hiring_manager',
    count: LENGTHS.find((count) => String(count) === query.count) ?? 5,
  };
}
