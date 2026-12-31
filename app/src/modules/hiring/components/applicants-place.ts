import { OFFER_TIMES } from '@/lib/desk-part';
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
  /** Kept only where it is said: any other choice begins at the first page. */
  page = 1,
): string {
  const query = new URLSearchParams();
  if (roleId) query.set('role', String(roleId));
  if (stage && view === 'list') query.set('stage', stage);
  if (view === 'board') query.set('view', view);
  for (const [name, value] of narrowingQuery(narrowing)) query.append(name, value);
  if (page > 1) query.set('page', String(page));
  if (open) query.set('open', String(open));
  return query.size > 0 ? `/hiring/applicants?${query}` : '/hiring/applicants';
}

/**
 * Where the main button beside the list leads: the conversation, or a place on the application.
 * "Offer times" opens the form with the times there, so that nobody has to press it twice.
 */
export function actionHref(applicationId: number, place: string): string {
  if (place === '#messages') return `/hiring/messages?application=${applicationId}`;
  return `/hiring/applications/${applicationId}${place === '#interviews' ? `#${OFFER_TIMES}` : place}`;
}
