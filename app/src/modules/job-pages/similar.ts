import { getConfig } from '@/lib/config';
import { kindOf } from './kinds';
import { ROOT } from './pages';
import { siteUrl } from './shell';

/** Open jobs of the same kind of work, or all of them. Null while the public pages are off. */
export function similarJobsLink(title: string | null): string | null {
  if (!getConfig().areJobPagesOn) return null;
  const kind = title === null ? null : kindOf(title);
  return `${siteUrl()}${ROOT}${kind ? `/search?kind=${kind}` : ''}`;
}
