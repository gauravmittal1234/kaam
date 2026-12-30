import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import {
  ButtonLink,
  Card,
  EmptyState,
  Icon,
  Popover,
  Short,
  Stack,
  TipSlot,
  Tucked,
  Wide,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { ENGAGEMENT_LABEL } from '@/lib/engagement';
import { getCompanyLogos } from '@/modules/companies';
import {
  countFacets,
  DEFAULT_FILTERS,
  getMatchReadiness,
  listFilterFacts,
  listMatches,
  parseMatchFilters,
  setFilters,
  withoutFacet,
  type MatchFilters,
  type MatchListItem,
  type SetFilter,
} from '@/modules/matching';
import {
  ArrowKeys,
  ComparedJobs,
  DismissedJobs,
  jobStyles as styles,
  JobsToolbar,
  MatchActionsProvider,
  JobsUpdating,
  MatchesComputing,
  MatchRow,
  matchStyles,
  WidenButton,
} from '@/modules/matching/components';
import { filtersToQuery, formatDay } from '@/modules/matching/format';
import { listAppliedRoleIds, listTracker, type TrackerItem } from '@/modules/outreach';
import { hasTipAt } from '@/modules/guide';
import { JobsHead } from '@/modules/job-search/components';
import { getPicksChoice, getTodaysPicks } from '@/modules/picks';
import { MorningAsk } from '@/modules/picks/components';
import { getPitchIdsForRoles, isPitchDraftingOn } from '@/modules/pitch';
import { StartPitchButton } from '@/modules/pitch/components';
import { listPitchRoutes } from '@/modules/pitch-routes';
import {
  COMPANY_SIZE_BANDS,
  FUNDING_STAGES,
  getPreferences,
  hasOwnMinimum,
  INDUSTRIES,
} from '@/modules/profile';
import { INDIA_CITIES } from '@/modules/roles';
import { CloseJobs } from '../CloseJobs';
import { PaneLoading, pitchFlag } from './beside';
import { RoleDetail } from './RoleDetail';
import { widenAction } from './widen';
import { SetUpLink } from '../SetUpLink';

export const metadata: Metadata = { title: 'Jobs' };
export const dynamic = 'force-dynamic';

/** The question about the morning email comes after this many jobs: the jobs come first. */
const ASK_AFTER = 3;

/** "A, B and 2 more": both halves of the line are read in full on a phone too. */
const firstFew = (names: string[], most: number): string =>
  names.length <= most + 1
    ? names.join(', ')
    : `${names.slice(0, most).join(', ')} and ${names.length - most} more`;

export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const readiness = await getMatchReadiness(user.id);
  const waysIn = readiness.status === 'no_profile' ? null : <WaysIn />;

  if (readiness.status !== 'ready') {
    return (
      <Stack>
        <JobsHead current="for-you" actions={readiness.status === 'no_sync' ? null : waysIn} />
        <Card data-edge>
          {readiness.status === 'no_profile' ? (
            <EmptyState
              art="resume"
              title="Your profile isn't confirmed yet"
              tall
              action={<SetUpLink userId={user.id} />}
            >
              <Wide>
                Matches are worked out from a profile you have checked. Add your resume and confirm
                what we read from it.
              </Wide>
            </EmptyState>
          ) : readiness.status === 'no_preferences' ? (
            <EmptyState
              art="welcome"
              title="Say what you are looking for"
              tall
              action={
                <ButtonLink href="/preferences" variant="primary">
                  Set your preferences
                </ButtonLink>
              }
            >
              <Wide>
                Your profile is confirmed. Add the roles and places you would consider, and matches
                will be worked out from them.
              </Wide>
            </EmptyState>
          ) : readiness.status === 'no_sync' ? (
            <EmptyState
              art="jobs"
              title="No roles have been read yet"
              tall
              action={<div className={styles.offs}>{waysIn}</div>}
            >
              <Wide>
                Roles come from companies’ public job boards. None has been read so far. You can add
                a job you found yourself, or write to a company you like.
              </Wide>
            </EmptyState>
          ) : (
            <>
              <MatchesComputing />
              <EmptyState
                art="jobs"
                title="Working out your matches"
                tall
                action={
                  <ButtonLink href="/matches" variant="quiet">
                    Check again
                  </ButtonLink>
                }
              >
                <Wide>
                  Every open role is being compared with your profile and preferences. This usually
                  takes
                </Wide>
                <Short>Usually</Short> under a minute
                <Wide>, and this page looks again by itself</Wide>.
              </EmptyState>
            </>
          )}
        </Card>
      </Stack>
    );
  }

  const raw = await searchParams;
  const filters = parseMatchFilters(raw);
  const now = new Date();
  // A job with an application has its place on Applications. It is not offered here again; a
  // search still finds it, marked with how far it has got.
  const leaveOut = await listAppliedRoleIds(user.id);
  const [list, facts, wants, hasMinimum] = await Promise.all([
    listMatches(user.id, raw, { now, leaveOut }),
    listFilterFacts(user.id, filters, { leaveOut }),
    getPreferences(user.id),
    hasOwnMinimum(user.id),
  ]);
  const shown = { ...filters, page: list.page };
  const isOn = setFilters(facts, filters, now, ENGAGEMENT_LABEL);
  const isFiltered = isOn.length > 0 || filters.search !== '';
  // Nothing fits the filters: the best few without them, for the same words, in their place.
  const closest =
    list.items.length === 0 && isOn.length > 0
      ? (
          await listMatches(user.id, { view: filters.view, q: filters.search }, { now, leaveOut })
        ).items.slice(0, 3)
      : [];
  // Words that nothing in this list has: how many jobs of the other list have them.
  const elsewhere =
    list.items.length === 0 && isOn.length === 0 && filters.search && filters.view === 'fits'
      ? (await listMatches(user.id, { view: 'outside', q: filters.search }, { now })).total
      : 0;
  // This morning's picks, on the plain list only: a search or a filter asks for something else.
  const isPlain =
    filters.view === 'fits' && !isFiltered && filters.sort === 'best' && list.page === 1;
  const picksChoice = isPlain ? await getPicksChoice(user.id) : null;
  const picks = picksChoice?.isOn
    ? (await getTodaysPicks(user.id, { now })).map((p) => p.item)
    : [];
  const isPick = (item: MatchListItem) => picks.some((pick) => pick.roleId === item.roleId);
  // One question at a time: while a tip is about to open here, this one waits for another visit.
  // A phone shows no tips, so there it waits for nothing.
  const isAsked = picksChoice?.isAnswered === false;
  const isAfterTip = isAsked && (await hasTipAt(user, '/matches'));
  // They come first in the list they belong to, once.
  const jobs = [...picks, ...list.items.filter((item) => !isPick(item))];
  const items = [...jobs, ...closest];
  const pitchIds = await getPitchIdsForRoles(
    user.id,
    items.map((item) => item.roleId),
  );
  const stages =
    pitchIds.size > 0
      ? new Map((await listTracker(user.id)).items.map((item) => [item.pitchId, item]))
      : new Map<number, TrackerItem>();
  const routes = await listPitchRoutes(
    user.id,
    items.filter((item) => !pitchIds.has(item.roleId)).map((item) => item.roleId),
    { now },
  );
  const logos = await getCompanyLogos(items.map((item) => item.companyId));
  const canDraft = isPitchDraftingOn();
  const places = [...wants.locations, ...(wants.isOpenToRemote ? ['Remote'] : [])];

  // Two or more kept jobs are set side by side; what was put aside is only a line each.
  const isCompared = filters.view === 'saved' && list.items.length > 1;
  const hasPane = !isCompared && filters.view !== 'dismissed' && list.items.length > 0;
  // On a wide screen one job is open beside the list: the one picked, or else the first.
  const asked = Number(raw.role);
  const ordered =
    filters.view === 'outside' ? groupsOf(list.items).flatMap((group) => group.items) : jobs;
  const picked = hasPane
    ? (ordered.find((item) => item.roleId === asked) ?? ordered[0])?.roleId
    : undefined;
  const query = filtersToQuery(shown);
  const paneHref = (roleId: number) => `/matches${query}${query ? '&' : '?'}role=${roleId}`;

  const actionFor = (item: MatchListItem) =>
    pitchIds.has(item.roleId) ||
    (canDraft && item.isCompanyReviewed && item.state !== 'dismissed') ? (
      <StartPitchButton
        roleId={item.roleId}
        roleTitle={item.title}
        pitchId={pitchIds.get(item.roleId) ?? null}
        isApplied={Boolean(stages.get(pitchIds.get(item.roleId) ?? 0)?.team)}
        size="md"
      />
    ) : null;
  const row = (item: MatchListItem, isMissNamed = false) => (
    <MatchRow
      key={item.roleId}
      item={item}
      now={now}
      logo={logos.get(item.companyId)}
      flag={pitchFlag(stages.get(pitchIds.get(item.roleId) ?? 0))}
      isNew={isPick(item)}
      route={routes.get(item.roleId)}
      pane={hasPane ? { href: paneHref(item.roleId), isPicked: item.roleId === picked } : undefined}
      isMissNamed={isMissNamed}
      action={actionFor(item)}
    />
  );

  const wanted = (
    <span className={styles.wants}>
      <span>
        {firstFew(wants.roleTitles, 2) || 'Any role'} in {firstFew(places, 3) || 'India'}
      </span>
      <Link href="/preferences" className={matchStyles.change}>
        Change
      </Link>
      {hasMinimum ? null : (
        <Link href="/preferences#pay" className={matchStyles.change}>
          Add least pay
        </Link>
      )}
    </span>
  );

  return (
    <MatchActionsProvider>
      <Stack className={phone.sections}>
        <JobsHead
          current="for-you"
          subtitle={<span className={styles.wantsWide}>{wanted}</span>}
          actions={waysIn}
        />
        <JobsToolbar
          filters={filters}
          viewCounts={list.counts}
          counts={countFacets(facts, filters, now)}
          isOn={isOn}
          total={list.total}
          choices={{
            cities: INDIA_CITIES,
            fundingStages: FUNDING_STAGES,
            companySizes: COMPANY_SIZE_BANDS,
            industries: INDUSTRIES,
          }}
        />
        <div className={styles.split} data-pane={picked !== undefined || undefined}>
          <div className={styles.listSide}>
            {readiness.isUpdating ? <JobsUpdating /> : null}
            {list.items.length === 0 ? (
              <>
                {filters.view === 'fits' && !isFiltered && list.counts.outside > 0 ? (
                  <CloseJobs userId={user.id} now={now} isMain />
                ) : (
                  <Card data-edge>
                    <NothingToShow
                      filters={filters}
                      isOn={isOn}
                      isFiltered={isFiltered}
                      elsewhere={elsewhere}
                    />
                  </Card>
                )}
                {closest.length > 0 ? (
                  <section className={styles.closest} aria-label="The closest without filters">
                    <h2>Closest without the filters</h2>
                    <ol className={matchStyles.cards}>{closest.map((item) => row(item))}</ol>
                  </section>
                ) : null}
              </>
            ) : isCompared ? (
              <ComparedJobs items={list.items} now={now} logos={logos} actionFor={actionFor} />
            ) : filters.view === 'dismissed' ? (
              <DismissedJobs items={list.items} logos={logos} />
            ) : (
              <ArrowKeys className={styles.listSide}>
                <TipSlot id="job-score" />
                {filters.view === 'outside' ? (
                  <ByMiss
                    items={list.items}
                    row={row}
                    picked={picked}
                    isWhole={list.pageCount === 1}
                  />
                ) : (
                  <ol className={matchStyles.cards} aria-label={`Jobs: ${list.total}`}>
                    {jobs.slice(0, ASK_AFTER).map((item) => row(item))}
                    {isAsked ? (
                      <li className={isAfterTip ? phone.phone : undefined}>
                        <MorningAsk />
                      </li>
                    ) : null}
                    {jobs.slice(ASK_AFTER).map((item) => row(item))}
                  </ol>
                )}
              </ArrowKeys>
            )}
            {list.pageCount > 1 ? (
              <nav className={matchStyles.pager} aria-label="Pages">
                <span>
                  Page {list.page} of {list.pageCount} · {list.total.toLocaleString('en-IN')} roles
                </span>
                <div>
                  {list.page > 1 ? (
                    <ButtonLink
                      size="sm"
                      href={`/matches${filtersToQuery(shown, { page: list.page - 1 })}`}
                    >
                      Previous
                    </ButtonLink>
                  ) : null}
                  {list.page < list.pageCount ? (
                    <ButtonLink
                      size="sm"
                      href={`/matches${filtersToQuery(shown, { page: list.page + 1 })}`}
                    >
                      Next
                    </ButtonLink>
                  ) : null}
                </div>
              </nav>
            ) : null}
            {leaveOut.length > 0 && (filters.view === 'fits' || filters.view === 'outside') ? (
              <p className={`${styles.elsewhere} ${phone.wide}`}>
                Jobs you applied to are in <Link href="/tracker">Applications</Link>.
              </p>
            ) : null}
            <Link href="/preferences" className={styles.wantsPhone}>
              <Icon name="sliders" />
              <span>
                <b>Preferences</b>
                <span>
                  {firstFew(wants.roleTitles, 1) || 'Any role'} in {firstFew(places, 1) || 'India'}
                </span>
              </span>
              <Icon name="next" size="sm" />
            </Link>
            <div className={styles.foot}>
              <p className={phone.wide}>
                {readiness.lastSyncAt
                  ? `Job boards last read ${formatDay(readiness.lastSyncAt)}.`
                  : 'No company job board has been read yet.'}
              </p>
              <Popover label="How jobs are picked">
                {readiness.consideredCount.toLocaleString('en-IN')} open roles were compared with
                what you asked for. The fit score weighs the kind of role, skills, level, place, pay
                and company by fixed rules.
              </Popover>
            </div>
          </div>
          {picked === undefined ? null : (
            // The key: another job starts at its top.
            <aside
              key={picked}
              className={styles.pane}
              aria-label="The job"
              tabIndex={0}
              data-page-first
            >
              <Suspense fallback={<PaneLoading />}>
                <RoleDetail userId={user.id} roleId={picked} inPane />
              </Suspense>
            </aside>
          )}
        </div>
      </Stack>
    </MatchActionsProvider>
  );
}

/** Jobs that no board gave us: one they found themselves, or a company that posted none. */
function WaysIn() {
  return (
    <Tucked icon="plus" label="Add a job or write to a company">
      <ButtonLink href="/matches/add">
        <Icon name="plus" size="sm" />
        Add a job
      </ButtonLink>
      <ButtonLink href="/matches/write">
        <Icon name="edit" size="sm" />
        Write to a company
      </ButtonLink>
    </Tucked>
  );
}

type Miss = 'pay' | 'location' | 'title' | 'engagement' | 'other' | 'several';
const MISS_TITLE: Record<Miss, string> = {
  pay: 'Below your minimum pay',
  location: 'In other places',
  engagement: 'Another kind of work',
  title: 'Another kind of role',
  other: 'Another kind of company',
  several: 'Several things missed',
};

/** Jobs outside the preferences, by the one thing that kept each out: nearest first. */
function groupsOf(items: MatchListItem[]) {
  const missOf = ({ misses }: MatchListItem): Miss => {
    if (misses.length > 1) return 'several';
    const [miss] = misses;
    return miss === 'pay' || miss === 'location' || miss === 'title' || miss === 'engagement'
      ? miss
      : 'other';
  };
  return (Object.keys(MISS_TITLE) as Miss[]).flatMap((miss) => {
    const here = items.filter((item) => missOf(item) === miss);
    return here.length > 0 ? [{ miss, items: here }] : [];
  });
}

/** Each group on a line of its own, with what would bring its jobs in. The nearest is open. */
function ByMiss({
  items,
  row,
  picked,
  isWhole,
}: {
  items: MatchListItem[];
  row: (item: MatchListItem, isMissNamed: boolean) => ReactNode;
  /** The job open beside the list: its group is open too. */
  picked: number | undefined;
  /** All of them are here, so that a count is the whole count. */
  isWhole: boolean;
}) {
  return groupsOf(items).map((group, index) => (
    <section key={group.miss} className={styles.missed} aria-labelledby={`miss-${group.miss}`}>
      <details open={index === 0 || group.items.some((item) => item.roleId === picked)}>
        <summary>
          <Icon name="down" size="sm" />
          <h2 id={`miss-${group.miss}`}>
            {MISS_TITLE[group.miss]} {isWhole ? <span>{group.items.length}</span> : null}
          </h2>
        </summary>
        <ol className={matchStyles.cards}>
          {group.items.map((item) => row(item, group.miss !== 'several'))}
        </ol>
      </details>
      <div className={styles.include}>
        <Widen {...group} />
      </div>
    </section>
  ));
}

function Widen({ miss, items }: { miss: Miss; items: MatchListItem[] }) {
  if (miss === 'location') {
    const cities = [...new Set(items.flatMap((item) => item.cities))];
    if (cities.length > 0) {
      // One stands on the line of its group; the rest are a line under it.
      return cities
        .slice(0, 3)
        .map((city) => (
          <WidenButton
            key={city}
            label={`Add ${city}`}
            done={`${city} added to your places. Matches are being worked out again.`}
            widen={widenAction.bind(null, { city })}
          />
        ));
    }
    return (
      <WidenButton
        label="Add remote work"
        done="Remote work added. Matches are being worked out again."
        widen={widenAction.bind(null, { remote: true })}
      />
    );
  }
  if (miss === 'engagement') {
    const kinds = [...new Set(items.flatMap((item) => (item.engagement ? [item.engagement] : [])))];
    return kinds.map((engagement) => (
      <WidenButton
        key={engagement}
        label={`Add ${ENGAGEMENT_LABEL[engagement].toLowerCase()}`}
        done={`${ENGAGEMENT_LABEL[engagement]} added. Matches are being worked out again.`}
        widen={widenAction.bind(null, { engagement })}
      />
    ));
  }
  return (
    <ButtonLink size="sm" href="/preferences">
      Change
      <span className="visually-hidden">
        {miss === 'pay'
          ? ' your minimum'
          : miss === 'title'
            ? ' your roles'
            : ' what you asked for'}
      </span>
    </ButtonLink>
  );
}

/** How far their own pitch for a job has got, so that nobody pitches twice by mistake. */
const SEARCHED: Record<MatchFilters['view'], string> = {
  fits: 'that fit your preferences',
  outside: 'outside your preferences',
  saved: 'you saved',
  dismissed: 'you put aside',
};

function NothingToShow({
  filters,
  isOn,
  isFiltered,
  elsewhere,
}: {
  filters: MatchFilters;
  isOn: SetFilter[];
  isFiltered: boolean;
  /** Jobs outside the preferences that have the words searched for. */
  elsewhere: number;
}) {
  const { view } = filters;
  if (isFiltered && isOn.length === 0) {
    const search = `“${filters.search}”`;
    return (
      <EmptyState
        art="nothing"
        title={`No job for ${search}`}
        action={
          <div className={styles.offs}>
            {elsewhere > 0 ? (
              <ButtonLink
                href={`/matches${filtersToQuery({ ...DEFAULT_FILTERS, view: 'outside', search: filters.search })}`}
                variant="primary"
              >
                See {elsewhere.toLocaleString('en-IN')} outside your preferences
              </ButtonLink>
            ) : (
              <ButtonLink href="/matches/add">Add a job you found</ButtonLink>
            )}
            <ButtonLink
              href={`/matches${filtersToQuery({ ...DEFAULT_FILTERS, view })}`}
              variant="ghost"
            >
              Clear the search
            </ButtonLink>
          </div>
        }
      >
        {view === 'fits' && elsewhere === 0
          ? 'No open job has '
          : `None of the jobs ${SEARCHED[view]} has `}
        {/\s/.test(filters.search) ? 'all these words' : 'this word'} in its title or company.
      </EmptyState>
    );
  }
  if (isFiltered) {
    // Taking one off, where that alone brings something back.
    const offs = isOn.filter((each) => each.without > 0);
    return (
      <EmptyState
        art="nothing"
        title={
          filters.search
            ? `Nothing for “${filters.search}” with these filters`
            : 'Nothing fits these filters'
        }
        action={
          <div className={styles.offs}>
            {offs.map((each) => (
              <ButtonLink
                key={each.facet}
                href={`/matches${filtersToQuery(filters, withoutFacet(each.facet))}`}
                scroll={false}
              >
                Remove {each.label}: {each.without} {each.without === 1 ? 'job' : 'jobs'}
              </ButtonLink>
            ))}
            <ButtonLink
              href={`/matches${filtersToQuery({ ...DEFAULT_FILTERS, view, search: filters.search })}`}
              variant={offs.length > 0 ? 'ghost' : 'quiet'}
            >
              Clear filters
            </ButtonLink>
          </div>
        }
      />
    );
  }
  if (view === 'saved') {
    return (
      <EmptyState art="nothing" title="Nothing saved yet">
        <Wide>
          Save a role from your matches to keep it here. A job you add yourself is kept here too.
        </Wide>
      </EmptyState>
    );
  }
  if (view === 'dismissed') {
    return (
      <EmptyState art="nothing" title="Nothing here yet">
        <Wide>Roles you mark as not for you are kept here, and you can put them back.</Wide>
      </EmptyState>
    );
  }
  if (view === 'outside') {
    return (
      <EmptyState title="Nothing outside your preferences">
        <Wide>Every open role we compared fits the role, place and pay you asked for.</Wide>
      </EmptyState>
    );
  }
  return (
    <EmptyState
      art="jobs"
      title={
        <>
          No <Wide>open </Wide>role fits<Wide> your preferences right now</Wide>
        </>
      }
      action={
        <div className={styles.offs}>
          <ButtonLink href="/preferences" variant="primary">
            Edit preferences
          </ButtonLink>
          <ButtonLink href="/matches/add" variant="ghost">
            Add a job you found
          </ButtonLink>
        </div>
      }
    >
      <Wide>New roles are read from company job boards through the day. Check back later.</Wide>
    </EmptyState>
  );
}
