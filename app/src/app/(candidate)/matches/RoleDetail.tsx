import Link from 'next/link';
import { JOB_BOARDS } from '@/lib/job-boards';
import type { ReactNode } from 'react';
import {
  ActionBar,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  DrawerButton,
  ExampleTag,
  Icon,
  Money,
  Popover,
  RangeBar,
  TipSlot,
  Said,
  Short,
  Wide,
} from '@/components/ui';
import { Fit } from '@/components/job-card';
import { workText } from '@/lib/engagement';
import { indiaDate, writeNearDay } from '@/lib/india-time';
import { shortRupees } from '@/lib/rupees';
import { shownName } from '@/lib/shown-name';
import { hostOfLink } from '@/lib/web-link';
import { getCompany, getCompanyLogos, type Fact } from '@/modules/companies';
import {
  getApplyPreview,
  getCompanyStanding,
  getPostedRoleInfo,
  splitPosted,
} from '@/modules/hiring';
import {
  evidencePairs,
  getMatchOrScore,
  postingSections,
  type EvidencePair,
  type MatchDetail,
  type MatchReason,
} from '@/modules/matching';
import {
  matchStyles as styles,
  MoreMenu,
  NotForMeButton,
  ReasonList,
  RouteNote,
  SaveButton,
} from '@/modules/matching/components';
import { descriptionBlocks } from '@/lib/description-blocks';
import { fewDetails, formatDay, isOldPosting, postedWhen } from '@/modules/matching/format';
import { CompanyLink } from '@/modules/company-pages/components/CompanyLink';
import { canHavePage, getPageForRole } from '@/modules/fit';
import { MakePageButton } from '@/modules/fit/components';
import { getCatalogue } from '@/modules/job-search';
import { listConnectionsAtCompany } from '@/modules/network';
import { listAppliedRoleIds } from '@/modules/outreach';
import { IApplied } from '@/modules/outreach/components';
import { getPayView } from '@/modules/pay';
import { PayCard } from '@/modules/pay/components';
import { getAppliedForRoles, getPitchIdsForRoles, isPitchDraftingOn } from '@/modules/pitch';
import { StartPitchButton } from '@/modules/pitch/components';
import { getPitchRoute, routeLine, type PitchRoute } from '@/modules/pitch-routes';
import { findPrepIdForRole, isPrepOn } from '@/modules/prep';
import { PrepareForRoleButton } from '@/modules/prep/components';
import { getConfirmedProfile } from '@/modules/profile';
import { lookOver } from '@/modules/reach';
import { Cautions, RemoveJobButton } from '@/modules/reach/components';
import { getRole } from '@/modules/roles';
import { getJobSources, listPeopleOnJob, savedFromText } from '@/modules/saved-jobs';
import { JobPeople } from '@/modules/saved-jobs/components';
import { PhoneFold } from './PhoneFold';
import { SlimHead } from './SlimHead';
import { WhoAnswers } from './WhoAnswers';
import { WordIn } from './WordIn';
import phone from '@/components/ui/phone.module.css';
import own from './role.module.css';

/** Up to about this many letters, a posting leaves room under it for the people. */
const SHORT_POSTING = 900;
/** The strongest pairs; the third is one press away with the other reasons. */
const PAIRS_SHOWN = 2;
/** What the job is, and what is done in it. */
const OPEN_SECTIONS = 2;
/** A pitch is there already: it goes to the hiring team here. */
const ROLISH: PitchRoute = {
  kind: 'rolish',
  isOpen: true,
  to: null,
  opensOn: null,
  reason: null,
  applyUrl: null,
};
/** No profile to compare with: nothing is said about the fit. */
const UNSCORED: MatchDetail = {
  score: 0,
  isOutsidePreferences: false,
  reasons: [],
  aiAdjustment: 0,
  aiNote: null,
  state: 'new',
  computedAt: new Date(0),
};

/**
 * One job beside what the candidate asked for: the page of its own, and the pane next to the
 * list of jobs on a wide screen. Null when it is neither among the caller's own matches nor an
 * open job that everybody can see.
 */
export async function RoleDetail({
  userId,
  roleId,
  inPane,
}: {
  userId: number;
  roleId: number;
  inPane?: boolean;
}) {
  const compared = await getMatchOrScore(userId, roleId);
  // Before the profile is confirmed there is nothing to compare: the job itself is still shown.
  const isScored = compared !== null;
  const match = compared ?? ((await getCatalogue()).byId.has(roleId) ? UNSCORED : null);
  const role = match ? await getRole(roleId, userId) : null;
  if (!role || !match) return null;
  // A job somebody was sent the link of has a page of its own until it is compared.
  if (!isScored && role.provider === 'kaam' && !inPane) return null;
  // Found by the candidate and seen by nobody else: there is no board to speak of.
  const isAdded = role.isPrivate;
  // Where they found it, who is on it and whether they applied: theirs alone.
  const [source, team, appliedThere] = await Promise.all([
    getJobSources(userId, [role.id]).then((sources) => sources.get(role.id) ?? null),
    listPeopleOnJob(userId, role.id),
    getAppliedForRoles(userId, [role.id]).then((applied) => applied.get(role.id) ?? null),
  ]);
  const seen = isAdded ? lookOver(role.descriptionText) : null;
  const company = await getCompany(role.companyId);
  const logo = (await getCompanyLogos([role.companyId])).get(role.companyId);
  const pitchId = (await getPitchIdsForRoles(userId, [role.id])).get(role.id) ?? null;
  // A role posted on Rolish that takes applications here has no outside posting to open.
  const posted = role.provider === 'kaam' ? await getPostedRoleInfo(role.id) : null;
  // Whose name this really is: the domain that was checked, and whether Rolish has looked.
  const standing = await getCompanyStanding(role.companyId);
  const appliesHere = posted?.applyMethod === 'kaam';
  const preview = appliesHere && pitchId !== null ? await getApplyPreview(userId, pitchId) : null;
  // The caller's own connections whose company is this one. Nobody else's are ever read.
  const known = await listConnectionsAtCompany(userId, role.companyId);
  const prepId = await findPrepIdForRole(userId, role.id);
  const pay = await getPayView(userId, role.id);
  const places = [
    ...role.locations.map((place) => place.name),
    ...role.otherPostings.flatMap((posting) => posting.locations),
  ];
  const where = [...new Set(places)].join(' · ') || 'Place not stated';
  const kindOfWork = workText({ ...role, workMode: posted?.workMode }) || null;
  const by = (kind: MatchReason['kind']) => match.reasons.filter((reason) => reason.kind === kind);
  const [fits, outside, gaps, notes] = [by('fit'), by('outside'), by('gap'), by('note')];
  const factSources = company
    ? sourcesOnce([
        ...Object.values(company.facts).flatMap((fact: Fact<unknown>) =>
          fact.value !== null && fact.source ? [fact.source] : [],
        ),
        ...(company.board && company.boardSource ? [company.boardSource] : []),
      ])
    : [];
  const canPitch =
    pitchId !== null ||
    (isScored && role.isOpen && Boolean(standing?.mayBeWrittenTo) && isPitchDraftingOn());
  // How a pitch can go out, before one is started. The pitch itself says it afterwards.
  const route =
    canPitch && pitchId === null ? await getPitchRoute(userId, role.id, { now: new Date() }) : null;
  const applyHost = hostOfLink(role.applyUrl);
  const applyLink =
    appliesHere || !role.applyUrl ? null : (
      <div className={styles.apply}>
        <ButtonLink
          href={role.applyUrl}
          target="_blank"
          rel="noopener noreferrer"
          variant={canPitch ? 'ghost' : 'outline'}
          prefetch={false}
        >
          {canPitch ? null : <Icon name="external" size="sm" />}
          {role.provider === 'kaam' ? 'Open the apply link' : 'View original posting'}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </ButtonLink>
        {applyHost ? (
          <p className={styles.small} data-testid="apply-host">
            Opens {applyHost}
          </p>
        ) : null}
        {role.isOpen && role.provider !== 'kaam' && isScored ? (
          <ButtonLink href={`/ready/${role.id}`} prefetch={false}>
            Get ready to apply
          </ButtonLink>
        ) : null}
      </div>
    );
  const few = match.isOutsidePreferences
    ? null
    : fewDetails({ pay: pay?.posted ?? null, reasons: match.reasons });
  const profile = await getConfirmedProfile(userId);
  const pairs = profile ? evidencePairs(role.descriptionText, profile) : [];
  // What a hiring user typed in fields of their own stands beside the text, once.
  const typed = role.provider === 'kaam' ? splitPosted(role.descriptionText) : null;
  const words = typed?.description ?? role.descriptionText;
  const sections = postingSections(words);
  const asked = [
    { label: 'Experience', value: typed?.experience },
    { label: 'Skills', value: typed?.skills.join(', ') },
  ].filter(({ value }) => value);
  const isShort =
    sections
      .filter((section, index) => section.title === null || index < OPEN_SECTIONS)
      .reduce((sum, { text }) => sum + text.length + 40 * text.split('\n').length, 0) <
    SHORT_POSTING;
  const now = new Date();

  const Title = inPane ? 'h2' : 'h1';
  const companyFacts = company
    ? [
        { label: 'Industry', value: company.facts.industry.value },
        { label: 'Stage', value: company.facts.fundingStage.value },
        {
          label: 'Size',
          value:
            company.facts.sizeBand.value === null ? null : `${company.facts.sizeBand.value} people`,
        },
        { label: 'Headquarters', value: company.facts.hqLocation.value },
        {
          label: 'Hires in India',
          value:
            company.facts.hasIndiaPresence.value === null
              ? null
              : company.facts.hasIndiaPresence.value
                ? 'Yes'
                : 'No',
        },
      ]
    : [];
  const unknown = companyFacts.filter((fact) => fact.value === null);
  // Where every fact of the job and the company comes from, one press away.
  const sources = (
    <Popover label="Where this comes from" isIconOnly>
      <ul className={styles.factSources} data-testid="fact-sources">
        <li>
          {isAdded
            ? 'You added this job. Nobody else on Rolish sees it.'
            : role.provider === 'manual'
              ? 'An example. It is not read from a job board.'
              : role.provider === 'kaam'
                ? `Posted on Rolish by someone whose work email at ${standing?.domain ?? 'the company’s domain'} was checked.`
                : 'Dates: the company’s job board, each time we read it.'}
        </li>
        {factSources.map((source) => (
          <li key={`${source.url} ${source.text} ${source.checkedOn}`}>
            <Source source={source} />
          </li>
        ))}
        <li>
          {isAdded
            ? `Added ${formatDay(role.firstSeenAt)}. We do not check it again.`
            : `First seen by us ${formatDay(role.firstSeenAt)} · Last checked ${formatDay(role.lastSeenAt)}`}
        </li>
        {unknown.length > 0 ? (
          <li>Not known: {unknown.map((fact) => fact.label.toLowerCase()).join(', ')}.</li>
        ) : null}
      </ul>
    </Popover>
  );
  const knownFacts = companyFacts.filter((fact) => fact.value !== null);
  // Its own team's words, and only once Rolish has looked at the company.
  const inTheirWords = standing?.isReviewed ? (company?.about ?? null) : null;
  // One line under the job: the company in a few facts. Nothing known: no line.
  const facts =
    knownFacts.length === 0 && !company?.board && !inTheirWords ? null : (
      <div className={own.about} data-testid="role-facts" data-rest>
        {inTheirWords ? (
          <p className={own.theirWords} data-testid="company-about">
            {inTheirWords} <span>Written by {shownName(role.companyName)}.</span>
          </p>
        ) : null}
        <dl className={own.line}>
          {knownFacts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
          {company?.board ? (
            <div>
              <dt>Job board</dt>
              <dd>{JOB_BOARDS[company.board.provider].name}</dd>
            </div>
          ) : null}
        </dl>
      </div>
    );
  // The pay is said once, large. What it can be held against is one press away.
  const payDrawer = pay ? (
    <DrawerButton
      label={
        <>
          <Icon name="rupee" size="sm" />
          <Said>{pay.range ? 'What similar roles pay' : 'More about the pay'}</Said>
          <Icon name="next" />
        </>
      }
      title="Pay"
      variant="ghost"
      size="sm"
      className={own.payMore}
    >
      <div className={own.payIn}>
        <PayCard view={pay} />
      </div>
    </DrawerButton>
  ) : null;

  const pitchButton = canPitch ? (
    <StartPitchButton
      roleId={role.id}
      roleTitle={role.title}
      pitchId={pitchId}
      isApplied={(preview?.applicationId ?? null) !== null}
      size="md"
      variant="primary"
    />
  ) : null;
  // How a pitch goes out, right under the button that starts one.
  // With no address yet, the page that starts a pitch says so: here it would only raise questions.
  const way =
    route && route.kind !== 'none'
      ? { route, text: routeLine(route, role.companyName) }
      : appliesHere && pitchId !== null && preview?.isRouteOpen && preview.applicationId === null
        ? {
            route: ROLISH,
            text: 'They take applications on Rolish. Read your pitch, then apply with it.',
          }
        : null;
  // Once: their pitch may have gone by now, and then it is an application already.
  const canSayApplied =
    appliedThere === null &&
    (preview?.applicationId ?? null) === null &&
    (pitchId === null || !(await listAppliedRoleIds(userId)).includes(role.id));
  const foundOn = source && !source.isPost ? source.site : null;
  const applied = canSayApplied ? (
    <IApplied roleId={role.id} title={role.title} today={indiaDate(now)} site={foundOn} />
  ) : null;
  const jobPage = isScored ? await getPageForRole(userId, role.id) : null;
  const actions = (
    <div className={own.do} data-corner={(!inPane && match.state !== 'dismissed') || undefined}>
      <div className={own.actions}>
        {pitchButton ? (
          <div className={own.pitch} data-tip="job-pitch">
            {pitchButton}
          </div>
        ) : null}
        {isScored ? (
          <SaveButton
            roleId={role.id}
            title={role.title}
            state={match.state}
            isIconOnPhone={!inPane}
          />
        ) : null}
        {applied ? <span className={inPane ? undefined : phone.wide}>{applied}</span> : null}
        <MoreMenu about={role.title} isIconOnPhone={!inPane}>
          {canPitch ? applyLink : null}
          {/* The corner of a phone has room for two icons, so there it is in the menu. */}
          {applied && !inPane ? <div className={phone.phone}>{applied}</div> : null}
          {isScored && (jobPage || (role.isOpen && canHavePage(role))) ? (
            <MakePageButton roleId={role.id} pageId={jobPage?.id ?? null} />
          ) : null}
          {prepId !== null || isPrepOn() ? (
            <PrepareForRoleButton
              roleId={role.id}
              roleTitle={role.title}
              prepId={prepId}
              variant="ghost"
              size="md"
            />
          ) : null}
          {isAdded ? null : (
            <ButtonLink href={`/groups/share?roleId=${role.id}`} variant="ghost">
              Share in a group
            </ButtonLink>
          )}
          {isAdded && role.isOpen && pitchId === null ? (
            <RemoveJobButton roleId={role.id} title={role.title} />
          ) : null}
          {!isScored || match.state === 'dismissed' ? null : (
            <NotForMeButton roleId={role.id} title={role.title} />
          )}
        </MoreMenu>
      </div>
      {way ? <RouteNote {...way} /> : null}
    </div>
  );
  const flags =
    !role.isOpen || isAdded || source || match.state === 'dismissed' ? (
      <div className={styles.roleBadges}>
        {!role.isOpen ? <Badge tone="red">{isAdded ? 'Removed' : 'No longer listed'}</Badge> : null}
        {isAdded || source ? (
          <Badge tone="indigo">{source ? savedFromText(source) : 'Added by you'}</Badge>
        ) : null}
        {match.state === 'dismissed' ? <Badge>Not for me</Badge> : null}
      </div>
    ) : null;
  const postedText = `${postedWhen(role.postedAt, now)}${isOldPosting(role.postedAt, now) ? ', may be filled' : ''}`;
  const when = isAdded ? (
    `Added ${formatDay(role.firstSeenAt)}`
  ) : (
    <>
      {/* Where it was posted is behind the sign beside it. */}
      <Wide>{role.provider === 'kaam' ? 'Posted on Rolish ' : 'Posted '}</Wide>
      {postedText.charAt(0).toLowerCase() + postedText.slice(1)}
    </>
  );
  // On a scale only where there is something to hold it against: similar roles, in the same terms.
  const scale =
    pay?.posted?.currency === 'INR' &&
    pay.posted.min !== null &&
    pay.posted.max !== null &&
    pay.range &&
    pay.posted.interval === pay.range.period
      ? {
          low: pay.range.lowInr,
          high: pay.range.highInr,
          mid: (pay.posted.min + pay.posted.max) / 2,
        }
      : null;

  const notices = (
    <>
      {appliedThere ? (
        <p className={styles.notice} data-testid="applied-there">
          <Icon name="check" size="sm" />
          <span>
            You applied {appliedThere.site ? `on ${appliedThere.site}` : 'on another site'} on{' '}
            {writeNearDay(appliedThere.on)}.{' '}
            <Link href={`/tracker/${appliedThere.pitchId}`}>Open the application</Link>
          </span>
        </p>
      ) : null}
      {source?.howToApply ? (
        <p className={styles.notice} data-testid="how-to-apply">
          <Icon name="send" size="sm" />
          <span>How the post says to apply: “{source.howToApply}”</span>
        </p>
      ) : null}
      <WhoAnswers companyId={role.companyId} />
      {standing && !standing.mayBeWrittenTo ? (
        <p className={styles.notice} data-testid="not-reviewed">
          <Icon name="alert" size="sm" />
          <span>
            {standing.isOnHold ? (
              'This company is on hold while Rolish checks its details. You can’t pitch or apply to it for now.'
            ) : (
              <>
                Not reviewed by Rolish. A hiring user added this company and chose its name. We only
                checked that they have an email address at{' '}
                <strong>{standing.domain ?? 'their domain'}</strong>. Make sure that is the company
                you think it is before you share anything. Until Rolish has reviewed it, you can’t
                pitch or apply to it.
              </>
            )}
          </span>
        </p>
      ) : null}
      {!role.isOpen ? (
        <p className={styles.notice}>
          <Icon name="alert" size="sm" />
          <span>
            {isAdded
              ? 'You took this job off your list.'
              : role.provider === 'kaam'
                ? 'The company closed this role.'
                : `This role was not on the company’s job board the last two times we looked. It was last seen on ${formatDay(role.lastSeenAt)}.`}
          </span>
        </p>
      ) : null}
      {seen?.closedLine && role.isOpen ? (
        <p className={styles.notice} data-testid="posting-closed">
          <Icon name="alert" size="sm" />
          <span>The post says it may be closed: “{seen.closedLine}”</span>
        </p>
      ) : null}
      {seen ? <Cautions cautions={seen.cautions} /> : null}
      {/* With no pitch to start, the posting itself is the next step. */}
      {canPitch ? null : applyLink}
    </>
  );
  const knownLink =
    known.total > 0 ? (
      <a href="#known-people" className={styles.knownLink}>
        <Icon name="people" size="sm" />
        You know {known.total.toLocaleString('en-IN')} {known.total === 1 ? 'person' : 'people'}{' '}
        here
      </a>
    ) : null;

  const hero = (
    <header className={own.hero} data-pane={inPane || undefined} data-edge={!inPane || undefined}>
      <div className={own.top}>
        <CompanyMark name={role.companyName} size={inPane ? 'lg' : 'xl'} logo={logo} />
        <div className={own.who}>
          <Title>{role.title}</Title>
          <p>
            <CompanyLink id={role.companyId} name={role.companyName} />{' '}
            <ExampleTag of={role.companyName} />
          </p>
          <div className={own.meta} data-testid="role-meta">
            <span>
              {[where, kindOfWork].filter(Boolean).join(' · ')} · {when}
            </span>
            {sources}
          </div>
          {inPane ? null : knownLink}
        </div>
        {!isScored ? null : match.isOutsidePreferences ? (
          <Badge tone="amber">Outside your preferences</Badge>
        ) : (
          <Fit score={match.score} isThin={few !== null} />
        )}
      </div>
      <div className={own.pay}>
        <div className={own.amount}>
          <p data-none={!pay?.posted || undefined}>
            {pay?.posted ? <Money {...pay.posted} /> : 'Pay not stated'}
          </p>
          {payDrawer}
        </div>
        {actions}
      </div>
      {pitchButton ? <TipSlot id="job-pitch" /> : null}
      {scale && !inPane ? (
        <div className={own.scale}>
          <RangeBar
            label="Similar open roles"
            low={scale.low}
            high={scale.high}
            marker={{ value: scale.mid, label: 'Middle of this one' }}
            format={shortRupees}
          />
        </div>
      ) : null}
      {inPane ? null : (
        <>
          {facts ? (
            <PhoneFold label="About the company" openLabel="Hide the company">
              {facts}
            </PhoneFold>
          ) : null}
          {flags}
          {notices}
        </>
      )}
    </header>
  );

  // The pairs say it. What else counts is one press away; what is missing or outside never is.
  const hasPairs = pairs.length > 0;
  const isCalm = hasPairs && gaps.length === 0;
  // Each of them stands on a pair in sight already: a phone does not say it twice in a row.
  const named = pairs.slice(0, PAIRS_SHOWN).flatMap((pair) => pair.missing);
  const isTold =
    gaps.length > 0 && gaps.every((gap) => named.some((one) => gap.text.includes(one)));
  const tail = (
    <>
      <div className={own.reasons} data-rest={(isCalm && outside.length === 0) || undefined}>
        {outside.length > 0 ? (
          <Reasons id="why-outside" title="Outside your preferences">
            <ReasonList reasons={outside} />
          </Reasons>
        ) : null}
        <Reasons id="why-fits" title="Also in your favour" isRest={hasPairs} isPlain={!hasPairs}>
          {fits.length > 0 ? (
            <ReasonList reasons={fits} />
          ) : (
            <p className={styles.small}>Nothing we compared lines up with this role.</p>
          )}
        </Reasons>
        <Reasons id="why-missing" title="What’s missing" isRest={isCalm} isTold={isTold}>
          {gaps.length > 0 ? (
            <ReasonList reasons={gaps} />
          ) : (
            <p className={styles.small}>Nothing we compared is missing.</p>
          )}
          {notes.length > 0 ? (
            <>
              <h3>Not compared</h3>
              <ReasonList reasons={notes} />
            </>
          ) : null}
        </Reasons>
      </div>
      {match.aiNote ? (
        <div className={own.ai} data-rest={hasPairs || undefined}>
          <div className={styles.aiNote} data-testid="ai-note">
            <p>{match.aiNote}</p>
            <small>
              Written by AI from the posting and your profile. It can be wrong, and it does not
              change the reasons above.
              {match.aiAdjustment !== 0
                ? ` It moved the score ${match.aiAdjustment > 0 ? 'up' : 'down'} by ${Math.abs(match.aiAdjustment)}.`
                : null}
            </small>
          </div>
        </div>
      ) : null}
    </>
  );
  const whyYou = !isScored ? (
    <Card>
      <CardHeader title="How it fits you" />
      <div className={own.words}>
        <p>
          Confirm your profile, and this job is held against your own work: what you have of what
          they ask, what is missing, and a pitch for it.
        </p>
        <ButtonLink href="/profile" variant="primary">
          Confirm your profile
        </ButtonLink>
      </div>
    </Card>
  ) : (
    <Card data-tour="why">
      <CardHeader
        title="Why you"
        actions={
          <Popover isIconOnly label="How this is worked out">
            Worked out from your profile and preferences on {formatDay(match.computedAt)}. The lines
            are quoted from the posting and from your resume, unchanged.
          </Popover>
        }
      />
      {few ? (
        <p className={own.few} data-testid="few-details">
          {few}
        </p>
      ) : null}
      {hasPairs ? (
        <PhoneFold isEverywhere label="See all the reasons" openLabel="Show fewer reasons">
          <Pairs pairs={pairs} />
          {tail}
        </PhoneFold>
      ) : (
        tail
      )}
    </Card>
  );
  const posting = (
    <Card>
      <CardHeader title="The posting" />
      {sections.length > 0 ? (
        <div data-testid="role-description">
          {/* Text from outside: rendered as text, in the order it came. */}
          {sections.map((section, index) =>
            section.title === null ? (
              <div key={index} className={own.words}>
                <Words text={section.text} />
              </div>
            ) : (
              <details key={index} className={own.fold} open={index < OPEN_SECTIONS}>
                <summary>
                  <h3>{section.title}</h3>
                  <Icon name="down" size="sm" />
                </summary>
                <div className={own.words}>
                  <Words text={section.text} />
                </div>
              </details>
            ),
          )}
        </div>
      ) : (
        <p className={own.words}>The posting has no description.</p>
      )}
      {asked.length > 0 ? (
        <dl className={`${own.line} ${own.asked}`} data-testid="posting-facts">
          {asked.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {role.otherPostings.length > 0 ? (
        <div className={own.words}>
          <p className={styles.small}>
            The company posted this role more than once. The other postings:
          </p>
          <ul className={styles.others}>
            {role.otherPostings.map((posting) => (
              <li key={`${posting.id} ${posting.applyUrl}`}>
                <a href={posting.applyUrl} target="_blank" rel="noopener noreferrer">
                  {posting.locations.join(', ') || 'Another posting'}
                  <span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
  const people = (
    <div id="known-people" className={styles.anchor}>
      <WordIn userId={userId} role={role} known={known} />
      {isScored ? <JobPeople roleId={role.id} people={team} today={indiaDate(now)} /> : null}
    </div>
  );
  if (inPane) {
    return (
      <div className={own.pane}>
        <SlimHead>
          <CompanyMark name={role.companyName} size="sm" logo={logo} />
          <p>
            {role.title} <span>{shownName(role.companyName)}</span>
          </p>
          {pitchButton}
        </SlimHead>
        {hero}
        <div className={own.paneBody}>
          {knownLink}
          {flags}
          {notices}
        </div>
        {whyYou}
        {posting}
        {facts ? <div className={own.paneBody}>{facts}</div> : null}
        {people}
      </div>
    );
  }
  return (
    <>
      {hero}
      {/* What the candidate has and what is asked for, side by side; on a phone, one after the other. */}
      <div className={own.two} data-short={isShort || undefined}>
        {whyYou}
        {posting}
        {people}
      </div>
      {pitchButton ? <ActionBar isPhoneOnly>{pitchButton}</ActionBar> : null}
    </>
  );
}

function Reasons({
  id,
  title,
  isRest,
  isTold,
  isPlain,
  children,
}: {
  id: string;
  title: string;
  /** The heading over it says enough to the eye. */
  isPlain?: boolean;
  /** Behind the press on a phone. */
  isRest?: boolean;
  /** Said above in short: on a phone it waits for the press too. */
  isTold?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} data-rest={isRest || undefined} data-told={isTold || undefined}>
      <h3 id={id} className={isPlain ? 'visually-hidden' : undefined}>
        {title}
      </h3>
      {children}
    </section>
  );
}

/** What the company asks for, and the candidate's own line that answers it. */
function Pairs({ pairs }: { pairs: EvidencePair[] }) {
  return (
    <ul className={own.pairs} data-testid="evidence">
      {pairs.map((pair, index) => (
        <li
          key={pair.skill}
          data-rest={index >= PAIRS_SHOWN || undefined}
          data-part={pair.missing.length > 0 || undefined}
        >
          <div>
            <Said>They need</Said>
            <p>{pair.need}</p>
          </div>
          <i aria-hidden="true">
            <Icon name={pair.missing.length > 0 ? 'dash' : 'check'} size="sm" />
          </i>
          <div>
            <Said>
              {pair.missing.length > 0
                ? 'You have part of it'
                : pair.yours
                  ? 'You did'
                  : 'You have'}
            </Said>
            <p>
              {pair.yours ? (
                pair.yours.text
              ) : (
                <>
                  <Said>{pair.skill}, in</Said>
                  <Short>In</Short> your skills
                </>
              )}
            </p>
            {pair.yours ? <small>{shownName(pair.yours.where)}</small> : null}
            {pair.missing.length > 0 ? (
              <small>Not in your profile: {pair.missing.join(', ')}</small>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Words({ text }: { text: string }) {
  return (
    <div className={styles.description}>
      {descriptionBlocks(text).map((block, index) =>
        block.kind === 'list' ? (
          <ul key={index}>
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={index}>{block.text}</p>
        ),
      )}
    </div>
  );
}

type SourceOf = NonNullable<Fact<unknown>['source']>;

/** Each source one time, however many facts rest on it. */
function sourcesOnce(sources: SourceOf[]): SourceOf[] {
  const seen = new Map(
    sources.map((source) => [JSON.stringify([source.url, source.text, source.checkedOn]), source]),
  );
  return [...seen.values()];
}

function Source({ source }: { source: SourceOf }) {
  return (
    <>
      {source.url ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer">
          {source.text}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      ) : (
        source.text
      )}
      {source.checkedOn ? ` Checked ${formatDay(new Date(`${source.checkedOn}T12:00:00Z`))}.` : ''}
    </>
  );
}
