import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Stack,
} from '@/components/ui';
import { JobCard } from '@/components/job-card';
import { requirePageUser } from '@/lib/auth';
import { writeDay } from '@/lib/india-time';
import { getMatchReadiness } from '@/modules/matching';
import { MatchRow, matchStyles } from '@/modules/matching/components';
import { getCompanyLogos } from '@/modules/companies';
import { listNextSteps, type NextStep } from '@/modules/next-steps';
import {
  FUNNEL_LINE,
  listTracker,
  STAGE_LABEL,
  TRACKER_STAGES,
  type TrackerItem,
  type TrackerStage,
} from '@/modules/outreach';
import { outreachStyles as styles, StageTrack } from '@/modules/outreach/components';
import { formatDay, plural, STAGE_TONE } from '@/modules/outreach/format';
import { isPitchDraftingOn, listPitches, SELF_SENT_TEXT, type PitchStatus } from '@/modules/pitch';
import { StartPitchButton } from '@/modules/pitch/components';
import { freshMatches, ROLES_SHOWN } from '../fresh-matches';

export const metadata: Metadata = { title: 'Applications' };
export const dynamic = 'force-dynamic';

/** With a longer list than this, the list is the page. */
const FEW = 4;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const params = await searchParams;
  const now = new Date();
  const rawStage = one(params.stage);
  const rawCompany = one(params.company);
  const stage = (TRACKER_STAGES as readonly string[]).includes(rawStage ?? '')
    ? (rawStage as TrackerStage)
    : null;
  const companyId = rawCompany && /^[1-9]\d{0,9}$/.test(rawCompany) ? Number(rawCompany) : null;
  const [tracker, steps, pitches] = await Promise.all([
    listTracker(user.id, { stage, companyId }),
    listNextSteps(user.id),
    listPitches(user.id),
  ]);
  const readiness =
    tracker.total > 0 && tracker.total <= FEW && !stage && !companyId
      ? await getMatchReadiness(user.id)
      : null;
  const more = readiness?.status === 'ready' ? await freshMatches(user.id, now) : null;
  const logos = await getCompanyLogos(
    [...tracker.items, ...(more?.fresh.slice(0, ROLES_SHOWN) ?? [])].map((item) => item.companyId),
  );
  const statusOf = new Map(pitches.map((pitch) => [pitch.id, pitch.status]));
  // An application with something waiting comes first, the most pressing before the rest.
  const stepOf = (item: TrackerItem) => steps.findIndex((step) => step.pitchId === item.pitchId);
  const items = tracker.items
    .map((item) => ({ item, at: stepOf(item) }))
    .map(({ item, at }) => ({ item, step: steps[at] ?? null, order: at < 0 ? steps.length : at }))
    .sort((a, b) => a.order - b.order);
  const shownStages = [...FUNNEL_LINE, 'not_a_fit' as const, 'withdrawn' as const].filter(
    (item) => tracker.funnel[item] > 0 || item === stage,
  );
  const company = tracker.companies.find((item) => item.id === companyId);

  return (
    <Stack>
      <PageHeader
        title="Applications"
        subtitle={
          tracker.total > 0 ? 'Every job you pitched for, and what happens next.' : undefined
        }
        actions={
          <>
            <ButtonLink href="/progress">Your plan</ButtonLink>
            <ButtonLink href="/offers">Interviews and offers</ButtonLink>
            <ButtonLink href="/matches" className={styles.wideOnly}>
              Find a job
            </ButtonLink>
          </>
        }
      />
      <Card>
        {tracker.total === 0 ? (
          <EmptyState
            art="applications"
            icon="send"
            title="No applications yet"
            tall
            action={<ButtonLink href="/matches">See jobs that fit you</ButtonLink>}
          >
            Choose a job and start a pitch: an email, a one-page case study and a resume written for
            that role. You approve every word before it goes.
          </EmptyState>
        ) : (
          <>
            <nav className={styles.stageTabs} aria-label="Stage" data-testid="funnel">
              <Link href="/tracker" aria-current={stage === null ? 'page' : undefined}>
                All<span>{tracker.total.toLocaleString('en-IN')}</span>
              </Link>
              {shownStages.map((item) => (
                <Link
                  key={item}
                  href={`/tracker?stage=${item}`}
                  aria-current={stage === item ? 'page' : undefined}
                  data-testid={`funnel-${item}`}
                >
                  {STAGE_LABEL[item]}
                  <span>{tracker.funnel[item].toLocaleString('en-IN')}</span>
                </Link>
              ))}
            </nav>
            {company ? (
              <p className={styles.filterLine}>
                Only {company.name}. <Link href="/tracker">Show every company</Link>
              </p>
            ) : null}
            {items.length === 0 ? (
              <EmptyState
                title="Nothing here"
                action={
                  <ButtonLink href="/tracker">
                    Show all {plural(tracker.total, 'application')}
                  </ButtonLink>
                }
              >
                {stage
                  ? `Nothing is at “${STAGE_LABEL[stage]}” right now.`
                  : 'Try another company.'}
              </EmptyState>
            ) : (
              <ul className={styles.rows} aria-label="Applications">
                {items.map(({ item, step }) => (
                  <Row
                    key={item.pitchId}
                    item={item}
                    step={step}
                    status={statusOf.get(item.pitchId)}
                    now={now}
                    logo={logos.get(item.companyId)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </Card>
      {more && more.fresh.length > 0 ? (
        <Card data-testid="more-jobs">
          <CardHeader
            title="Pitch your next one"
            actions={
              <ButtonLink href="/matches" variant="ghost" size="sm">
                See all jobs
              </ButtonLink>
            }
          />
          <ol className={matchStyles.list} aria-label="More jobs that fit you">
            {more.fresh.slice(0, ROLES_SHOWN).map((item) => (
              <MatchRow
                key={item.roleId}
                item={item}
                now={now}
                logo={logos.get(item.companyId)}
                brief
                action={
                  isPitchDraftingOn() && item.isCompanyReviewed ? (
                    <StartPitchButton roleId={item.roleId} roleTitle={item.title} pitchId={null} />
                  ) : null
                }
              />
            ))}
          </ol>
        </Card>
      ) : null}
    </Stack>
  );
}

/** What is happening, when nothing waits for the candidate. */
function standing(item: TrackerItem, status: PitchStatus | undefined): string {
  if (status === 'drafting') return 'Your pitch is being written. It takes a minute or two.';
  if (item.selfSent && item.stage === 'sent') return 'Set the stage when you hear back.';
  if (item.stage === 'sent' && item.openFollowUps > 0) {
    return `Waiting for a reply. ${plural(item.openFollowUps, 'follow-up')} planned.`;
  }
  if (item.stage === 'sent') return 'Waiting for a reply.';
  return '';
}

function Row({
  item,
  step,
  status,
  now,
  logo,
}: {
  item: TrackerItem;
  logo: string | undefined;
  now: Date;
  step: NextStep | null;
  status: PitchStatus | undefined;
}) {
  const facts = [
    item.sentAt
      ? `Sent ${formatDay(item.sentAt)}`
      : item.appliedAt
        ? `Applied through Rolish ${formatDay(item.appliedAt)}`
        : item.selfSent
          ? `Sent by you, ${SELF_SENT_TEXT[item.selfSent.via]}, ${writeDay(item.selfSent.on)}`
          : `Updated ${formatDay(item.lastAt)}`,
    item.replyCount > 0 ? plural(item.replyCount, 'reply', 'replies') : null,
    item.viewCount > 0 ? plural(item.viewCount, 'page view') : null,
  ].filter(Boolean);
  const went = item.sentAt !== null || item.appliedAt !== null || item.selfSent !== null;
  const isOnTrack = ['sent', 'replied', 'interview', 'offer'].includes(item.stage);
  // The badge and the button already say what a draft waits for.
  const next = item.stage === 'drafted' && step ? null : (step?.title ?? standing(item, status));
  const followUp =
    item.nextFollowUpAt && item.nextFollowUpAt > now
      ? `Next follow-up: ${formatDay(item.nextFollowUpAt)}`
      : '';
  return (
    <JobCard
      look="row"
      data-testid="tracker-row"
      data-stage={item.stage}
      company={item.companyName}
      logo={logo}
      title={
        <Link href={went ? `/tracker/${item.pitchId}` : `/pitches/${item.pitchId}`}>
          {item.roleTitle}
        </Link>
      }
      detail={facts.join(' · ')}
      hasLongDetail={facts.length > 1 || item.appliedAt !== null || item.selfSent !== null}
      track={
        <>
          {/* A stage the track has no step for is named beside it. */}
          {isOnTrack ? (
            <span className={styles.stageNow} data-stage={STAGE_LABEL[item.stage]} aria-hidden />
          ) : (
            <Badge
              tone={
                item.stage === 'drafted' && status === 'drafting'
                  ? 'indigo'
                  : STAGE_TONE[item.stage]
              }
            >
              {item.stage === 'drafted' && status === 'drafting'
                ? 'Being written'
                : STAGE_LABEL[item.stage]}
            </Badge>
          )}
          <StageTrack stage={item.stage} replyCount={item.replyCount} />
          {next || followUp ? (
            <p className={styles.small}>{[next, followUp].filter(Boolean).join(' ')}</p>
          ) : null}
        </>
      }
      actions={
        step ? (
          <ButtonLink href={step.href} size="sm">
            {step.action}
            <span className="visually-hidden">: {item.roleTitle}</span>
          </ButtonLink>
        ) : undefined
      }
    />
  );
}
