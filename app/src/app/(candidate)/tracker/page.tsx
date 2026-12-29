import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Badge,
  Board,
  BoardCard,
  ButtonLink,
  Card,
  CompanyMark,
  EmptyState,
  PageHeader,
  Segmented,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { writeDay } from '@/lib/india-time';
import { getCompanyLogos, type CompanyLogos } from '@/modules/companies';
import { getFunnelView } from '@/modules/funnel';
import { FunnelCard } from '@/modules/funnel/components';
import { getMatchReadiness } from '@/modules/matching';
import { JobsRail, MatchActionsProvider, MatchRow } from '@/modules/matching/components';
import { isNews, listNextSteps, type NextStep } from '@/modules/next-steps';
import {
  FUNNEL_LINE,
  listTracker,
  STAGE_LABEL,
  stageName,
  stageNames,
  TRACKER_STAGES,
  type TrackerItem,
  type TrackerStage,
} from '@/modules/outreach';
import { MoveCard, StageTrack } from '@/modules/outreach/components';
import { formatDay, plural } from '@/modules/outreach/format';
import { listPitches, SELF_SENT_TEXT, type PitchStatus } from '@/modules/pitch';
import { getConfirmedProfile } from '@/modules/profile';
import { freshMatches, ROLES_SHOWN } from '../fresh-matches';
import styles from './tracker.module.css';
import { SetUpLink } from '../SetUpLink';

export const metadata: Metadata = { title: 'Applications' };
export const dynamic = 'force-dynamic';

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const ON_BOARD = ['sent', 'replied', 'interview', 'offer'] as const;
/** With fewer than this there is room for what comes next: the week's plan, and jobs to pitch. */
const FEW = 4;
const ENDED: readonly TrackerStage[] = ['closed', 'not_a_fit', 'withdrawn'];

interface Entry {
  item: TrackerItem;
  step: NextStep | null;
  /** What a hiring team did that has not been seen yet. */
  news: NextStep | null;
  /** Further than the pitch says, when an interview or an offer shows that it is. */
  stage: TrackerStage;
  isBeingWritten: boolean;
}

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const params = await searchParams;
  const now = new Date();
  const isBoard = one(params.view) === 'board';
  const rawStage = one(params.stage);
  const rawCompany = one(params.company);
  const stage =
    !isBoard && (TRACKER_STAGES as readonly string[]).includes(rawStage ?? '')
      ? (rawStage as TrackerStage)
      : null;
  const companyId = rawCompany && /^[1-9]\d{0,9}$/.test(rawCompany) ? Number(rawCompany) : null;
  const [tracker, steps, pitches] = await Promise.all([
    listTracker(user.id, { companyId }),
    listNextSteps(user.id),
    listPitches(user.id),
  ]);
  // Without a profile there are no jobs to choose from: the way starts one step before.
  const hasProfile = tracker.total > 0 || (await getConfirmedProfile(user.id)) !== null;
  const logos = await getCompanyLogos(tracker.items.map((item) => item.companyId));
  const statusOf = new Map(pitches.map((pitch) => [pitch.id, pitch.status]));
  // An application with something waiting comes first, the most pressing before the rest.
  const all = tracker.items
    .map((item) => {
      const mine = steps.filter((step) => step.pitchId === item.pitchId);
      const step = mine.find((each) => !isNews(each)) ?? null;
      const news = mine.find(isNews) ?? null;
      const first = step ?? news;
      const entry: Entry = {
        item,
        step,
        news,
        stage: stageOf(item, step),
        isBeingWritten: isDrafting(item, statusOf.get(item.pitchId)),
      };
      return { entry, order: first ? steps.indexOf(first) : steps.length };
    })
    .sort((a, b) => a.order - b.order)
    .map(({ entry }) => entry);
  // Counted and filtered by the stage each row shows, so a number is what it opens.
  const countAt = (at: TrackerStage) => all.filter((entry) => entry.stage === at).length;
  // By the one word its rows use, when they all use the same one.
  const nameOf = (at: TrackerStage) => {
    const names = new Set(
      all
        .filter((entry) => entry.stage === at)
        .map((entry) => stageName({ ...entry.item, stage: at })),
    );
    return names.size === 1 ? ([...names][0] as string) : STAGE_LABEL[at];
  };
  const entries = stage ? all.filter((entry) => entry.stage === stage) : all;
  // What waits but belongs to no pitch: an interview or an offer they added themselves.
  const added = steps.filter((step) => step.section === 'applications' && step.pitchId === null);
  const loose = stage || companyId || isBoard ? [] : added;
  const company = tracker.companies.find((item) => item.id === companyId);
  const shownStages = [...FUNNEL_LINE, 'not_a_fit' as const, 'withdrawn' as const].filter(
    (item) => countAt(item) > 0 || item === stage,
  );
  // The first two together are what the badge in the navigation counts.
  const rest = entries.filter((each) => !each.step && !each.news);
  const isHired = (each: (typeof entries)[number]) => each.item.team?.stage === 'hired';
  const groups = [
    { title: 'Needs you', isYours: true, loose, entries: entries.filter((each) => each.step) },
    {
      title: 'New for you',
      isYours: true,
      entries: entries.filter((each) => !each.step && each.news),
    },
    { title: 'Hired', entries: rest.filter(isHired) },
    {
      title: 'In progress',
      entries: rest.filter((each) => !ENDED.includes(each.stage) && !isHired(each)),
    },
    { title: 'Ended', entries: rest.filter((each) => ENDED.includes(each.stage)) },
  ].filter((group) => group.entries.length + (group.loose?.length ?? 0) > 0);

  return (
    <Stack>
      <PageHeader
        title="Applications"
        actions={
          <>
            <ButtonLink href="/progress">Your plan</ButtonLink>
            <ButtonLink href="/offers">Interviews and offers</ButtonLink>
          </>
        }
      />
      {tracker.total === 0 && loose.length === 0 ? (
        <Card>
          <EmptyState
            art="applications"
            icon="send"
            title="No applications yet"
            tall
            action={
              hasProfile ? (
                <ButtonLink href="/matches" variant="primary">
                  See jobs that fit you
                </ButtonLink>
              ) : (
                <SetUpLink userId={user.id} />
              )
            }
          >
            Every job you pitch for is followed here, from draft to offer.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className={styles.bar}>
            <Segmented
              label="How to show them"
              current={isBoard ? 'board' : 'list'}
              options={[
                { value: 'list', label: 'List', href: '/tracker' },
                { value: 'board', label: 'Board', href: '/tracker?view=board' },
              ]}
            />
            {isBoard ? null : (
              <nav className={styles.stages} aria-label="Stage" data-testid="funnel">
                <Link href="/tracker" aria-current={stage === null ? 'page' : undefined}>
                  All <b>{(all.length + (companyId ? 0 : added.length)).toLocaleString('en-IN')}</b>
                </Link>
                {shownStages.map((item) => (
                  <Link
                    key={item}
                    href={`/tracker?stage=${item}`}
                    aria-current={stage === item ? 'page' : undefined}
                    data-testid={`funnel-${item}`}
                  >
                    {nameOf(item)} <b>{countAt(item).toLocaleString('en-IN')}</b>
                  </Link>
                ))}
              </nav>
            )}
          </div>
          {company ? (
            <p className={styles.only}>
              Only {company.name}. <Link href="/tracker">Show every company</Link>
            </p>
          ) : null}
          {isBoard ? (
            <Stages nameOf={nameOf} entries={entries} now={now} logos={logos} />
          ) : groups.length === 0 ? (
            <Card>
              <EmptyState
                title="Nothing here"
                action={
                  <ButtonLink href="/tracker">
                    Show all {plural(tracker.total, 'application')}
                  </ButtonLink>
                }
              >
                {stage ? `Nothing is at “${nameOf(stage)}” right now.` : 'Try another company.'}
              </EmptyState>
            </Card>
          ) : (
            groups.map((group, place) => (
              <section key={group.title} aria-label={group.title} className={styles.group}>
                <h2 data-yours={group.isYours}>
                  {group.title}{' '}
                  <span>
                    {(group.entries.length + (group.loose?.length ?? 0)).toLocaleString('en-IN')}
                  </span>
                </h2>
                <ul>
                  {group.entries.map((entry, index) => (
                    <Row
                      isFirst={group.isYours === true && place === 0 && index === 0}
                      key={entry.item.pitchId}
                      entry={entry}
                      now={now}
                      logo={logos.get(entry.item.companyId)}
                    />
                  ))}
                  {group.loose?.map((step, index) => (
                    <LooseRow
                      key={step.key}
                      step={step}
                      isFirst={group.entries.length === 0 && index === 0}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
      {tracker.total < FEW && !isBoard && !stage && !company ? (
        <WhatNext userId={user.id} now={now} isNew={tracker.total === 0} />
      ) : null}
    </Stack>
  );
}

async function WhatNext({ userId, now, isNew }: { userId: number; now: Date; isNew: boolean }) {
  const [funnel, readiness] = await Promise.all([
    getFunnelView(userId, { now }),
    getMatchReadiness(userId),
  ]);
  const matches = readiness.status === 'ready' ? await freshMatches(userId, now) : null;
  const fresh = matches?.fresh.slice(0, ROLES_SHOWN) ?? [];
  const logos = await getCompanyLogos(fresh.map((item) => item.companyId));
  return (
    <>
      {isNew ? null : <FunnelCard view={funnel} />}
      {fresh.length > 0 ? (
        <MatchActionsProvider>
          <JobsRail
            title="Pitch for these next"
            label="Jobs to pitch for next"
            link={
              <ButtonLink href="/matches" variant="ghost">
                See all jobs
              </ButtonLink>
            }
          >
            {fresh.map((item) => (
              <MatchRow
                key={item.roleId}
                item={item}
                now={now}
                logo={logos.get(item.companyId)}
                route={matches?.routes.get(item.roleId)}
                isNew={matches?.picked.has(item.roleId)}
              />
            ))}
          </JobsRail>
        </MatchActionsProvider>
      ) : null}
    </>
  );
}

function stageOf(item: TrackerItem, step: NextStep | null): TrackerStage {
  if (ENDED.includes(item.stage) || item.stage === 'offer') return item.stage;
  if (step?.key.startsWith('offer-')) return 'offer';
  return /^(interview|times)-/.test(step?.key ?? '') ? 'interview' : item.stage;
}

const isDrafting = (item: TrackerItem, status: PitchStatus | undefined) =>
  item.stage === 'drafted' && status === 'drafting';

const hasGone = (item: TrackerItem) =>
  item.sentAt !== null || item.appliedAt !== null || item.selfSent !== null;
const hrefOf = (item: TrackerItem, stage: TrackerStage) =>
  hasGone(item) || (ON_BOARD as readonly string[]).includes(stage)
    ? `/tracker/${item.pitchId}`
    : `/pitches/${item.pitchId}`;

/** Whose stage the candidate says: not of one that only the hiring team here moves. */
const canMove = (item: TrackerItem) =>
  item.sentAt !== null || (item.selfSent !== null && item.appliedAt === null);

/** How long nothing has happened, once that is worth saying. */
function quiet(item: TrackerItem, now: Date): string | null {
  const days = Math.floor((now.getTime() - item.lastAt.getTime()) / 86_400_000);
  return days < 1 ? null : `${plural(days, 'day')} quiet`;
}

/** What is happening: the thing that waits for the candidate, or else what they wait for. */
function nowText({ item, step, stage, isBeingWritten }: Entry): string {
  if (step) return step.title;
  if (isBeingWritten) return 'It takes a minute or two.';
  if (item.selfSent && stage === 'sent') return 'Set the stage when you hear back.';
  if (stage === 'replied' && item.team?.stage === 'shortlisted') {
    return 'Nothing is needed from you now.';
  }
  if (stage !== 'sent') return '';
  return item.openFollowUps > 0
    ? `Waiting for a reply. ${plural(item.openFollowUps, 'follow-up')} planned.`
    : 'Waiting for a reply.';
}

/** The stages side by side, for how far each has got. What has not gone or has ended is in the list. */
function Stages({
  entries,
  nameOf,
  now,
  logos,
}: {
  entries: Entry[];
  nameOf: (stage: TrackerStage) => string;
  now: Date;
  logos: CompanyLogos;
}) {
  const notSent = entries.filter(({ stage }) => stage === 'drafted' || stage === 'approved').length;
  const ended = entries.filter(({ stage }) => ENDED.includes(stage)).length;
  const others = [
    notSent > 0 ? `${notSent.toLocaleString('en-IN')} not sent yet` : null,
    ended > 0 ? `${ended.toLocaleString('en-IN')} ended` : null,
  ].filter(Boolean);
  return (
    <>
      <Board
        label="Applications by stage"
        empty="None yet"
        columns={ON_BOARD.map((key) => {
          const here = entries.filter(({ stage }) => stage === key);
          return {
            key,
            title: nameOf(key),
            count: here.length,
            isYours: here.some(({ step }) => step !== null),
            children: here.map((entry) => {
              const { item, step, news } = entry;
              return (
                <BoardCard
                  key={item.pitchId}
                  data-testid="board-application"
                  picture={
                    <CompanyMark
                      name={item.companyName}
                      size="sm"
                      logo={logos.get(item.companyId)}
                    />
                  }
                  title={
                    <Link href={hrefOf(item, key)}>
                      {item.companyName}
                      <span className="visually-hidden">, {item.roleTitle}</span>
                    </Link>
                  }
                  detail={item.isDirect ? `${item.roleTitle} · No posted job` : item.roleTitle}
                  menu={
                    canMove(item) ? (
                      <MoveCard
                        pitchId={item.pitchId}
                        about={`${item.roleTitle}, ${item.companyName}`}
                        names={stageNames({ ...item, stage: key })}
                        current={key}
                        isSelfSent={item.selfSent !== null}
                        reached={item.team?.reached ?? null}
                      />
                    ) : null
                  }
                  foot={
                    <div className={styles.foot} data-yours={step ? '' : undefined}>
                      <span>{step ? step.title : news ? news.title : nowText(entry)}</span>
                      <small>{step?.when ?? quiet(item, now) ?? formatDay(item.lastAt)}</small>
                    </div>
                  }
                />
              );
            }),
          };
        })}
      />
      {others.length > 0 ? (
        <p className={styles.only}>
          {others.join(' and ')}: <Link href="/tracker">see them in the list</Link>
        </p>
      ) : null}
    </>
  );
}

/** An interview or an offer from elsewhere that waits: it has no pitch, so no stage. */
function LooseRow({ step, isFirst }: { step: NextStep; isFirst: boolean }) {
  const [role, ...rest] = step.about.split(' · ');
  const company = rest.join(' · ');
  return (
    <li className={styles.row} data-testid="tracker-loose">
      <CompanyMark name={company || step.about} size="lg" />
      <div className={styles.what}>
        <h3>
          <Link href={step.href}>{role}</Link>
        </h3>
        {company ? <p>{company}</p> : null}
        <p>Added by you</p>
      </div>
      <div className={styles.status}>
        <strong>{step.title}</strong>
        {step.when ? (
          step.isUrgent ? (
            <Badge tone="amber">{step.when}</Badge>
          ) : (
            <p>{step.when}</p>
          )
        ) : null}
      </div>
      <ButtonLink
        href={step.href}
        variant={isFirst ? 'primary' : 'outline'}
        className={styles.action}
      >
        {step.action}
        <span className="visually-hidden">: {step.about}</span>
      </ButtonLink>
    </li>
  );
}

function Row({
  entry,
  now,
  logo,
  isFirst,
}: {
  entry: Entry;
  now: Date;
  logo: string | undefined;
  /** The most pressing one: its button is the filled one. */
  isFirst: boolean;
}) {
  const { item, step, news, stage, isBeingWritten } = entry;
  const open = step ?? news;
  const name = stageName({ ...item, stage });
  const facts = [
    item.sentAt
      ? `Sent ${formatDay(item.sentAt)}`
      : item.appliedAt
        ? `Applied through Rolish ${formatDay(item.appliedAt)}`
        : item.selfSent
          ? `Sent by you, ${SELF_SENT_TEXT[item.selfSent.via]}, ${writeDay(item.selfSent.on)}`
          : null,
    item.replyCount > 0 ? plural(item.replyCount, 'reply', 'replies') : null,
    item.viewCount > 0 ? plural(item.viewCount, 'page view') : null,
  ].filter(Boolean);
  const isOnTrack = (ON_BOARD as readonly string[]).includes(stage);
  // The day it went stands beside it, so what is said first is what it waits for, not "Sent".
  const waits = stage === 'sent' ? (step?.title ?? 'Waiting for a reply') : null;
  const text =
    waits === null
      ? nowText(entry)
      : step
        ? null
        : item.selfSent
          ? 'Set the stage when you hear back.'
          : item.openFollowUps > 0
            ? `${plural(item.openFollowUps, 'follow-up')} planned`
            : null;
  const followUp =
    item.nextFollowUpAt && item.nextFollowUpAt > now
      ? `Next follow-up: ${formatDay(item.nextFollowUpAt)}`
      : null;
  const when = step?.when ?? followUp ?? (isOnTrack ? quiet(item, now) : null);
  return (
    <li className={styles.row} data-testid="tracker-row" data-stage={item.stage}>
      <CompanyMark name={item.companyName} size="lg" logo={logo} />
      <div className={styles.what}>
        <h3>
          <Link href={hrefOf(item, stage)}>{item.roleTitle}</Link>
        </h3>
        <p>
          {item.companyName}
          {item.isDirect ? ' · No posted job' : ''}
        </p>
        {facts.length > 0 ? <p>{facts.join(' · ')}</p> : null}
      </div>
      <div className={styles.status}>
        {isOnTrack ? (
          <>
            {/* The name of a stage is said aloud by the track under it. */}
            <strong aria-hidden={waits === null || undefined}>{waits ?? name}</strong>
            <div className={styles.meter}>
              <StageTrack stage={stage} replyCount={item.replyCount} team={item.team} />
            </div>
          </>
        ) : (
          <strong data-quiet={ENDED.includes(stage) || undefined}>
            {isBeingWritten ? 'Being written' : (step?.state ?? name)}
          </strong>
        )}
        {text && stage !== 'drafted' ? <p>{text}</p> : null}
        {when ? step?.isUrgent ? <Badge tone="amber">{when}</Badge> : <p>{when}</p> : null}
      </div>
      {open ? (
        <ButtonLink
          href={open.href}
          variant={isFirst ? 'primary' : 'outline'}
          className={styles.action}
        >
          {open.action}
          <span className="visually-hidden">: {item.roleTitle}</span>
        </ButtonLink>
      ) : null}
    </li>
  );
}
