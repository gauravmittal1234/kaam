import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Badge, ButtonLink, Card, EmptyState, PageHeader, Skeleton, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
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
import { listTracker, STAGE_LABEL, type TrackerStage } from '@/modules/outreach';
import { STAGE_TONE } from '@/modules/outreach/format';
import { getPitchIdsForRoles, isPitchDraftingOn } from '@/modules/pitch';
import { StartPitchButton } from '@/modules/pitch/components';
import { COMPANY_SIZE_BANDS, FUNDING_STAGES, getPreferences, INDUSTRIES } from '@/modules/profile';
import { INDIA_CITIES } from '@/modules/roles';
import { RoleDetail } from './RoleDetail';

export const metadata: Metadata = { title: 'Jobs' };
export const dynamic = 'force-dynamic';

const VIEW_LABEL: Record<MatchView, string> = {
  fits: 'For you',
  outside: 'Outside your preferences',
  saved: 'Saved',
  dismissed: 'Not for me',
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
              art="resume"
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
              art="welcome"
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
            <EmptyState art="jobs" title="No roles have been read yet" tall>
              Roles come from companies’ public job boards. None has been read so far, so there is
              nothing to match yet. Nothing is wrong with your profile.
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
  const stages =
    pitchIds.size > 0
      ? new Map((await listTracker(user.id)).items.map((item) => [item.pitchId, item.stage]))
      : new Map<number, TrackerStage>();
  const logos = await getCompanyLogos(list.items.map((item) => item.companyId));
  const canDraft = isPitchDraftingOn();
  const isFiltered = filtersToQuery({ ...shown, view: DEFAULT_FILTERS.view, page: 1 }) !== '';

  const wants = await getPreferences(user.id);
  const places = [...wants.locations, wants.isOpenToRemote ? 'Remote' : null].filter(Boolean);

  // On a wide screen one job is open beside the list: the one picked, or else the first.
  const asked = Number(raw.role);
  const picked = (list.items.find((item) => item.roleId === asked) ?? list.items[0])?.roleId;
  const query = filtersToQuery(shown);
  const paneHref = (roleId: number) => `/matches${query}${query ? '&' : '?'}role=${roleId}`;

  return (
    <MatchActionsProvider>
      <Stack>
        <PageHeader
          title="Jobs"
          subtitle={
            <>
              {readiness.consideredCount.toLocaleString('en-IN')} open roles compared with what you
              asked for: {wants.roleTitles.join(', ') || 'any role'} in{' '}
              {places.join(', ') || 'India'}.{' '}
              <Link href="/preferences" className={styles.change}>
                Change
              </Link>
            </>
          }
        />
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
            filters={filters}
            choices={{
              cities: INDIA_CITIES,
              fundingStages: FUNDING_STAGES,
              companySizes: COMPANY_SIZE_BANDS,
              industries: INDUSTRIES,
            }}
          />
        </Card>
        <div className={styles.split} data-pane={picked !== undefined || undefined}>
          <div className={styles.listSide}>
            {list.items.length > 0 ? (
              <ol
                className={styles.cards}
                aria-label={`${VIEW_LABEL[filters.view]}: ${list.total}`}
              >
                {list.items.map((item) => (
                  <MatchRow
                    key={item.roleId}
                    item={item}
                    now={now}
                    logo={logos.get(item.companyId)}
                    flag={pitchFlag(stages.get(pitchIds.get(item.roleId) ?? 0))}
                    pane={{
                      href: paneHref(item.roleId),
                      isPicked: item.roleId === picked,
                    }}
                    action={
                      pitchIds.has(item.roleId) ||
                      (canDraft && item.isCompanyReviewed && item.state !== 'dismissed') ? (
                        <StartPitchButton
                          roleId={item.roleId}
                          roleTitle={item.title}
                          pitchId={pitchIds.get(item.roleId) ?? null}
                          size="md"
                        />
                      ) : null
                    }
                  />
                ))}
              </ol>
            ) : (
              <Card>
                <NothingToShow view={filters.view} isFiltered={isFiltered} list={list} />
              </Card>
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
          </div>
          {picked === undefined ? null : (
            // The key: another job starts at its top.
            <aside key={picked} className={styles.pane} aria-label="The job" tabIndex={0}>
              <Suspense fallback={<PaneLoading />}>
                <RoleDetail userId={user.id} roleId={picked} inPane />
              </Suspense>
            </aside>
          )}
        </div>
        <p className={styles.small}>
          The fit score compares the kind of role, skills, level, place, pay and company by fixed
          rules.{' '}
          {readiness.lastSyncAt
            ? `Job boards last read ${formatDay(readiness.lastSyncAt)}.`
            : 'These are sample roles: no company job board has been read yet.'}
        </p>
      </Stack>
    </MatchActionsProvider>
  );
}

/** How far their own pitch for a job has got, so that nobody pitches twice by mistake. */
function pitchFlag(stage: TrackerStage | undefined) {
  if (!stage) return null;
  if (stage === 'drafted') return <Badge tone="indigo">Pitch started</Badge>;
  if (stage === 'approved') return <Badge tone="indigo">Pitch approved</Badge>;
  if (stage === 'sent') return <Badge tone="indigo">Pitch sent</Badge>;
  return <Badge tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</Badge>;
}

function PaneLoading() {
  return (
    <div className={styles.paneLoading} role="status">
      <span className="visually-hidden">Loading the job</span>
      <Skeleton />
    </div>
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
        art="nothing"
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
      <EmptyState art="nothing" title="Nothing saved yet">
        Save a role from your matches to keep it here.
      </EmptyState>
    );
  }
  if (view === 'dismissed') {
    return (
      <EmptyState art="nothing" title="Nothing here yet">
        Roles you mark as not for you are kept here, and you can put them back.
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
      art="jobs"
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
