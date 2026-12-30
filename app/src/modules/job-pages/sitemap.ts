import { escape, isoDay } from './html';
import { changedAt, closedOn, pagePath, pathOf, ROOT, type Pages } from './pages';
import { siteUrl } from './shell';
import type { Snapshot } from './snapshot';

/**
 * Every page that may be listed, with the day something on it last changed: a job came to it or
 * one on it closed. Never the day the file was asked for. Google leaves out dates it cannot
 * believe: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
 */
export function sitemap(
  snapshot: Snapshot,
  pages: Pages,
  posted: { id: number; title: string; savedAt: Date }[],
  reports: { month: string; countedAt: Date }[],
): string {
  const rows: [string, number][] = [
    [ROOT, changedAt(snapshot.open, snapshot.closed)],
    ...[...pages.all.values()].map((page): [string, number] => [
      pagePath(page),
      changedAt(page.jobs, closedOn(page, snapshot.closed)),
    ]),
    ...reports.map((report): [string, number] => [
      pathOf.report(report.month),
      report.countedAt.getTime(),
    ]),
    ...posted.map((job): [string, number] => [
      pathOf.job(job.id, job.title),
      job.savedAt.getTime(),
    ]),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows
  .map(
    ([path, at]) =>
      `<url><loc>${escape(siteUrl() + path)}</loc>${at > 0 ? `<lastmod>${isoDay(at)}</lastmod>` : ''}</url>`,
  )
  .join('\n')}
</urlset>
`;
}
