import { indiaDate } from '@/lib/india-time';
import { listMatches, listMatchesByRole, type MatchListItem } from '@/modules/matching';
import { listPitches } from '@/modules/pitch';
import { listAddedRoles, listApplyPlaces, ROLISH_PROVIDER, type ApplyPlace } from '@/modules/roles';
import { getJobSources, type JobSource } from '@/modules/saved-jobs';
import { isBareText } from './bare';
import { sweep } from './lease';
import { loadFinds, loadReadyMarks, loadReceipts, loadSites, type Find } from './queries';
import type { RunnerSite } from './runner-contract';
import { isPortal, runnerLinkAt } from './runner-sites';
import { knownSiteAt, siteByName, siteOf } from './sites';
import { loadTasks, type TaskRecord } from './task-queries';
import type { ReadyRow } from './types';

/** One list of the open jobs a person could apply for, from every place they come from. */

const APPLIED_DAYS = 14;
const DAY_MS = 24 * 3_600_000;

const siteAtLink = (link: string | null) => {
  try {
    return link ? knownSiteAt(new URL(link).hostname) : null;
  } catch {
    return null;
  }
};

export interface ApplyLink {
  /** Null: no link is known, only the site to look on. */
  url: string | null;
  /** The job site's key. Null: the company's own page. */
  site: string | null;
}

type Found = Pick<Find, 'site' | 'url'>[];
const linksOf = (
  place: Pick<ApplyPlace, 'applyUrl'>,
  source: JobSource | undefined,
  finds: Found,
): string[] =>
  [place.applyUrl, source?.url, ...finds.map(({ url }) => url)].filter((link): link is string =>
    Boolean(link),
  );

/**
 * The form Rolish can send an approved application with: the company's own before a portal's. Null:
 * there is none, and the person sends it. `embed` is asked for only for a Greenhouse job that
 * is shown on the company's own site, whose form stands on Greenhouse too.
 */
export function runnerLinkOf(
  place: Pick<ApplyPlace, 'applyUrl' | 'provider' | 'externalId'>,
  source: JobSource | undefined,
  finds: Found,
  boardToken: string | null,
): { site: RunnerSite; url: string | null } | null {
  const links = linksOf(place, source, finds);
  const known = links.flatMap((url) => runnerLinkAt(url) ?? []);
  const own = known.find(({ site }) => !isPortal(site));
  if (own) return own;
  if (place.provider === 'greenhouse' && /^\d{1,20}$/.test(place.externalId)) {
    const ids = new URLSearchParams({ for: boardToken ?? '', token: place.externalId });
    const url = boardToken ? `https://boards.greenhouse.io/embed/job_app?${ids}` : null;
    return { site: 'greenhouse', url };
  }
  return known[0] ?? null;
}

/** The company's own page before a job site's, where both are known. */
export function applyLinkOf(
  place: Pick<ApplyPlace, 'applyUrl'>,
  source: JobSource | undefined,
  finds: Found,
): ApplyLink {
  const links = linksOf(place, source, finds);
  const own = links.find((link) => siteAtLink(link) === null);
  const url = own ?? links[0] ?? null;
  if (url) return { url, site: siteAtLink(url)?.key ?? null };
  return { url: null, site: (source && siteByName(source.site)?.key) ?? finds[0]?.site ?? null };
}

export const whereText = (link: ApplyLink): string =>
  link.site ? (siteOf(link.site)?.name ?? link.site) : 'Company’s page';

/** Applied and stopped are told by the tracker and by the row itself. */
const taskOf = (task: TaskRecord | undefined): ReadyRow['task'] =>
  task && task.state !== 'stopped' ? { id: task.id, state: task.state, reason: task.reason } : null;

const placeOf = (item: MatchListItem) =>
  [item.cities.slice(0, 2).join(', '), item.remote ? 'Remote' : ''].filter(Boolean).join(' · ');

export interface SiteCounts {
  site: string;
  profileUrl: string | null;
  found: number;
  ready: number;
  applied: number;
}
export interface ReadyList {
  rows: ReadyRow[];
  appliedToday: number;
  /** The sites they said they use, then any other a job here came from. */
  sites: SiteCounts[];
}

export async function getReadyList(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<ReadyList> {
  await sweep(userId, now);
  const [fits, saved, mine, finds, marks, receipts, sites, pitches, tasks] = await Promise.all([
    listMatches(userId, { view: 'fits' }, { now }),
    listMatches(userId, { view: 'saved' }, { now }),
    listAddedRoles(userId),
    loadFinds(userId),
    loadReadyMarks(userId),
    loadReceipts(userId),
    loadSites(userId),
    listPitches(userId),
    loadTasks(userId),
  ]);
  const items = new Map<number, MatchListItem>(
    [...saved.items, ...fits.items].map((item) => [item.roleId, item]),
  );
  const others = [...mine.map(({ id }) => id), ...[...finds, ...marks].map((one) => one.roleId)];
  const missing = [...new Set(others)].filter((id) => !items.has(id));
  for (const item of await listMatchesByRole(userId, missing)) items.set(item.roleId, item);

  // Sent with a pitch, or applied for: it is on the tracker, and not to be done again.
  const done = new Set(
    pitches.filter((one) => one.sentAt || one.selfSent || one.applied).map(({ roleId }) => roleId),
  );
  const open = [...items.values()].filter(({ roleId }) => !done.has(roleId));
  const ids = [...new Set([...items.keys(), ...done])];
  const [places, sources] = await Promise.all([
    listApplyPlaces(userId, ids),
    getJobSources(userId, ids),
  ]);
  const placeBy = new Map(places.map((place) => [place.roleId, place]));
  const marked = new Map(marks.map((mark) => [mark.roleId, mark.openedAt !== null]));
  const findsBy = new Map<number, Find[]>();
  for (const find of finds) findsBy.set(find.roleId, [...(findsBy.get(find.roleId) ?? []), find]);
  const taskBy = new Map(tasks.map((task) => [task.roleId, task]));
  const isReceipt = new Set(receipts.map(({ roleId }) => roleId));

  const sitesOf = (roleId: number, link: ApplyLink) => {
    const source = sources.get(roleId);
    const saidBy = source ? siteByName(source.site)?.key : undefined;
    const all = [link.site, saidBy, ...(findsBy.get(roleId) ?? []).map(({ site }) => site)];
    return [...new Set(all.filter((site): site is string => Boolean(site)))];
  };

  const rows: ReadyRow[] = open.flatMap((item) => {
    const place = placeBy.get(item.roleId);
    if (!place || place.provider === ROLISH_PROVIDER || place.provider === 'direct') return [];
    const found = findsBy.get(item.roleId) ?? [];
    const link = applyLinkOf(place, sources.get(item.roleId), found);
    const isBare = isBareText(place.opening);
    const from = found[0] ? siteOf(found[0].site)?.name : undefined;
    const fit = item.topReasons.find(({ kind }) => kind === 'fit')?.text;
    return [
      {
        roleId: item.roleId,
        title: item.title,
        companyId: item.companyId,
        companyName: item.companyName,
        place: placeOf(item),
        why: isBare && from ? `${from} picked it for you` : (fit ?? 'You added this job'),
        where: whereText(link),
        pay: item.pay,
        score: item.isOutsidePreferences || isBare ? null : item.score,
        sites: sitesOf(item.roleId, link),
        state: marked.has(item.roleId) ? ('ready' as const) : ('get' as const),
        sendsOn: runnerLinkOf(place, sources.get(item.roleId), found, null)?.site ?? null,
        task: taskOf(taskBy.get(item.roleId)),
        isOpened: marked.get(item.roleId) ?? false,
        isBare,
        appliedOn: null,
        pitchId: null,
        isFromReceipt: false,
      },
    ];
  });
  const score = (roleId: number) => items.get(roleId)?.score ?? 0;
  const isSaved = (roleId: number) => items.get(roleId)?.state === 'saved';
  rows.sort(
    (a, b) =>
      Number(b.isOpened) - Number(a.isOpened) ||
      Number(isSaved(b.roleId)) - Number(isSaved(a.roleId)) ||
      score(b.roleId) - score(a.roleId) ||
      b.roleId - a.roleId,
  );

  const today = indiaDate(now);
  const since = indiaDate(new Date(now.getTime() - APPLIED_DAYS * DAY_MS));
  const applied = pitches.flatMap((pitch): ReadyRow[] => {
    if (!pitch.applied) return [];
    const said = pitch.applied.site ? siteByName(pitch.applied.site)?.key : undefined;
    return [
      {
        roleId: pitch.roleId,
        title: pitch.roleTitle,
        companyId: pitch.companyId,
        companyName: pitch.companyName,
        place: '',
        why: '',
        where: pitch.applied.site ?? 'Company’s page',
        pay: null,
        score: null,
        sites: [
          ...new Set([
            ...(said ? [said] : []),
            ...sitesOf(pitch.roleId, { url: null, site: null }),
          ]),
        ],
        state: 'applied',
        sendsOn: null,
        task: taskOf(taskBy.get(pitch.roleId)),
        isOpened: false,
        isBare: false,
        appliedOn: pitch.applied.on,
        pitchId: pitch.id,
        isFromReceipt: isReceipt.has(pitch.roleId),
      },
    ];
  });
  applied.sort((a, b) => (b.appliedOn ?? '').localeCompare(a.appliedOn ?? ''));

  const all = [...rows, ...applied];
  const mineKeys = sites.map(({ site }) => site);
  const keys = [...new Set([...mineKeys, ...all.flatMap((row) => row.sites)])];
  const profiles = new Map(sites.map(({ site, profileUrl }) => [site, profileUrl]));
  return {
    rows: [...rows, ...applied.filter((row) => (row.appliedOn ?? '') >= since)],
    appliedToday: applied.filter((row) => row.appliedOn === today).length,
    sites: keys.map((site) => {
      const here = all.filter((row) => row.sites.includes(site));
      return {
        site,
        profileUrl: profiles.get(site) ?? null,
        found: here.length,
        ready: here.filter((row) => row.state === 'ready').length,
        applied: here.filter((row) => row.state === 'applied').length,
      };
    }),
  };
}

/** The two counts that Home shows. */
export async function getApplyPulse(
  userId: number,
  now = new Date(),
): Promise<{ ready: number; needsYou: number }> {
  await sweep(userId, now);
  const [marks, tasks, pitches] = await Promise.all([
    loadReadyMarks(userId),
    loadTasks(userId),
    listPitches(userId),
  ]);
  const done = new Set(
    pitches.filter((one) => one.sentAt || one.selfSent || one.applied).map(({ roleId }) => roleId),
  );
  const open = new Map(
    tasks.filter(({ state }) => state !== 'stopped').map((task) => [task.roleId, task.state]),
  );
  return {
    ready: marks.filter(
      ({ roleId, openedAt }) => !done.has(roleId) && !open.has(roleId) && !openedAt,
    ).length,
    needsYou: tasks.filter(
      ({ state, roleId }) =>
        (state === 'needs_you' || state === 'unconfirmed') && !done.has(roleId),
    ).length,
  };
}
