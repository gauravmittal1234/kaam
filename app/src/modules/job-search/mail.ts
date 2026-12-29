import { getConfig } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import { writeMoney } from '@/lib/rupees';
import { whereText } from '@/modules/matching/format';
import { morningAt } from '@/modules/picks/when';
import { NoticeInDoubt } from '@/ports/notify';
import { getPorts } from '@/ports/registry';
import { getCatalogue, type Catalogue, type CatalogueJob } from './catalogue';
import { fromQuery } from './filters';
import { searchAll, type Viewer } from './search';
import {
  claimMailDay,
  listMailDue,
  loadFollows,
  loadMailSettings,
  loadSearches,
  markMailed,
  releaseMailDay,
  type EmailEvery,
} from './store';

/**
 * The email about new jobs in kept searches and at followed companies: one a person a day at
 * most, on weekday mornings, only for those who ticked it and only when something is new. The
 * weekly one comes on Monday, or on the first weekday after it that the run is up.
 */

const PEOPLE_AT_ONCE = 500;
const SHOWN = 5;
const DAY_MS = 86_400_000;
/** Reading a board can take minutes, and its jobs carry the time it began: they are left to settle. */
const SETTLE_MS = 10 * 60_000;

/** Monday morning of the week that `day` is in. */
export function weekStart(day: string, start: Date): Date {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return new Date(start.getTime() - weekday * DAY_MS);
}

/** Jobs that came to Rolish after `since`. When they were posted does not matter. */
export const newSince = (jobs: CatalogueJob[], since: Date, until?: Date): CatalogueJob[] =>
  jobs.filter(
    (job) => job.firstSeenAt > since.getTime() && (!until || job.firstSeenAt <= until.getTime()),
  );

export async function runJobMail({ now = new Date() }: { now?: Date } = {}): Promise<number> {
  const morning = morningAt(now);
  const until = new Date(now.getTime() - SETTLE_MS);
  if (!morning || until < morning.start) return 0;
  const week = weekStart(morning.day, morning.start);
  const due = await listMailDue(morning.start, week, PEOPLE_AT_ONCE);
  if (due.length === 0) return 0;
  const catalogue = await getCatalogue(now);
  let sent = 0;
  for (const userId of due) {
    try {
      if (await mailOne(userId, catalogue, { ...morning, week, until, now })) sent += 1;
    } catch (error) {
      getLogger().warn('job_search.mail_failed', { userId, err: error });
    }
  }
  if (sent > 0) getLogger().info('job_search.mail_sent', { sent });
  return sent;
}

async function mailOne(
  userId: number,
  catalogue: Catalogue,
  {
    day,
    start,
    week,
    until,
    now,
  }: { day: string; start: Date; week: Date; until: Date; now: Date },
): Promise<boolean> {
  const isDue = (every: EmailEvery, through: Date) =>
    (every === 'daily' && through < start) || (every === 'weekly' && through < week);
  const [searches, settings, follows] = await Promise.all([
    loadSearches(userId),
    loadMailSettings(userId),
    loadFollows(userId),
  ]);
  const followed = new Set(follows.map((follow) => follow.companyId));
  const viewer: Viewer = { scores: new Map(), followed };
  const dueSearches = searches.filter(
    (search) => !search.isPaused && isDue(search.email, search.mailedThrough),
  );
  const withFollows = Boolean(
    settings && isDue(settings.followEmail, settings.followMailedThrough),
  );

  const parts: { title: string; path: string; jobs: CatalogueJob[] }[] = [];
  // A job that several of them find is told once.
  const told = new Set<number>();
  const take = (jobs: CatalogueJob[]) => {
    const fresh = jobs.filter((job) => job.mayBeWrittenTo && !told.has(job.id));
    for (const job of fresh) told.add(job.id);
    return fresh;
  };
  for (const search of dueSearches) {
    const { jobs } = await searchAll(
      catalogue,
      { ...fromQuery(search.query), sort: 'newest' },
      viewer,
      now,
    );
    const fresh = take(newSince(jobs, search.mailedThrough, until));
    if (fresh.length > 0) {
      parts.push({ title: search.name, path: `/jobs?saved=${search.id}`, jobs: fresh });
    }
  }
  if (withFollows && settings) {
    const fresh = take(
      newSince(
        catalogue.open.filter((job) => followed.has(job.companyId)),
        settings.followMailedThrough,
        until,
      ).sort((a, b) => b.firstSeenAt - a.firstSeenAt),
    );
    if (fresh.length > 0) {
      parts.push({
        title: 'Companies you follow',
        path: '/jobs?followed=1&where=all&sort=newest',
        jobs: fresh,
      });
    }
  }
  const done = { searchIds: dueSearches.map((search) => search.id), withFollows };
  if (parts.length === 0) {
    await markMailed(userId, done, until);
    return false;
  }
  const person = await claimMailDay(userId, day, now);
  if (!person) return false;
  try {
    await getPorts().notify.send({
      channel: 'email',
      to: person.email,
      ...writeMail(parts, person.stopToken),
    });
  } catch (error) {
    // In doubt means it may have gone out: then once is enough. Otherwise the next run tries.
    if (!(error instanceof NoticeInDoubt)) {
      await releaseMailDay(userId, day);
      getLogger().warn('job_search.mail_not_sent', { err: error });
      return false;
    }
  }
  await markMailed(userId, done, until);
  return true;
}

const oneLine = (text: string, most = 120) => {
  const line = text.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim();
  return line.length > most ? `${line.slice(0, most - 1).trimEnd()}…` : line;
};

/** Where a job is, wherever in the world: Indian cities, remote, or the places as written. */
export function placeOf(
  job: Pick<CatalogueJob, 'cities' | 'remote' | 'isInIndia' | 'places'>,
): string {
  if (job.isInIndia || job.remote !== null) return whereText(job.cities, job.remote);
  const [one, two, ...rest] = job.places;
  if (!one) return 'Place not stated';
  return (
    [one, two].filter(Boolean).join(', ') + (rest.length > 0 ? ` and ${rest.length} more` : '')
  );
}

export function writeMail(
  parts: { title: string; path: string; jobs: CatalogueJob[] }[],
  stopToken: string,
): { subject: string; body: string } {
  const { appName, appUrl } = getConfig();
  const total = parts.reduce((sum, part) => sum + part.jobs.length, 0);
  const count = total === 1 ? '1 new job' : `${total.toLocaleString('en-IN')} new jobs`;
  return {
    subject:
      parts.length === 1
        ? `${appName}: ${count} in ${oneLine(parts[0]!.title, 60)}`
        : `${appName}: ${count} in your searches`,
    body: [
      ...parts.flatMap((part) => [
        `${oneLine(part.title)}: ${part.jobs.length.toLocaleString('en-IN')} new`,
        ...part.jobs
          .slice(0, SHOWN)
          .map((job) =>
            [
              `${oneLine(job.title)}, ${oneLine(job.companyName)}`,
              [oneLine(placeOf(job)), job.pay ? writeMoney(job.pay).text : null]
                .filter(Boolean)
                .join(', '),
              `${appUrl}/matches/${job.id}`,
            ].join('\n'),
          ),
        part.jobs.length > SHOWN
          ? `See all ${part.jobs.length.toLocaleString('en-IN')}: ${appUrl}${part.path}`
          : `Open this list: ${appUrl}${part.path}`,
      ]),
      'You get this because you asked for it on All jobs. Nothing comes when nothing is new.',
      `Stop these emails: ${appUrl}/stop-job-emails/${stopToken}`,
    ].join('\n\n'),
  };
}
