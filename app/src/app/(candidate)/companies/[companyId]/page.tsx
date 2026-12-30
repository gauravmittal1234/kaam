import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import {
  Badge,
  BackLink,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  ExampleTag,
  Icon,
  Money,
  Popover,
  Stack,
  StatusPage,
  Tucked,
  Fold,
  Wide,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { Fit } from '@/components/job-card';
import { requirePageUser } from '@/lib/auth';
import { workNote } from '@/lib/engagement';
import { shownName } from '@/lib/shown-name';
import {
  datesText,
  getShownRate,
  GRACE_DAYS,
  HOW_IT_IS_COUNTED,
  PEOPLE_NEEDED,
  rateText,
} from '@/modules/answers';
import { getCompanyLogos, type CompanyRecord, type Fact } from '@/modules/companies';
import {
  byTeam,
  fitOf,
  getCompanyPage,
  paySeen,
  skillsAsked,
  type CompanyPage,
  type PaySeen,
  type Team,
} from '@/modules/company-pages';
import { SawFollowed } from '@/modules/company-pages/components/SawFollowed';
import { WeekColumns } from '@/modules/company-pages/components/WeekColumns';
import { listOwnInterviews } from '@/modules/interviews';
import { getViewer, placeOf, type CatalogueJob } from '@/modules/job-search';
import { FollowButton, type OwnVerdict } from '@/modules/job-search/components';
import { NO_FILTERS, toQuery } from '@/modules/job-search/filters';
import { readSkills, scoreNow, topReasons } from '@/modules/matching';
import { MatchActionsProvider } from '@/modules/matching/components';
import { formatDay, postedWhen } from '@/modules/matching/format';
import { linkTo, listConnectionsAtCompany, placesOf } from '@/modules/network';
import { AddPerson, KnownPeopleCard } from '@/modules/network/components';
import { listTracker, stageName, type TrackerItem } from '@/modules/outreach';
import { STAGE_TONE } from '@/modules/outreach/format';
import { getPitchIdsForRoles, isPitchDraftingOn } from '@/modules/pitch';
import { getConfirmedProfile } from '@/modules/profile';
import { pitchFlag } from '../../matches/beside';
import styles from './company.module.css';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ companyId: string }> };

/** Jobs shown of one team before the rest is a press away. */
const TEAM_SHOWN = 5;
const TEAMS_OPEN = 3;
const PAY_SHOWN = 7;
const SKILLS_SHOWN = 10;
const many = (count: number, one: string, more = `${one}s`) =>
  `${count.toLocaleString('en-IN')} ${count === 1 ? one : more}`;
const day = (at: number | Date) => formatDay(new Date(at));

async function idFrom(params: Props['params']): Promise<number> {
  const { companyId } = await params;
  return /^[1-9]\d{0,8}$/.test(companyId) ? Number(companyId) : 0;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requirePageUser('candidate');
  const page = await getCompanyPage(await idFrom(params));
  return { title: page ? page.company.name : 'Company not found' };
}

export default async function CompanyPageRoute({ params }: Props) {
  const user = await requirePageUser('candidate');
  const now = new Date();
  const page = await getCompanyPage(await idFrom(params), { now });
  if (!page) {
    return (
      <StatusPage
        title="This company has no page"
        art="lost"
        action={
          <ButtonLink href="/companies" variant="primary">
            See all companies
          </ButtonLink>
        }
      >
        A company gets one once Rolish has looked at it.
      </StatusPage>
    );
  }
  const { company, near, elsewhere } = page;
  const [viewer, logos, rate, known, profile, tracker, interviews] = await Promise.all([
    getViewer(user.id),
    getCompanyLogos([company.id]),
    getShownRate(company.id),
    listConnectionsAtCompany(user.id, company.id),
    getConfirmedProfile(user.id),
    listTracker(user.id),
    listOwnInterviews(user.id, { now }),
  ]);
  const logo = logos.get(company.id);
  const teams = byTeam(near, (job) => fitOf(viewer, job));
  const fits = near.filter((job) => fitOf(viewer, job) !== null);
  const shownIds = teams.flatMap((team) => team.jobs.slice(0, TEAM_SHOWN)).map((job) => job.id);
  const [verdicts, pitches] = await Promise.all([
    scoreNow(user.id, shownIds),
    getPitchIdsForRoles(user.id, shownIds),
  ]);
  const mine = tracker.items.filter((item) => item.companyId === company.id);
  const meetings = interviews.filter((each) => each.companyId === company.id);
  const byPitch = new Map(mine.map((item) => [item.pitchId, item]));
  const pay = paySeen([...near, ...elsewhere]);
  // Without a confirmed profile nothing was held against it: not known is not the same as none.
  const isScored = profile !== null && (near.length === 0 || verdicts.size > 0);
  const isFollowed = viewer.followed.has(company.id);
  const places = placesOf(profile);
  const link = linkTo(company.name, places);
  const best = teams.flatMap((team) => team.jobs).find((job) => fitOf(viewer, job) !== null);

  const verdictOf = (job: CatalogueJob): OwnVerdict | null => {
    const worked = verdicts.get(job.id);
    return worked ? { state: 'new', ...worked, ...viewer.scores.get(job.id) } : null;
  };
  const row = (job: CatalogueJob) => {
    const verdict = verdictOf(job);
    const flag = pitchFlag(byPitch.get(pitches.get(job.id) ?? 0));
    const [first] = verdict ? topReasons(verdict.reasons, verdict.isOutside) : [];
    // Another kind of work is seen from the title.
    const why = first?.dimension === 'title' ? null : first;
    return (
      <li key={job.id} className={styles.job} data-testid="company-job">
        <h4>
          <Link href={`/matches/${job.id}`}>{job.title}</Link>
        </h4>
        <b data-none={!job.pay || undefined}>
          {job.pay ? <Money {...job.pay} /> : 'Pay not stated'}
        </b>
        <p>
          {[
            placeOf(job),
            workNote(job),
            postedWhen(job.postedAt === null ? null : new Date(job.postedAt), now),
          ]
            .filter(Boolean)
            .join(' · ')}
          {why ? (
            <Wide>
              <br />
              <small>{why.text}</small>
            </Wide>
          ) : null}
        </p>
        <div>
          {flag ??
            (verdict && !verdict.isOutside ? <Fit score={verdict.score} isThin={false} /> : null)}
        </div>
      </li>
    );
  };
  const canWrite = isPitchDraftingOn() && profile !== null;

  return (
    <MatchActionsProvider>
      {isFollowed ? <SawFollowed companyId={company.id} /> : null}
      <Stack className={phone.sections}>
        <BackLink href="/companies" label="Companies" />
        <header className={styles.hero} data-edge>
          <div className={styles.id}>
            <CompanyMark name={company.name} size="xl" logo={logo} />
            <div>
              <h1>{shownName(company.name)}</h1>
              <ExampleTag of={company.name} />
              <Facts company={company} />
            </div>
          </div>
          {page.does ? (
            <blockquote className={styles.does} data-testid="what-it-does">
              <p>{page.does.text}</p>
              <footer>
                {page.does.url ? (
                  page.does.isOutside ? (
                    <a href={page.does.url} target="_blank" rel="noopener noreferrer">
                      {page.does.from}
                      <span className="visually-hidden"> (opens in a new tab)</span>
                    </a>
                  ) : (
                    <Link href={page.does.url}>{page.does.from}</Link>
                  )
                ) : (
                  page.does.from
                )}
                {page.does.at ? `, read ${day(page.does.at)}` : null}
              </footer>
            </blockquote>
          ) : null}
          <div className={styles.acts}>
            {best ? (
              <>
                <ButtonLink
                  href={`/matches/${best.id}`}
                  variant="primary"
                  className={fits.length === 1 ? undefined : phone.wide}
                >
                  {fits.length === 1 ? (
                    <span>
                      See the job<Wide> that fits you</Wide>
                    </span>
                  ) : (
                    `See your best of ${fits.length} that fit`
                  )}
                </ButtonLink>
                {fits.length === 1 ? null : (
                  <ButtonLink href="#jobs" variant="primary" className={phone.phone}>
                    See {fits.length.toLocaleString('en-IN')} jobs
                  </ButtonLink>
                )}
              </>
            ) : canWrite ? (
              <ButtonLink href={`/matches/write?company=${company.id}`} variant="primary">
                <Icon name="edit" size="sm" />
                Write to them
              </ButtonLink>
            ) : null}
            {/* On a phone these two are icons in the top bar. */}
            <div className={styles.corner}>
              <FollowButton companyId={company.id} name={company.name} isFollowed={isFollowed} />
              <Tucked label="More about this company">
                {best && canWrite ? (
                  <ButtonLink href={`/matches/write?company=${company.id}`} variant="ghost">
                    Write without a job
                  </ButtonLink>
                ) : null}
                {company.websiteDomain ? (
                  <ButtonLink
                    href={`https://${company.websiteDomain}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="ghost"
                    className={phone.phone}
                  >
                    {company.websiteDomain}
                    <Icon name="external" size="sm" />
                    <span className="visually-hidden"> (opens in a new tab)</span>
                  </ButtonLink>
                ) : null}
              </Tucked>
            </div>
          </div>
          <Hiring page={page} fits={isScored ? fits.length : null} now={now} />
        </header>

        <div className={styles.two}>
          <div className={styles.main}>
            <Card id="jobs" data-testid="open-jobs">
              <CardHeader
                title={
                  <>
                    {near.length > 0 ? many(near.length, 'open job') : 'No open job'}
                    <Wide> in India or remote</Wide>
                  </>
                }
                actions={
                  near.length > 0 ? (
                    <Link
                      href={`/jobs${toQuery(NO_FILTERS, { company: [String(company.id)] })}`}
                      className={styles.more}
                    >
                      Search<Wide> them</Wide>
                    </Link>
                  ) : null
                }
              />
              {!isScored ? (
                <div className={styles.none}>
                  <p>
                    <b>Which of these fit you?</b>
                    <Wide>
                      {' '}
                      Confirm your profile and say what you look for, and each job here is held
                      against it.
                    </Wide>
                  </p>
                  <ButtonLink href="/profile" size="sm">
                    Confirm your profile
                  </ButtonLink>
                </div>
              ) : fits.length === 0 ? (
                <div className={styles.none}>
                  <p>
                    <b>
                      {near.length > 0
                        ? 'None of these is what you asked for.'
                        : 'Nothing is open here now.'}
                    </b>
                    <Wide>
                      {' '}
                      A company can still want you: write to {shownName(company.name)} about work
                      you would do there, or follow it and hear of its next job.
                    </Wide>
                  </p>
                  {canWrite ? (
                    <ButtonLink
                      href={`/matches/write?company=${company.id}`}
                      size="sm"
                      className={phone.wide}
                    >
                      Write to them
                    </ButtonLink>
                  ) : null}
                </div>
              ) : null}
              {teams.map((team, index) => (
                <TeamJobs
                  key={team.name}
                  team={team}
                  isOpen={index < TEAMS_OPEN || team.fits > 0}
                  companyId={company.id}
                  row={row}
                />
              ))}
              {elsewhere.length > 0 ? (
                <p className={styles.away}>
                  <Icon name="pin" size="sm" />
                  <span>
                    {many(elsewhere.length, 'more job', 'more jobs')} outside India.{' '}
                    <Link
                      href={`/jobs${toQuery(NO_FILTERS, { company: [String(company.id)], isWorld: true })}`}
                    >
                      See them
                    </Link>
                  </span>
                </p>
              ) : null}
            </Card>
          </div>
          <div className={styles.side}>
            <History items={mine} meetings={meetings} name={company.name} now={now.getTime()} />
            {known.companyKey === null ? null : known.total > 0 ? (
              <KnownPeopleCard
                companyId={company.id}
                companyName={company.name}
                total={known.total}
                people={known.people}
                add={
                  <AddPerson
                    label="Add"
                    about={`at ${shownName(company.name)}`}
                    company={company.name}
                    at={link?.place}
                    places={places}
                  />
                }
              />
            ) : null}
            <Pay pay={pay} total={near.length + elsewhere.length} />
            <Skills
              jobs={[...near, ...elsewhere]}
              own={(profile?.skills ?? []).map((skill) => skill.name)}
              hasProfile={profile !== null}
            />
            <Fold title="Does it answer?">
              <Card data-testid="answers">
                <CardHeader title="Does it answer?" />
                <div className={styles.body}>
                  {rate ? (
                    <>
                      <Dots answered={rate.answered} people={rate.people} />
                      <p className={styles.said}>{rateText(rate)}</p>
                      <small>{datesText(rate)}, on Rolish</small>
                    </>
                  ) : (
                    <p className={styles.quiet}>
                      Not known yet. It shows once {PEOPLE_NEEDED} people have written to them
                      through Rolish and each has had {GRACE_DAYS} days for an answer.
                    </p>
                  )}
                  <Popover label="How this is counted">
                    <ul className={styles.how}>
                      {HOW_IT_IS_COUNTED.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </Popover>
                </div>
              </Card>
            </Fold>
            {known.companyKey !== null && known.total === 0 ? (
              <div className={styles.nobody}>
                <p>
                  <b>Know someone here?</b>
                  <Wide>
                    {link
                      ? ` You ${link.kind === 'worked' ? 'worked' : 'studied'} here. Add someone from then.`
                      : ' Add them, and a note they can pass on is ready.'}
                  </Wide>
                </p>
                <AddPerson
                  label="Add them"
                  about={`at ${shownName(company.name)}`}
                  company={company.name}
                  at={link?.place}
                  places={places}
                />
              </div>
            ) : null}
          </div>
        </div>
      </Stack>
    </MatchActionsProvider>
  );
}

/** What is published about it. The source of each is one press away; what is not known is said there. */
function Facts({ company }: { company: CompanyRecord }) {
  const { facts } = company;
  const size: Fact<string> = {
    ...facts.sizeBand,
    value: facts.sizeBand.value && `${facts.sizeBand.value} people`,
  };
  const all: [string, Fact<string>][] = [
    ['Industry', facts.industry],
    ['Stage', facts.fundingStage],
    ['Size', size],
    ['Head office', facts.hqLocation],
  ];
  const known = all.filter(([, fact]) => fact.value);
  const unknown = all.filter(([, fact]) => !fact.value).map(([label]) => label.toLowerCase());
  return (
    <div className={styles.facts} data-testid="company-facts">
      {known.map(([label, fact]) => (
        // A phone has one line: what it does, how big it is and its city.
        <span key={label} data-fact="" className={label === 'Stage' ? phone.wide : undefined}>
          <span className="visually-hidden">{label}: </span>
          {label === 'Size' ? (
            <>
              {facts.sizeBand.value}
              <Wide> people</Wide>
            </>
          ) : label === 'Head office' ? (
            <CityFirst place={fact.value as string} />
          ) : (
            fact.value
          )}
        </span>
      ))}
      {company.websiteDomain ? (
        <a
          href={`https://${company.websiteDomain}`}
          target="_blank"
          rel="noopener noreferrer"
          className={phone.wide}
        >
          {company.websiteDomain}
          <Icon name="external" size="sm" />
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      ) : null}
      {known.length === 0 && !company.websiteDomain ? (
        <span className={styles.unsaid}>Nothing published about its size or stage yet</span>
      ) : null}
      <Popover label="Where this comes from" isIconOnly>
        <dl className={styles.sources}>
          {known.map(([label, { value, source }]) => (
            <Fragment key={label}>
              <dt>
                {label}: {value}
              </dt>
              <dd>
                {source?.url ? (
                  <a href={source.url} target="_blank" rel="noopener noreferrer">
                    {source.text}
                    <span className="visually-hidden"> (opens in a new tab)</span>
                  </a>
                ) : (
                  (source?.text ?? 'No source was kept.')
                )}
                {source?.checkedOn
                  ? ` Checked ${day(new Date(`${source.checkedOn}T12:00:00Z`))}.`
                  : null}
              </dd>
            </Fragment>
          ))}
          {unknown.length > 0 ? <dt>Not known: {unknown.join(', ')}</dt> : null}
        </dl>
      </Popover>
    </div>
  );
}

/** "Bengaluru, India": a phone has room for the city. */
function CityFirst({ place }: { place: string }) {
  const at = place.indexOf(',');
  return at < 1 ? (
    place
  ) : (
    <>
      {place.slice(0, at)}
      <Wide>{place.slice(at)}</Wide>
    </>
  );
}

/** How many jobs are open, how many of them fit, and how many it opened in each week. */
function Hiring({ page, fits, now }: { page: CompanyPage; fits: number | null; now: Date }) {
  const opened = page.weeks.reduce((sum, week) => sum + week.opened, 0);
  const since = page.readingSince;
  const isPartial = since !== null && since > (page.weeks[0]?.from ?? 0);
  return (
    <section className={styles.hiring} aria-label="Hiring">
      <dl>
        <div>
          <dt>open here or remote</dt>
          <dd>{page.near.length.toLocaleString('en-IN')}</dd>
        </div>
        {fits === null ? null : (
          <div data-fits={fits > 0 || undefined}>
            <dt>{fits === 1 ? 'fits you' : 'fit you'}</dt>
            <dd>{fits.toLocaleString('en-IN')}</dd>
          </div>
        )}
      </dl>
      <figure>
        <figcaption>
          {opened === 0
            ? `No job opened in the last ${page.weeks.length} weeks`
            : `${many(opened, 'job')} opened in ${page.weeks.length} weeks`}
          <Popover label="How this is counted" isIconOnly>
            By the date on its job board, or the day we first saw the job.{' '}
            {isPartial
              ? `Rolish began to read job boards on ${day(since)}. A job that opened and closed before then is not in here, so older weeks may show too few.`
              : null}{' '}
            {page.closed > 0 ? `${many(page.closed, 'job')} of these closed again.` : null}
          </Popover>
        </figcaption>
        {opened > 0 ? <WeekColumns weeks={page.weeks} now={now.getTime()} /> : null}
      </figure>
    </section>
  );
}

function TeamJobs({
  team,
  isOpen,
  companyId,
  row,
}: {
  team: Team;
  isOpen: boolean;
  companyId: number;
  row: (job: CatalogueJob) => ReactNode;
}) {
  const shown = team.jobs.slice(0, TEAM_SHOWN);
  const rest = team.jobs.length - shown.length;
  return (
    <details className={styles.team} open={isOpen}>
      <summary>
        <Icon name="down" size="sm" />
        <h3>{team.name}</h3>
        <span>{team.jobs.length.toLocaleString('en-IN')}</span>
        {team.fits > 0 ? <b>{team.fits === 1 ? '1 fits you' : `${team.fits} fit you`}</b> : null}
      </summary>
      <ul>{shown.map(row)}</ul>
      {rest > 0 ? (
        <Link
          className={styles.rest}
          href={`/jobs${toQuery(NO_FILTERS, {
            company: [String(companyId)],
            q: team.name === 'Other' ? '' : team.name,
          })}`}
        >
          {many(rest, 'more job', 'more jobs')} in {team.name}
          <Icon name="next" size="sm" />
        </Link>
      ) : null}
    </details>
  );
}

/** Each posting that states pay as a bar on one scale, so that the range and its spread are seen. */
function Pay({ pay, total }: { pay: PaySeen | null; total: number }) {
  if (!pay) {
    return total === 0 ? null : (
      <Card>
        <CardHeader title="Pay in its postings" />
        <div className={styles.body}>
          <p className={styles.quiet}>
            {total === 1 ? 'Its open posting does' : `None of its ${total} open postings does`}{' '}
            {total === 1 ? 'not state pay.' : 'state pay.'}{' '}
            <Link href="/market">See what jobs like yours state</Link>.
          </p>
        </div>
      </Card>
    );
  }
  const least = Math.floor(pay.low / 500_000) * 500_000;
  const most = Math.max(least + 500_000, Math.ceil(pay.top / 500_000) * 500_000);
  const at = (value: number) => Math.round((1000 * (value - least)) / (most - least)) / 10;
  const shown = pay.jobs.slice(0, PAY_SHOWN);
  return (
    <Fold title="Pay in its postings">
      <Card data-testid="pay-seen">
        <CardHeader title="Pay in its postings" />
        <div className={styles.body}>
          <p className={styles.range}>
            <Money min={pay.low} max={pay.top} />
            <span> a year</span>
          </p>
          <ul className={styles.pays}>
            {shown.map((job) => (
              <li key={job.id}>
                <Link href={`/matches/${job.id}`}>{job.title}</Link>
                <span>
                  <Money min={job.low} max={job.top} />
                </span>
                <svg aria-hidden="true" width="100%" height="8">
                  <rect width="100%" height="8" rx="4" data-track="" />
                  <rect
                    x={`${at(job.low)}%`}
                    width={`${Math.max(2, at(job.top) - at(job.low))}%`}
                    height="8"
                    rx="4"
                  />
                </svg>
              </li>
            ))}
          </ul>
          <small>
            Stated in {pay.jobs.length} of its {many(total, 'open posting')}
            {pay.jobs.length > shown.length ? `, the ${shown.length} highest shown` : ''}. Posted{' '}
            {day(pay.from) === day(pay.to) ? day(pay.to) : `${day(pay.from)} to ${day(pay.to)}`}.
          </small>
        </div>
      </Card>
    </Fold>
  );
}

/** The skills its postings name most, with the ones this candidate has marked. */
function Skills({
  jobs,
  own,
  hasProfile,
}: {
  jobs: CatalogueJob[];
  own: string[];
  hasProfile: boolean;
}) {
  const asked = skillsAsked(jobs).slice(0, SKILLS_SHOWN);
  if (asked.length === 0) return null;
  const most = asked[0]!.count;
  const has = new Set(
    readSkills(
      { title: '', descriptionText: asked.map((each) => each.skill).join(', ') },
      own,
    ).found.map((skill) => skill.toLowerCase()),
  );
  const isOwn = (skill: string) =>
    has.has(skill.toLowerCase()) || own.some((each) => each.toLowerCase() === skill.toLowerCase());
  const count = asked.filter((each) => isOwn(each.skill)).length;
  return (
    <Fold title="What its postings ask for">
      <Card data-testid="skills-asked">
        <CardHeader
          title="What its postings ask for"
          subtitle={hasProfile ? `You have ${count} of these ${asked.length}` : undefined}
        />
        <ul className={styles.skills}>
          {asked.map(({ skill, count: times }) => (
            <li key={skill} data-own={isOwn(skill) || undefined}>
              <svg aria-hidden="true" width="100%" height="100%">
                <rect width={`${Math.round((100 * times) / most)}%`} height="100%" rx="6" />
              </svg>
              <span>
                {skill}
                {isOwn(skill) ? (
                  <>
                    <Icon name="check" size="sm" />
                    <span className="visually-hidden">, in your profile</span>
                  </>
                ) : null}
              </span>
              <b>
                {times}
                <span className="visually-hidden"> of {jobs.length} postings</span>
              </b>
            </li>
          ))}
        </ul>
      </Card>
    </Fold>
  );
}

/** One dot for each person who wrote, filled for each who was answered. */
function Dots({ answered, people }: { answered: number; people: number }) {
  if (people > 60) return null;
  return (
    <div className={styles.dots} aria-hidden="true">
      {Array.from({ length: people }, (_, index) => (
        <i key={index} data-on={index < answered || undefined} />
      ))}
    </div>
  );
}

/** Everything the candidate has going, or had, with this company. */
function History({
  items,
  meetings,
  name,
  now,
}: {
  items: TrackerItem[];
  meetings: { id: number; roleTitle: string; status: string; startsAt: Date | null }[];
  name: string;
  now: number;
}) {
  if (items.length === 0 && meetings.length === 0) return null;
  return (
    <Card data-testid="own-history">
      <CardHeader title={`You and ${shownName(name)}`} />
      <ol className={styles.history}>
        {items.map((item) => (
          <li key={item.pitchId}>
            <Link href={`/tracker/${item.pitchId}`}>{item.roleTitle}</Link>
            <Badge tone={STAGE_TONE[item.stage]}>{stageName(item)}</Badge>
            <small>
              {item.sentAt || item.appliedAt
                ? `Sent ${day((item.sentAt ?? item.appliedAt)!)}`
                : 'Not sent yet'}
              {item.replyCount > 0 ? `, ${many(item.replyCount, 'reply', 'replies')}` : ''}
            </small>
          </li>
        ))}
        {meetings.map((each) => (
          <li key={`meeting-${each.id}`}>
            <span>Interview, {each.roleTitle}</span>
            <small>
              {each.status === 'cancelled'
                ? 'Cancelled'
                : each.startsAt
                  ? `${each.startsAt.getTime() > now ? 'On' : 'Was on'} ${day(each.startsAt)}`
                  : 'No time chosen yet'}
            </small>
          </li>
        ))}
      </ol>
    </Card>
  );
}
