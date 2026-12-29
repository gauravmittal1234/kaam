import type { ApplicationStage } from '../constants';
import { narrowingQuery, type Narrowing } from '../narrow';

/** What the applicants page shows. All but the words of a search is in the address. */
export interface ApplicantsPlace {
  roleId: number | null;
  stage: ApplicationStage | null;
  view: 'list' | 'board';
  narrowing: Narrowing;
}

/** The address of the list, with one person open beside it. */
export function applicantsHref(
  { roleId, stage, view, narrowing }: ApplicantsPlace,
  open?: number,
): string {
  const query = new URLSearchParams();
  if (roleId) query.set('role', String(roleId));
  if (stage && view === 'list') query.set('stage', stage);
  if (view === 'board') query.set('view', view);
  for (const [name, value] of narrowingQuery(narrowing)) query.set(name, value);
  if (open) query.set('open', String(open));
  return query.size > 0 ? `/hiring/applicants?${query}` : '/hiring/applicants';
}
