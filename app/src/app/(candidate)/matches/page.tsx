import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Frame,
  PageHeader,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  DEFAULT_FILTERS,
  getMatchReadiness,
  listMatches,
  MATCH_VIEWS,
  parseMatchFilters,
  type MatchList,
  type MatchView,
} from '@/modules/matching';
import {
  MatchActionsProvider,
  MatchesComputing,
  MatchFiltersForm,
  MatchRow,
  matchStyles as styles,
} from '@/modules/matching/components';
import { filtersToQuery, formatDay } from '@/modules/matching/format';
import { getPitchIdsForRoles, isPitchDraftingOn } from '@/modules/pitch';
import { StartPitchButton } from '@/modules/pitch/components';
import { COMPANY_SIZE_BANDS, FUNDING_STAGES, getPreferences, INDUSTRIES } from '@/modules/profile';
import { INDIA_CITIES } from '@/modules/roles';

export const metadata: Metadata = { title: 'Jobs' };
export const dynamic = 'force-dynamic';

const VIEW_LABEL: Record<MatchView, string> = {
  fits: 'For you',
  outside: 'Outside your preferences',
  saved: 'Saved',
  dismissed: 'Dismissed',
};

export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const readiness = await getMatchReadiness(user.id);

  if (readiness.status !== 'ready') {
    return (
      <Stack>
        <PageHeader title="Jobs" />
        <Card>
          {readiness.status === 'no_profile' ? (
            <EmptyState
              title="Your profile isn't confirmed yet"
              tall
              action={
                <ButtonLink href="/onboarding" variant="primary">
                  Set up your profile
                </ButtonLink>
              }
            >
              Matches are worked out from a profile you have checked. Add your resume and confirm
              what we read from it.
            </EmptyState>
          ) : readiness.status === 'no_preferences' ? (
            <EmptyState
              title="Say what you are looking for"
              tall
              action={
                <ButtonLink href="/preferences" variant="primary">
                  Set your preferences
                </ButtonLink>
              }
            >
              Your profile is confirmed. Add the roles, places and pay you would consider, and
              matches will be worked out from them.
            </EmptyState>
          ) : readiness.status === 'no_sync' ? (
            <EmptyState title="No roles have been read yet" tall>
              Roles come from companies’ public job boards. None has been read so far, so there is
              nothing to match yet. Nothing is wrong with your profile.
            </EmptyState>
          ) : (
            <>
              <MatchesComputing />
              <EmptyState
                title="Working out your matches"
                tall
                action={
                  <ButtonLink href="/matches" variant="quiet">
                    Check again
                  </ButtonLink>
                }
              >
                Every open role is being compared with your profile and preferences. This usually
                takes under a minute, and this page looks again by itself.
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
  const list = await listMatches(user.id, raw, { now });
  const shown = { ...filters, page: list.page };
  const pitchIds = await getPitchIdsForRoles(
    user.id,
    list.items.map((item) => item.roleId),
  );
  const canDraft = isPitchDraftingOn();
  const isFiltered = filtersToQuery({ ...shown, view: DEFAULT_FILTERS.view, page: 1 }) !== '';

  const wants = await getPreferences(user.id);
  const places = [...wants.locations, wants.isOpenToRemote ? 'Remote' : null].filter(Boolean);

  return (
    <MatchActionsProvider>
      <Stack>
        <PageHeader
          title="Jobs"
          subtitle={`${readiness.consideredCount.toLocaleString('en-IN')} open roles compared with your profile`}
        />
        <Frame
          kind="rail"
          right={
            <>
              <Card>
                <CardHeader
                  title="What you asked for"
                  actions={
                    <ButtonLink href="/preferences" variant="ghost" size="sm">
                      Edit
                    </ButtonLink>
                  }
                />
                <CardBody>
                  <dl className={styles.wants}>
                    <div>
                      <dt>Roles</dt>
                      <dd>{wants.roleTitles.join(', ') || 'Any role'}</dd>
                    </div>
                    <div>
                      <dt>Places</dt>
                      <dd>{places.join(', ') || 'Anywhere in India'}</dd>
                    </div>
                  </dl>
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="About the fit score" />
                <CardBody>
                  <p className={styles.small}>
                    Fixed rules compare each role with your profile and preferences: the kind of
                    role, skills, level and place, and pay and company where they are known. Open a
                    role to see every reason.
                  </p>
                  <p className={styles.small}>
                    {readiness.lastSyncAt
                      ? `Job boards last read ${formatDay(readiness.lastSyncAt)}.`
                      : 'These are sample roles: no company job board has been read yet.'}
                  </p>
                </CardBody>
              </Card>
            </>
          }
        >
          <Card>
            <nav className={styles.views} aria-label="Which matches to show">
              {MATCH_VIEWS.map((view) => (
                <Link
                  key={view}
                  href={`/matches${filtersToQuery(shown, { view, page: 1 })}`}
                  aria-current={view === filters.view ? 'page' : undefined}
                >
                  {VIEW_LABEL[view]}
                  <span>{list.counts[view]}</span>
                </Link>
              ))}
            </nav>
            <MatchFiltersForm
              // A fresh form whenever the filters in the address change, so a cleared filter
              // is not still sitting in a drop-down.
              key={filtersToQuery(filters)}
              filters={filters}
              choices={{
                cities: INDIA_CITIES,
                fundingStages: FUNDING_STAGES,
                companySizes: COMPANY_SIZE_BANDS,
                industries: INDUSTRIES,
              }}
            />
            {list.items.length > 0 ? (
              <ol className={styles.list} aria-label={`${VIEW_LABEL[filters.view]}: ${list.total}`}>
                {list.items.map((item) => (
                  <MatchRow
                    key={item.roleId}
                    item={item}
                    now={now}
                    action={
                      pitchIds.has(item.roleId) ||
                      (canDraft && item.isCompanyReviewed && item.state !== 'dismissed') ? (
                        <StartPitchButton
                          roleId={item.roleId}
                          roleTitle={item.title}
                          pitchId={pitchIds.get(item.roleId) ?? null}
                        />
                      ) : null
                    }
                  />
                ))}
              </ol>
            ) : (
              <NothingToShow view={filters.view} isFiltered={isFiltered} list={list} />
            )}
            {list.pageCount > 1 ? (
              <nav className={styles.pager} aria-label="Pages">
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
          </Card>
        </Frame>
      </Stack>
    </MatchActionsProvider>
  );
}

function NothingToShow({
  view,
  isFiltered,
  list,
}: {
  view: MatchView;
  isFiltered: boolean;
  list: MatchList;
}) {
  const clearHref = view === DEFAULT_FILTERS.view ? '/matches' : `/matches?view=${view}`;
  if (isFiltered) {
    return (
      <EmptyState
        title="Nothing fits these filters"
        action={
          <ButtonLink href={clearHref} variant="quiet">
            Clear filters
          </ButtonLink>
        }
      >
        Try a wider search, or clear the filters to see everything in this list.
      </EmptyState>
    );
  }
  if (view === 'saved') {
    return (
      <EmptyState title="Nothing saved yet">
        Save a role from your matches to keep it here.
      </EmptyState>
    );
  }
  if (view === 'dismissed') {
    return (
      <EmptyState title="Nothing dismissed">
        Roles you dismiss are kept here, and you can put them back.
      </EmptyState>
    );
  }
  if (view === 'outside') {
    return (
      <EmptyState title="Nothing outside your preferences">
        Every open role we compared fits the role, place and pay you asked for.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      title="No open role fits your preferences right now"
      action={
        <ButtonLink href="/preferences" variant="quiet">
          Edit preferences
        </ButtonLink>
      }
    >
      {list.counts.outside > 0 ? (
        <>
          {list.counts.outside.toLocaleString('en-IN')} open roles miss something you asked for.
          They are not hidden: see them under{' '}
          <Link href="/matches?view=outside">Outside your preferences</Link>.
        </>
      ) : (
        'New roles are read from company job boards through the day. Check back later.'
      )}
    </EmptyState>
  );
}
