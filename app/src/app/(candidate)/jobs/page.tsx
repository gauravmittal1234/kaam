import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import {
  ButtonLink,
  ChipLink,
  DeckRow,
  Icon,
  Popover,
  Sideways,
  Stack,
  Strip,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { shownName } from '@/lib/shown-name';
import { getCompanyLogos } from '@/modules/companies';
import {
  describeSearch,
  getCatalogue,
  getFollowEmail,
  getViewer,
  listFollowedCompanies,
  listSearches,
  PAGE_JOBS,
  payOrder,
  placeInWords,
  searchAll,
  withKnownPlaces,
  type CatalogueJob,
  type Counts,
  type KeptSearch,
  type Viewer,
} from '@/modules/job-search';
import {
  FilterBar,
  JobRow,
  JobsHead,
  KeptSearches,
  SaveSearch,
  SearchBar,
  searchStyles as styles,
  SortMenu,
  UpdateSearch,
  WaysIn,
  type OwnVerdict,
} from '@/modules/job-search/components';
import {
  FAMILY_LABEL,
  filtersOn,
  currencyName,
  NO_FILTERS,
  readFilters,
  fromQuery,
  searchOf,
  toQuery,
  type JobFilters,
  type OnFilter,
} from '@/modules/job-search/filters';
import { getMatchReadiness, LEVEL_NAMES, scoreNow } from '@/modules/matching';
import {
  ArrowKeys,
  jobStyles,
  MatchActionsProvider,
  matchStyles,
} from '@/modules/matching/components';
import { formatDay } from '@/modules/matching/format';
import { listTracker } from '@/modules/outreach';
import { getPitchIdsForRoles } from '@/modules/pitch';
import { COMPANY_SIZE_BANDS, FUNDING_STAGES, getPreferences } from '@/modules/profile';
import { knownPlace } from '@/modules/roles';
import { PaneLoading, pitchFlag } from '../matches/beside';
import { RoleDetail } from '../matches/RoleDetail';

export const metadata: Metadata = { title: 'All jobs' };
export const dynamic = 'force-dynamic';

const many = (count: number, one: string) =>
  `${count.toLocaleString('en-IN')} ${one}${count === 1 ? '' : 's'}`;

export default async function AllJobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const raw = await searchParams;
  const now = new Date();
  const asked = withKnownPlaces(readFilters(raw));
  const searches = await listSearches(user.id, { now });
  const kept = searches.find((search) => search.id === asked.saved) ?? null;
  // A link that only names the search, as in an email: its filters are put in the address.
  if (asked.saved !== null && !searchOf(asked)) {
    redirect(`/jobs${kept ? toQuery(fromQuery(kept.query), { saved: kept.id }) : ''}`);
  }

  const [catalogue, viewer, readiness, followEmail] = await Promise.all([
    getCatalogue(now),
    getViewer(user.id),
    getMatchReadiness(user.id),
    getFollowEmail(user.id),
  ]);
  // A place that was typed is a filter, which can be seen and taken off.
  const typedPlace = asked.isDeep ? null : placeInWords(asked.q, catalogue.open);
  if (typedPlace) {
    const { q, place } = typedPlace;
    const change =
      'city' in place
        ? { city: [...new Set([...asked.city, place.city])] }
        : { country: [...new Set([...asked.country, place.country])] };
    redirect(`/jobs${toQuery(asked, { q, ...change, page: 1 })}`);
  }
  const found = await searchAll(catalogue, asked, viewer, now);
  const pageCount = Math.max(1, Math.ceil(found.total / PAGE_JOBS));
  const page = Math.min(asked.page, pageCount);
  const filters: JobFilters = { ...asked, page };
  const items = found.jobs.slice((page - 1) * PAGE_JOBS, page * PAGE_JOBS);

  const names = new Map(catalogue.open.map((job) => [String(job.companyId), job.companyName]));
  const label = {
    company: (id: string) => names.get(id) ?? 'A company',
    level: (level: string) => LEVEL_NAMES[Number(level)] ?? level,
  };
  const on = filtersOn(filters, label);
  const [verdicts, logos, flags] = await Promise.all([
    verdictsFor(user.id, items, viewer),
    getCompanyLogos(items.map((job) => job.companyId)),
    flagsFor(user.id, items),
  ]);

  const theirs = await listFollowedCompanies(user.id, { now });
  const theirLogos = await getCompanyLogos(theirs.map((company) => company.id));
  const followed = theirs.map((company) => ({
    ...company,
    logo: theirLogos.get(company.id) ?? null,
    href: `/jobs${toQuery({ ...NO_FILTERS, company: [String(company.id)] })}`,
  }));

  const askedRole = Number(raw.role);
  const picked = (items.find((job) => job.id === askedRole) ?? items[0])?.id;
  const query = toQuery(filters);
  const paneHref = (id: number) => `/jobs${query}${query ? '&' : '?'}role=${id}`;
  const search = searchOf(filters);
  const isPlain = search === '';
  const levels = LEVEL_NAMES.map((name, level) => ({ value: String(level), label: name }));
  // The words stand in the search itself.
  const chips = on.filter((each) => each.key !== 'q');
  const companyCount = new Set(found.jobs.map((job) => job.companyId)).size;

  return (
    <MatchActionsProvider>
      <Stack className={phone.sections}>
        <JobsHead current="all" actions={<WaysIn />} />
        <DeckRow className={styles.finder}>
          <SearchBar filters={filters} />
          <FilterBar
            filters={filters}
            counts={found.counts}
            total={found.total}
            choices={{
              companies: [...names].map(([value, name]) => ({ value, label: name })),
              levels,
              stages: FUNDING_STAGES,
              sizes: COMPANY_SIZE_BANDS,
            }}
          />
        </DeckRow>

        <Strip className={styles.over}>
          <div className={styles.count} aria-live="polite">
            <h2>{many(found.total, 'job')}</h2>
            {found.total > 0 ? (
              <p className={phone.wide}>
                at{' '}
                {companyCount === 1
                  ? '1 company'
                  : `${companyCount.toLocaleString('en-IN')} companies`}
              </p>
            ) : null}
          </div>
          <Sideways className={styles.narrow}>
            {chips.length > 0 ? (
              <ul className={styles.on} aria-label="Filters that are on">
                {chips.map((each) => (
                  // With room its own pill says it. One of a skill is among all the filters.
                  <li key={each.key} data-in-pill={!each.key.startsWith('skill:') || undefined}>
                    <ChipLink
                      isOn
                      href={`/jobs${toQuery(filters, { ...each.without, page: 1 })}`}
                      label={each.label}
                    />
                  </li>
                ))}
                {chips.length > 1 ? (
                  <li data-in-pill>
                    <Link
                      href={`/jobs${toQuery({
                        ...NO_FILTERS,
                        q: filters.q,
                        isDeep: filters.isDeep,
                        isWorld: filters.isWorld,
                        sort: filters.sort,
                      })}`}
                      scroll={false}
                      className={styles.clear}
                    >
                      Clear all
                    </Link>
                  </li>
                ) : null}
              </ul>
            ) : null}
            <Starts
              userId={user.id}
              jobs={found.jobs}
              counts={found.counts}
              filters={filters}
              isPlain={isPlain}
            />
          </Sideways>
          <div className={styles.tools}>
            {kept && search !== kept.query ? (
              <UpdateSearch id={kept.id} name={kept.name} query={search} />
            ) : null}
            {!isPlain && found.total > 0 && !searches.some((each) => each.query === search) ? (
              <SaveSearch
                isPill
                query={search}
                suggested={describeSearch(filters, label.company)}
              />
            ) : null}
          </div>
          <div className={styles.keptRow}>
            <KeptSearches
              searches={searches.map((each) => ({
                id: each.id,
                name: each.name,
                href: `/jobs${toQuery(fromQuery(each.query), { saved: each.id })}`,
                email: each.email,
                isPaused: each.isPaused,
                newCount: each.newCount,
                total: each.total,
              }))}
              currentId={kept?.id ?? null}
              followEmail={followEmail}
              followed={followed}
              followedCount={viewer.followed.size}
            />
          </div>
          <SortMenu filters={filters} counts={found.counts} total={found.total} />
        </Strip>

        {filters.sort === 'pay' ? <PayNote jobs={found.jobs} filters={filters} /> : null}
        {found.isWidened ? (
          <p className={styles.deep}>
            No job title, team or company has “{filters.q}”. These {many(found.total, 'posting')}{' '}
            mention it.
          </p>
        ) : filters.q && found.mentioned > 0 ? (
          <p className={styles.deep}>
            {asked.isDeep ? (
              <>
                {many(found.named, 'job')} named so come first, then{' '}
                {many(found.mentioned, 'more').replace(/mores$/, 'more')} that mention it.
                <ButtonLink
                  size="sm"
                  href={`/jobs${toQuery(filters, { isDeep: false, page: 1 })}`}
                  scroll={false}
                >
                  Leave those out
                </ButtonLink>
              </>
            ) : (
              <>
                {found.mentioned.toLocaleString('en-IN')} more{' '}
                {found.mentioned === 1 ? 'posting mentions' : 'postings mention'} “{filters.q}”.
                <ButtonLink
                  size="sm"
                  href={`/jobs${toQuery(filters, { isDeep: true, page: 1 })}`}
                  scroll={false}
                >
                  Show them too
                </ButtonLink>
              </>
            )}
          </p>
        ) : null}

        {items.length === 0 ? (
          <Nothing filters={filters} on={on} label={label} viewer={viewer} now={now} />
        ) : (
          <div className={jobStyles.split} data-pane>
            <div className={jobStyles.listSide}>
              <ArrowKeys className={jobStyles.listSide}>
                <ol className={matchStyles.cards} aria-label={many(found.total, 'job')}>
                  {items.map((job) => (
                    <JobRow
                      key={job.id}
                      job={job}
                      verdict={verdicts.get(job.id) ?? null}
                      now={now}
                      logo={logos.get(job.companyId)}
                      pane={{ href: paneHref(job.id), isPicked: job.id === picked }}
                      flag={flags.get(job.id)}
                      isNew={isNewIn(kept, job)}
                    />
                  ))}
                </ol>
              </ArrowKeys>
              {pageCount > 1 ? (
                <nav className={matchStyles.pager} aria-label="Pages">
                  <span>
                    Page {page} of {pageCount.toLocaleString('en-IN')}
                  </span>
                  <div>
                    {page > 1 ? (
                      <ButtonLink size="sm" href={`/jobs${toQuery(filters, { page: page - 1 })}`}>
                        Previous
                      </ButtonLink>
                    ) : null}
                    {page < pageCount ? (
                      <ButtonLink size="sm" href={`/jobs${toQuery(filters, { page: page + 1 })}`}>
                        Next
                      </ButtonLink>
                    ) : null}
                  </div>
                </nav>
              ) : null}
              <div className={jobStyles.foot}>
                <p>
                  {readiness.status === 'no_profile'
                    ? 'Confirm your profile to see how each job fits.'
                    : readiness.status === 'ready' && readiness.lastSyncAt
                      ? `Job boards last read ${formatDay(readiness.lastSyncAt)}.`
                      : 'Read from the companies’ own job boards.'}
                </p>
                <Popover label="Where these come from">
                  Every open job on the public job boards of the companies Rolish reads, and those
                  posted on Rolish. A job is taken down here once it is off the company’s board. Fit
                  is shown where a job matches what you asked for.
                </Popover>
              </div>
            </div>
            <aside
              key={picked}
              className={jobStyles.pane}
              aria-label="The job"
              tabIndex={0}
              data-page-first
            >
              <Suspense fallback={<PaneLoading />}>
                <RoleDetail userId={user.id} roleId={picked!} inPane />
              </Suspense>
            </aside>
          </div>
        )}
      </Stack>
    </MatchActionsProvider>
  );
}

const isNewIn = (kept: KeptSearch | null, job: CatalogueJob) =>
  kept !== null && !kept.isPaused && job.firstSeenAt > kept.lastLookedAt.getTime();

/** The fit of the jobs on this page: as stored, and worked out now for those never compared. */
async function verdictsFor(
  userId: number,
  jobs: CatalogueJob[],
  viewer: Viewer,
): Promise<Map<number, OwnVerdict>> {
  const now = await scoreNow(
    userId,
    jobs.map((job) => job.id),
  );
  return new Map(
    [...now].map(([id, verdict]) => [
      id,
      // The same number as everywhere else, where one is kept.
      { state: 'new' as const, ...verdict, ...viewer.scores.get(id) },
    ]),
  );
}

async function flagsFor(userId: number, jobs: CatalogueJob[]) {
  const pitches = await getPitchIdsForRoles(
    userId,
    jobs.map((job) => job.id),
  );
  if (pitches.size === 0) return new Map<number, ReturnType<typeof pitchFlag>>();
  const items = new Map((await listTracker(userId)).items.map((item) => [item.pitchId, item]));
  return new Map([...pitches].map(([roleId, pitch]) => [roleId, pitchFlag(items.get(pitch))]));
}

/** What "Highest pay" can put in order, and what it cannot. */
function PayNote({ jobs, filters }: { jobs: CatalogueJob[]; filters: JobFilters }) {
  const paid = payOrder(jobs, filters);
  const rest = jobs.length - paid.reduce((sum, { count }) => sum + count, 0);
  const [first, second, ...more] = paid;
  if (!first) return <p className={styles.deep}>None of these states what it pays a year.</p>;
  const after = second
    ? `, then ${more.length > 0 ? 'each other currency' : currencyName(second.currency)}`
    : '';
  return (
    <p className={styles.deep}>
      {`${currencyName(first.currency)} first${after}.`}
      {rest > 0
        ? ` ${many(rest, 'job')} without yearly pay ${rest === 1 ? 'is' : 'are'} last.`
        : null}
    </p>
  );
}

/** A few ways to narrow what is here, made from their own wishes, each with what it leaves. */
async function Starts({
  userId,
  jobs,
  counts,
  filters,
  isPlain,
}: {
  userId: number;
  jobs: CatalogueJob[];
  counts: Counts;
  filters: JobFilters;
  /** Nothing is searched for yet. */
  isPlain: boolean;
}) {
  const wants = await getPreferences(userId);
  const [place] = wants.locations.flatMap((each) => knownPlace(each) ?? []);
  const isCountry = place?.abroad?.kind === 'country';
  const placeName = place ? (place.abroad?.as ?? place.name) : '';
  const count = (test: (job: CatalogueJob) => boolean) => jobs.filter(test).length;
  const week = new Date().getTime() - 7 * 86_400_000;
  const families = [...new Set(jobs.flatMap((job) => (job.family ? [job.family] : [])))]
    .map((family) => ({ family, count: count((job) => job.family === family) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
  const isSet = (change: Partial<JobFilters>) =>
    Object.keys(change).some((key) => {
      const now = filters[key as keyof JobFilters];
      return typeof now === 'boolean' || typeof now === 'number' ? Boolean(now) : false;
    });
  const starts: { label: string; change: Partial<JobFilters>; count: number }[] = [
    ...(place && filters.city.length === 0 && filters.country.length === 0
      ? [
          {
            label: `In ${place.name}`,
            change: isCountry ? { country: [placeName] } : { city: [placeName] },
            // One abroad is not among what is shown until it is asked for by name.
            count: (isCountry ? counts.country : counts.city)[placeName] ?? 0,
          },
        ]
      : []),
    { label: 'Remote', change: { isRemote: true }, count: count((job) => job.remote !== null) },
    { label: 'Pay stated', change: { isPayStated: true }, count: count((job) => job.pay !== null) },
    {
      label: 'This week',
      change: { posted: 7 },
      count: count((job) => (job.postedAt ?? 0) >= week),
    },
    ...(filters.kind.length > 0 ? [] : families).map((each) => ({
      label: FAMILY_LABEL[each.family] ?? each.family,
      change: { kind: [each.family] },
      count: each.count,
    })),
  ].filter((start) => start.count > 0 && start.count !== jobs.length && !isSet(start.change));
  if (starts.length === 0) return null;
  return (
    <section
      className={styles.starts}
      aria-label={isPlain ? 'Start with' : 'Narrow it more'}
      data-plain={isPlain || undefined}
    >
      <ul>
        {starts.map((start) => (
          <li key={start.label}>
            <ChipLink
              href={`/jobs${toQuery(filters, { ...start.change, page: 1 })}`}
              label={start.label}
              count={start.count}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The filters with every other one off. */
const onlyWith = (filters: JobFilters, on: OnFilter[], kept: OnFilter): Partial<JobFilters> =>
  on
    .filter((each) => each !== kept)
    .reduce<Partial<JobFilters>>((change, each) => {
      const next = { ...change };
      for (const key of Object.keys(each.without) as (keyof JobFilters)[]) {
        const now = change[key] ?? filters[key];
        const left = each.without[key];
        // Several of one group: what this one leaves, of what is left already.
        Object.assign(next, {
          [key]:
            Array.isArray(now) && Array.isArray(left)
              ? (now as string[]).filter((value) => (left as string[]).includes(value))
              : left,
        });
      }
      return next;
    }, {});

/** Nothing found: which one thing to take off, and how many jobs that brings. */
async function Nothing({
  filters,
  on,
  label,
  viewer,
  now,
}: {
  filters: JobFilters;
  on: OnFilter[];
  label: { company: (id: string) => string; level: (level: string) => string };
  viewer: Viewer;
  now: Date;
}) {
  const catalogue = await getCatalogue(now);
  const without: { label: string; without: Partial<JobFilters> }[] = [
    ...on,
    ...(filters.isWorld ? [] : [{ label: 'India or remote only', without: { isWorld: true } }]),
  ];
  const count = async (change: Partial<JobFilters>) =>
    (await searchAll(catalogue, { ...filters, ...change, page: 1 }, viewer, now)).total;
  const counted = async (list: { label: string; change: Partial<JobFilters> }[]) =>
    (await Promise.all(list.map(async (way) => ({ ...way, total: await count(way.change) }))))
      .filter((way) => way.total > 0)
      .sort((a, b) => b.total - a.total);
  const oneLess = await counted(
    without.map((each) => ({ label: `Without ${each.label}`, change: each.without })),
  );
  // No single one is in the way: then each of them by itself.
  const ways =
    oneLess.length > 0 || on.length < 2
      ? oneLess
      : await counted(
          on.map((each) => ({ label: `Only ${each.label}`, change: onlyWith(filters, on, each) })),
        );
  const most = Math.max(1, ...ways.map((way) => way.total));
  return (
    <section className={styles.none} aria-label="No jobs found">
      <h2>{on.length > 1 ? 'No open job has all of this' : 'No open job has this now'}</h2>
      {ways.length > 0 ? (
        <>
          <p>
            {oneLess.length > 0
              ? 'Take one thing off, and this many come back.'
              : 'More than one thing is in the way. This is what each finds by itself.'}
          </p>
          <ul>
            {ways.map((way) => (
              <li key={way.label}>
                <Link href={`/jobs${toQuery(filters, { ...way.change, page: 1 })}`} scroll={false}>
                  <span>{shownName(way.label)}</span>
                  <svg aria-hidden="true" width="100%" height="8">
                    <rect width="100%" height="8" rx="4" />
                    <rect width={`${Math.max(2, (100 * way.total) / most)}%`} height="8" rx="4" />
                  </svg>
                  <b>{many(way.total, 'job')}</b>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : on.length > 0 ? (
        <p>
          <Link href={`/jobs${toQuery(NO_FILTERS)}`}>
            See all open jobs <Icon name="next" size="sm" />
          </Link>
        </p>
      ) : (
        <p>No job board has been read yet. Open jobs show here once one has.</p>
      )}
      {searchOf(filters) ? (
        <div className={styles.told}>
          <span>Or hear about it when one comes.</span>
          <SaveSearch
            query={searchOf(filters)}
            suggested={describeSearch(filters, label.company)}
            label="Tell me when one opens"
            startsWith="daily"
            variant="primary"
          />
        </div>
      ) : null}
    </section>
  );
}
