import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Board,
  BoardCard,
  ButtonLink,
  Card,
  ChoiceChips,
  DeckRow,
  CompanyMark,
  EmptyState,
  Stack,
  Tucked,
  Wide,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { indiaDate, writeShortDay } from '@/lib/india-time';
import { shownName } from '@/lib/shown-name';
import { getCompanyLogos, type CompanyLogos } from '@/modules/companies';
import { getFunnelView, type FunnelView } from '@/modules/funnel';
import { FunnelGlance } from '@/modules/funnel/components';
import { getMatchReadiness } from '@/modules/matching';
import { JobsRail, MatchActionsProvider, MatchRow } from '@/modules/matching/components';
import { listOwnInterviews } from '@/modules/interviews';
import { AddOutsideInterview, HowItWent } from '@/modules/interviews/components';
import { listNextSteps, titleBeside } from '@/modules/next-steps';
import { StateWords } from '@/modules/next-steps/components';
import { listOwnOffers } from '@/modules/offers';
import { AddOutsideOffer } from '@/modules/offers/components';
import {
  FUNNEL_LINE,
  listCurrentApplications,
  listTracker,
  reachedStage,
  STAGE_LABEL,
  stageName,
  stageNames,
  TRACKER_STAGES,
  type TrackerItem,
  type TrackerStage,
} from '@/modules/outreach';
import { applicationKey } from '@/modules/outreach/application-choice';
import { AddApplication, MoveCard, StageTrack } from '@/modules/outreach/components';
import { plural } from '@/modules/outreach/format';
import { listPitches, SELF_SENT_NAME, type PitchStatus } from '@/modules/pitch';
import { isReadyForOwnAi } from '@/modules/pitch/format';
import { getConfirmedProfile } from '@/modules/profile';
import { findJobsWithManager } from '@/modules/saved-jobs';
import { ApplicationsHead, WeekGoal } from '../ApplicationsHead';
import { freshMatches, ROLES_SHOWN } from '../fresh-matches';
import styles from './tracker.module.css';
import { waitingOn, type Waiting } from './waiting';
import { SetUpLink } from '../SetUpLink';
import { groupAdded, type Added } from './added';
import { JoinAdded } from './JoinAdded';

export const metadata: Metadata = { title: 'Applications' };
export const dynamic = 'force-dynamic';

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const ON_BOARD = ['sent', 'replied', 'interview', 'offer'] as const;
/** With fewer than this there is room for what comes next: the week's plan, and jobs to pitch. */
const FEW = 4;
/** From here on a phone has the chips to choose a stage by. A shorter list is read whole. */
const MANY = 8;
const ENDED: readonly TrackerStage[] = ['closed', 'not_a_fit', 'withdrawn'];

interface Entry extends Waiting {
  item: TrackerItem;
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
  const [tracker, steps, pitches, interviews, offers, current, funnel] = await Promise.all([
    listTracker(user.id, { companyId }),
    listNextSteps(user.id),
    listPitches(user.id),
    listOwnInterviews(user.id),
    listOwnOffers(user.id),
    listCurrentApplications(user.id),
    getFunnelView(user.id, { now }),
  ]);
  const of = <T extends { pitchId: number | null }>(list: T[], pitchId: number) =>
    list.filter((each) => each.pitchId === pitchId);
  // Without a profile there are no jobs to choose from: the way starts one step before.
  const hasProfile = tracker.total > 0 || (await getConfirmedProfile(user.id)) !== null;
  const [logos, managed] = await Promise.all([
    getCompanyLogos(tracker.items.map((item) => item.companyId)),
    findJobsWithManager(
      user.id,
      tracker.items.filter(isElsewhere).map((item) => item.roleId),
    ),
  ]);
  // One that waits for the person's own AI is not being written: it is a step for them.
  const statusOf = new Map(
    pitches.map((pitch) => [pitch.id, isReadyForOwnAi(pitch) ? undefined : pitch.status]),
  );
  // An application with something waiting comes first, the most pressing before the rest.
  const all = tracker.items
    .map((item) => {
      const waiting = waitingOn(steps, item.pitchId);
      const { step, news } = waiting;
      const first = step ?? news;
      const entry: Entry = {
        item,
        ...waiting,
        stage: reachedStage(item.stage, {
          interviews: of(interviews, item.pitchId),
          offers: of(offers, item.pitchId),
        }),
        isBeingWritten: isDrafting(item, statusOf.get(item.pitchId)),
      };
      return { entry, order: first ? steps.indexOf(first) : steps.length };
    })
    // Then the furthest on, and of those at one stage the one that has waited longest.
    .sort(
      (a, b) =>
        a.order - b.order ||
        ON_BOARD.indexOf(b.entry.stage as never) - ON_BOARD.indexOf(a.entry.stage as never) ||
        a.entry.item.lastAt.getTime() - b.entry.item.lastAt.getTime(),
    )
    .map(({ entry }) => entry);
  // What belongs to no pitch: interviews and offers they added themselves, a row for each job.
  const added = companyId ? [] : groupAdded({ interviews, offers, steps, applications: current });
  // Counted and filtered by the stage each row shows, so a number is what it opens.
  const countAt = (at: TrackerStage) =>
    [...all, ...added].filter((entry) => entry.stage === at).length;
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
  const loose = stage ? added.filter((each) => each.stage === stage) : added;
  const company = tracker.companies.find((item) => item.id === companyId);
  const shownStages = [...FUNNEL_LINE, 'not_a_fit' as const, 'withdrawn' as const].filter(
    (item) => countAt(item) > 0 || item === stage,
  );
  // The first is what the badge in the navigation counts, and Home beside "See all".
  const rest = entries.filter((each) => !each.needsYou);
  const isHired = (each: (typeof entries)[number]) => each.item.team?.stage === 'hired';
  const groups = [
    {
      title: 'Needs you',
      isYours: true,
      loose: loose.filter((each) => each.step),
      entries: entries.filter((each) => each.needsYou),
    },
    { title: 'Hired', entries: rest.filter(isHired) },
    {
      title: 'In progress',
      loose: loose.filter((each) => !each.step),
      entries: rest.filter((each) => !ENDED.includes(each.stage) && !isHired(each)),
    },
    { title: 'Ended', entries: rest.filter((each) => ENDED.includes(each.stage)) },
  ].filter((group) => group.entries.length + (group.loose?.length ?? 0) > 0);

  const isNone = tracker.total === 0 && added.length === 0;
  return (
    <Stack className={phone.sections}>
      <ApplicationsHead
        current={isBoard ? 'board' : 'list'}
        aside={
          isBoard ? (
            <WeekGoal sent={funnel.weeks.at(-1)?.count ?? 0} goal={funnel.weeklyGoal} />
          ) : null
        }
        actions={
          <Tucked icon="plus" word="Add" label="Add an application, an interview or an offer">
            <AddApplication today={indiaDate(now)} />
            <AddOutsideInterview applications={current} />
            <AddOutsideOffer applications={current} />
          </Tucked>
        }
      />
      {isBoard || isNone ? null : (
        <DeckRow className={styles.bar}>
          <ChoiceChips
            className={styles.stages}
            label="Stage"
            data-testid="funnel"
            data-few={(stage === null && all.length + added.length < MANY) || undefined}
            current={stage ?? 'all'}
            options={[
              {
                value: 'all',
                label: 'All',
                href: '/tracker',
                count: all.length + added.length,
              },
              ...shownStages.map((item) => ({
                value: item,
                label: nameOf(item),
                href: `/tracker?stage=${item}`,
                count: countAt(item),
                testId: `funnel-${item}`,
              })),
            ]}
          />
          <WeekGoal sent={funnel.weeks.at(-1)?.count ?? 0} goal={funnel.weeklyGoal} />
        </DeckRow>
      )}
      {isNone ? (
        <Card data-edge>
          <EmptyState
            art="applications"
            icon="send"
            title="No applications yet"
            tall
            action={
              hasProfile ? (
                <>
                  <ButtonLink href="/matches" variant="primary">
                    See jobs that fit you
                  </ButtonLink>
                  <AddApplication today={indiaDate(now)} label="I applied somewhere already" />
                </>
              ) : (
                <SetUpLink userId={user.id} />
              )
            }
          >
            <Wide>Every job you pitch for is followed here, from draft to offer.</Wide>
          </EmptyState>
        </Card>
      ) : (
        <>
          {company ? (
            <p className={styles.only}>
              Only {shownName(company.name)}
              <ButtonLink href="/tracker" size="sm" variant="quiet">
                Show every company
              </ButtonLink>
            </p>
          ) : null}
          {isBoard ? (
            <Stages nameOf={nameOf} entries={entries} added={added} now={now} logos={logos} />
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
                      hasManager={managed.has(entry.item.roleId)}
                    />
                  ))}
                  {group.loose?.map((row, index) => (
                    <LooseRow
                      key={row.key}
                      row={row}
                      isFirst={group.isYours === true && group.entries.length === 0 && index === 0}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
      {tracker.total < FEW && !isBoard && !stage && !company ? (
        <WhatNext userId={user.id} now={now} funnel={funnel} />
      ) : null}
    </Stack>
  );
}

async function WhatNext({
  userId,
  now,
  funnel,
}: {
  userId: number;
  now: Date;
  funnel: FunnelView;
}) {
  const readiness = await getMatchReadiness(userId);
  const matches = readiness.status === 'ready' ? await freshMatches(userId, now) : null;
  const fresh = matches?.fresh.slice(0, ROLES_SHOWN) ?? [];
  const logos = await getCompanyLogos(fresh.map((item) => item.companyId));
  return (
    <>
      <FunnelGlance view={funnel} isWide />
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

const isDrafting = (item: TrackerItem, status: PitchStatus | undefined) =>
  item.stage === 'drafted' && status === 'drafting';

const hasGone = (item: TrackerItem) =>
  item.sentAt !== null || item.appliedAt !== null || item.selfSent !== null;
const hrefOf = (item: TrackerItem, stage: TrackerStage) =>
  hasGone(item) || (ON_BOARD as readonly string[]).includes(stage)
    ? `/tracker/${item.pitchId}`
    : `/pitches/${item.pitchId}`;

/** Applied on another site, and nothing was written for it here. */
const isElsewhere = (item: TrackerItem) => item.applied !== null && !item.hasPitch;

/** Whose stage the candidate says: not of one that only the hiring team here moves. */
const canMove = (item: TrackerItem) =>
  item.sentAt !== null || (item.selfSent !== null && item.appliedAt === null);

/** How long nothing has happened. */
function since(item: TrackerItem, now: Date): string {
  const days = Math.floor((now.getTime() - item.lastAt.getTime()) / 86_400_000);
  return days < 1 ? 'Today' : plural(days, 'day');
}
const shortDate = (at: Date, now: Date) => writeShortDay(indiaDate(at), now);

/** What is happening: the thing that waits for the candidate, or else what they wait for. */
function nowText({ item, step, stage, isBeingWritten }: Entry): string {
  if (step) return shownName(titleBeside(step.title, item.companyName));
  if (isBeingWritten) return 'It takes a minute or two.';
  if (stage === 'replied' && item.team?.stage === 'shortlisted') {
    return 'Nothing is needed from you now.';
  }
  if (stage !== 'sent') return '';
  return item.openFollowUps > 0
    ? `Waiting for a reply, ${plural(item.openFollowUps, 'follow-up')} planned`
    : 'Waiting for a reply';
}

/** The stages side by side, for how far each has got. What has not gone or has ended is in the list. */
function Stages({
  entries,
  added,
  nameOf,
  now,
  logos,
}: {
  entries: Entry[];
  added: Added[];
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
          const own = added.filter(({ stage }) => stage === key);
          return {
            key,
            title: nameOf(key),
            count: here.length + own.length,
            isYours: here.some(({ needsYou }) => needsYou) || own.some(({ step }) => step !== null),
            children: [
              ...here.map((entry) => {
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
                        {shownName(item.companyName)}
                        <span className="visually-hidden">, {item.roleTitle}</span>
                      </Link>
                    }
                    detail={item.isDirect ? `${item.roleTitle} · No posted job` : item.roleTitle}
                    menu={
                      canMove(item) ? (
                        <MoveCard
                          pitchId={item.pitchId}
                          about={`${item.roleTitle}, ${shownName(item.companyName)}`}
                          names={stageNames({ ...item, stage: key })}
                          current={key}
                          isSelfSent={item.selfSent !== null}
                          reached={item.team?.reached ?? null}
                        />
                      ) : null
                    }
                    foot={
                      <div className={styles.foot} data-yours={step ? '' : undefined}>
                        <span>{news && !step ? news.title : nowText(entry)}</span>
                        <small>{step?.when ?? since(item, now)}</small>
                        {step?.asksAbout ? (
                          <HowItWent
                            interviewId={step.asksAbout}
                            about={`${item.roleTitle}, ${shownName(item.companyName)}`}
                            hasApplication
                          />
                        ) : null}
                      </div>
                    }
                  />
                );
              }),
              ...own.map(({ step, ...row }) => (
                <BoardCard
                  key={row.key}
                  data-testid="board-added"
                  picture={<CompanyMark name={row.companyName} size="sm" />}
                  title={
                    <Link href={row.href}>
                      {shownName(row.companyName)}
                      <span className="visually-hidden">, {row.roleTitle}</span>
                    </Link>
                  }
                  detail={row.roleTitle}
                  foot={
                    <div className={styles.foot} data-yours={step ? '' : undefined}>
                      <span>
                        {step
                          ? shownName(titleBeside(step.title, row.companyName))
                          : 'Added by you'}
                      </span>
                      <small>{step?.when}</small>
                      {step?.asksAbout ? (
                        <HowItWent
                          interviewId={step.asksAbout}
                          about={`${row.roleTitle}, ${shownName(row.companyName)}`}
                          hasApplication={false}
                        />
                      ) : null}
                    </div>
                  }
                />
              )),
            ],
          };
        })}
      />
      {others.length > 0 ? (
        <p className={styles.only}>
          {others.join(' and ')}
          <ButtonLink href="/tracker" size="sm" variant="quiet">
            See them in the list
          </ButtonLink>
        </p>
      ) : null}
    </>
  );
}

/** A job they added an interview or an offer for, with no application here. */
function LooseRow({ row, isFirst }: { row: Added; isFirst: boolean }) {
  const { step, likely, companyName, roleTitle } = row;
  const isTwin = likely !== null && applicationKey(likely) === applicationKey(row);
  return (
    <li
      className={styles.row}
      data-testid="tracker-loose"
      data-asked={step?.asksAbout ? '' : undefined}
    >
      <CompanyMark name={companyName} size="lg" />
      <div className={styles.what}>
        <h3>
          <Link href={step?.href ?? row.href}>{roleTitle}</Link>
        </h3>
        <p>{shownName(companyName)}</p>
        <p className={phone.wide}>Added by you</p>
        {likely ? (
          <JoinAdded
            pitchId={likely.pitchId}
            interviewIds={row.interviewIds}
            offerIds={row.offerIds}
            application={isTwin ? null : likely.roleTitle}
          />
        ) : null}
      </div>
      <div className={styles.status}>
        <strong>
          {step ? shownName(titleBeside(step.title, companyName)) : STAGE_LABEL[row.stage]}
        </strong>
        {step?.when ? <p className={step.isUrgent ? styles.due : undefined}>{step.when}</p> : null}
      </div>
      {step?.asksAbout ? (
        <div className={styles.went}>
          <HowItWent
            interviewId={step.asksAbout}
            about={`${roleTitle}, ${shownName(companyName)}`}
            hasApplication={false}
          />
        </div>
      ) : (
        <ButtonLink
          href={step?.href ?? row.href}
          variant={isFirst ? 'primary' : 'outline'}
          className={styles.action}
        >
          {step?.action ?? 'See the details'}
          <span className="visually-hidden">
            : {roleTitle} · {shownName(companyName)}
          </span>
        </ButtonLink>
      )}
    </li>
  );
}

function Row({
  entry,
  now,
  logo,
  hasManager,
  isFirst,
}: {
  entry: Entry;
  now: Date;
  logo: string | undefined;
  /** Who hires for it is on the job already. */
  hasManager: boolean;
  /** The most pressing one: its button is the filled one. */
  isFirst: boolean;
}) {
  const { item, step, news, stage, isBeingWritten } = entry;
  // Applied on another site, with nothing written: what is left to do is done here.
  const isOpenElsewhere = isElsewhere(item) && stage === 'sent' && !step;
  const open = step?.asksAbout ? null : (step ?? news);
  const name = stageName({ ...item, stage });
  const facts = [
    item.sentAt
      ? `Sent ${shortDate(item.sentAt, now)}`
      : item.appliedAt
        ? `Rolish · ${shortDate(item.appliedAt, now)}`
        : item.selfSent && item.selfSent.via !== 'job_site'
          ? `${SELF_SENT_NAME[item.selfSent.via]} · ${writeShortDay(item.selfSent.on, now)}`
          : null,
    item.applied
      ? `${item.applied.site ?? 'Another site'} · ${writeShortDay(item.applied.on, now)}`
      : null,
    item.replyCount > 0 ? plural(item.replyCount, 'reply', 'replies') : null,
    item.viewCount > 0 ? plural(item.viewCount, 'page view') : null,
  ].filter(Boolean);
  const isOnTrack = (ON_BOARD as readonly string[]).includes(stage);
  // The day it went stands beside it, so what is said first is what it waits for, not "Sent".
  const waits = stage === 'sent' ? shownName(step?.title ?? 'Waiting for a reply') : null;
  const followUp =
    item.nextFollowUpAt && item.nextFollowUpAt > now
      ? `Next follow-up ${shortDate(item.nextFollowUpAt, now)}`
      : item.openFollowUps > 0
        ? `${plural(item.openFollowUps, 'follow-up')} planned`
        : null;
  const text = waits === null ? nowText(entry) : step ? null : followUp;
  const when = step?.when ?? null;
  return (
    <li
      className={styles.row}
      data-testid="tracker-row"
      data-stage={item.stage}
      data-asked={step?.asksAbout ? '' : undefined}
    >
      <CompanyMark name={item.companyName} size="lg" logo={logo} />
      <div className={styles.what}>
        <h3>
          <Link href={hrefOf(item, stage)}>{item.roleTitle}</Link>
        </h3>
        <p>
          {shownName(item.companyName)}
          {item.isDirect ? ' · No posted job' : ''}
        </p>
        {facts.length > 0 ? <p className={styles.sent}>{facts.join(' · ')}</p> : null}
      </div>
      <div
        className={styles.status}
        data-yours={(step ?? news) && text && stage !== 'drafted' ? '' : undefined}
      >
        {isOnTrack ? (
          <>
            <div className={styles.now}>
              {/* The name of a stage is said aloud by the track under it. */}
              <strong aria-hidden={waits === null || undefined}>{waits ?? name}</strong>
              {step ? null : <span data-testid="waited">{since(item, now)}</span>}
            </div>
            <div className={styles.meter}>
              <StageTrack stage={stage} replyCount={item.replyCount} team={item.team} />
            </div>
          </>
        ) : (
          <strong data-quiet={ENDED.includes(stage) || undefined}>
            {isBeingWritten ? 'Being written' : <StateWords text={step?.state ?? name} />}
          </strong>
        )}
        {isOpenElsewhere ? (
          <div className={styles.also}>
            <ButtonLink size="sm" variant="tonal" href={`/pitches/new?role=${item.roleId}`}>
              Write a case study
              <span className="visually-hidden">: {item.roleTitle}</span>
            </ButtonLink>
            {hasManager ? null : (
              <ButtonLink
                size="sm"
                variant="tonal"
                href={`/matches/${item.roleId}#known-people`}
                className={phone.wide}
              >
                Add the hiring manager
                <span className="visually-hidden">: {item.roleTitle}</span>
              </ButtonLink>
            )}
          </div>
        ) : text && stage !== 'drafted' ? (
          <p>{text}</p>
        ) : null}
        {when ? <p className={step?.isUrgent ? styles.due : undefined}>{when}</p> : null}
      </div>
      {step?.asksAbout ? (
        <div className={styles.went}>
          <HowItWent
            interviewId={step.asksAbout}
            about={`${item.roleTitle}, ${shownName(item.companyName)}`}
            hasApplication
          />
        </div>
      ) : open ? (
        <ButtonLink
          href={open.href}
          variant={isFirst ? 'primary' : 'outline'}
          className={styles.action}
        >
          {open.action}
          <span className="visually-hidden">: {item.roleTitle}</span>
        </ButtonLink>
      ) : isOnTrack && canMove(item) ? (
        <div className={styles.action} data-stage-pill>
          <MoveCard
            pitchId={item.pitchId}
            about={`${item.roleTitle}, ${shownName(item.companyName)}`}
            names={stageNames({ ...item, stage })}
            current={stage}
            isSelfSent={item.selfSent !== null}
            reached={item.team?.reached ?? null}
            word="Update stage"
          />
        </div>
      ) : null}
    </li>
  );
}
