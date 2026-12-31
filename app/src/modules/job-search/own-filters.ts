import type { MatchView } from '@/modules/matching/types';
import { MATCH_VIEWS } from '@/modules/matching/types';
import { NO_FILTERS, readFilters, toQuery, type JobFilters } from './filters';

/**
 * The filters over a person's own list, "For you": the ones of all jobs, and which of its four
 * lists. Safe in the browser.
 */
export interface OwnFilters extends JobFilters {
  view: MatchView;
}
export const NO_OWN_FILTERS: OwnFilters = { ...NO_FILTERS, view: 'fits' };

export function ownQuery(filters: OwnFilters, change: Partial<OwnFilters> = {}): string {
  const { view, ...rest } = { ...filters, ...change };
  const query = toQuery(rest);
  return view === 'fits' ? query : `?view=${view}${query.replace('?', '&')}`;
}

export const readOwnQuery = (query: string): OwnFilters => {
  const raw: Record<string, string[]> = {};
  for (const [name, value] of new URLSearchParams(query)) (raw[name] ??= []).push(value);
  return readOwnFilters(raw);
};

/** Reads the address. What means nothing here, like how far to look, is left out. */
export function readOwnFilters(raw: Record<string, string | string[] | undefined>): OwnFilters {
  const filters = readFilters(raw);
  return {
    ...filters,
    isDeep: false,
    isWorld: false,
    saved: null,
    sort: filters.sort === 'newest' ? 'newest' : 'best',
    view: MATCH_VIEWS.find((view) => view === [raw.view].flat()[0]) ?? 'fits',
  };
}
