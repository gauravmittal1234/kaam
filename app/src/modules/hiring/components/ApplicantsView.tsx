import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  Board,
  BoardCard,
  ButtonLink,
  ChoiceChips,
  DotLine,
  DrawerButton,
  EmptyState,
  Icon,
  PageDeck,
  PageHeader,
  Popover,
  RecordList,
  RecordRow,
  SplitList,
  SplitPane,
  SplitView,
  Stack,
  TipSlot,
  shortWhen,
  Tucked,
} from '@/components/ui';
import { sharedText, sharedTextInFull } from '@/lib/shared-facts';
import { shownName } from '@/lib/shown-name';
import type { ApplicationDetail } from '../applications';
import { APPLICATION_STAGES, type ApplicationStage } from '../constants';
import { formatDay, SOURCE_TEXT } from '../format';
import { backgroundOf, backgroundText } from '../background';
import type { Applicant, ApplicantList } from '../inbox';
import { isNarrowed, NARROW_FROM } from '../narrow';
import { nextMove, type NextMove } from '../next-move';
import { headlineOf, ideaOf } from '../sent-text';
import { APPLICANTS_SHOWN, IN_REVIEW, STAGE_LABEL, told } from '../types';
import { ApplicantFilters, ShowEveryone } from './ApplicantFilters';
import phone from '@/components/ui/phone.module.css';
import { actionHref, applicantsHref, type ApplicantsPlace } from './applicants-place';
import styles from './applicants.module.css';
import { SampleApplicants } from './samples';
import { StartWith } from './StartWith';
import { CompareButton } from './CompareButton';
import { BackgroundLine } from './BackgroundLine';
import { Documents } from './Documents';
import { MoveButton, PassButton, StageMover } from './HiringControls';
import { NEED } from './needs';

/** Everyone who applied: a list with the chosen person beside it, or a board by stage. */
export function ApplicantsView({
  list,
  place,
  open,
  isOpen,
  hasRole,
  isReviewed,
  interviews,
  top = null,
}: {
  list: ApplicantList;
  place: ApplicantsPlace;
  /** The person shown beside the list. */
  open: ApplicationDetail | null;
  /** The address names them. On a phone the list shows until it does. */
  isOpen: boolean;
  /** The company has a role, open or closed. */
  hasRole: boolean;
  isReviewed: boolean;
  /** Coming interviews, from their own module. Null when there are none. */
  interviews: ReactNode;
  /** Above everything: the pitch whose page brought this person here. */
  top?: ReactNode;
}) {
  const isCut = isNarrowed(place.narrowing);
  if (list.roles.length === 0 && place.roleId === null && place.stage === null) {
    return (
      <Stack>
        <PageHeader title="Applicants" />
        {top}
        <StartWith
          data-testid="no-applicants"
          title={hasRole && !isReviewed ? IN_REVIEW.title : 'Nobody has applied yet'}
          text={
            !hasRole
              ? 'Post a role first. Whoever applies appears here with one idea for your team.'
              : isReviewed
                ? 'When a candidate applies to one of your roles, they appear here with what they chose to send.'
                : IN_REVIEW.text
          }
          action={
            <div className={styles.ways}>
              <ButtonLink href={hasRole ? '/hiring/roles' : '/hiring/roles/new'} variant="primary">
                {hasRole ? 'See your roles' : 'Post a role'}
              </ButtonLink>
              <ButtonLink href="/hiring/sample" variant="quiet">
                Read an example
              </ButtonLink>
            </div>
          }
          points={[
            { icon: 'idea', text: 'Each person brings one idea for your team, worked out.' },
            { icon: 'check', text: 'You score alone first, then see where you agree.' },
            {
              icon: 'search',
              text: 'No need to wait: Find people shows who fits a role you posted.',
            },
          ]}
          exampleLabel="Applicants, as they would stand here"
          example={<SampleApplicants />}
        />
      </Stack>
    );
  }
  const hasFilters =
    list.everyone >= NARROW_FROM ||
    (list.everyone > 1 && list.choices.answers.length > 0) ||
    isCut ||
    place.narrowing.sort !== 'waiting';
  const toolbar = (
    <>
      {top}
      <div className={styles.bar}>
        <PageDeck
          title="Applicants"
          label="Show as"
          current={place.view}
          places={[
            {
              value: 'list',
              label: 'List',
              icon: 'list',
              href: applicantsHref({ ...place, view: 'list' }),
            },
            {
              value: 'board',
              label: 'Board',
              icon: 'board',
              href: applicantsHref({ ...place, view: 'board' }),
            },
          ]}
          actions={
            <Tucked label="More about applicants">
              {interviews ? (
                <DrawerButton size="sm" title="Interviews" label="Interviews">
                  {interviews}
                </DrawerButton>
              ) : null}
              <CompareButton
                people={list.items.map((item) => ({
                  applicationId: item.applicationId,
                  roleId: item.roleId,
                  roleTitle: item.roleTitle,
                  name: item.candidateName,
                  idea: item.idea,
                }))}
              />
            </Tucked>
          }
        />
        {place.view === 'list' ? (
          <ChoiceChips
            className={styles.stages}
            label="Stage"
            data-testid="stage-tabs"
            current={place.stage ?? 'all'}
            options={stageOptions(list, place)}
          />
        ) : null}
        {hasFilters || list.roles.length > 1 || place.roleId !== null ? (
          <ApplicantFilters
            isRoleOnly={!hasFilters}
            roles={list.roles}
            place={place}
            choices={list.choices}
            shown={list.shown}
            everyone={list.everyone}
          />
        ) : null}
      </div>
    </>
  );
  if (place.view === 'board') {
    return (
      <div className={styles.boardPage}>
        {toolbar}
        <TipSlot id="applicant-board" />
        <ApplicantsBoard list={list} place={place} />
        <ListPages list={list} place={place} />
      </div>
    );
  }
  return (
    <SplitView
      isOpen={isOpen && open !== null}
      toolbar={toolbar}
      list={
        <SplitList>
          <h2 className="visually-hidden">
            {place.stage ? STAGE_LABEL[place.stage] : 'Everyone who applied'}
          </h2>
          <ApplicantRows list={list} place={place} openId={open?.applicationId ?? null} />
          <ListPages list={list} place={place} />
          {list.total > 0 && list.total <= FEW && !isCut && !place.stage ? (
            <MoreApplicants
              roleId={place.roleId ?? list.items[0]?.roleId ?? null}
              count={list.total}
            />
          ) : null}
        </SplitList>
      }
    >
      {open ? (
        <ApplicantPane application={open} backHref={applicantsHref(place, undefined, list.page)} />
      ) : (
        <EmptyState art="hiring" title="Nobody to show" tall headingLevel={2}>
          {isCut ? 'Change the search or the filters.' : 'Choose another stage or role.'}
        </EmptyState>
      )}
    </SplitView>
  );
}

/** Only with more people than one page holds. */
function ListPages({ list, place }: { list: ApplicantList; place: ApplicantsPlace }) {
  const { page, pages, shown } = list;
  if (pages < 2) return null;
  const said = (count: number) => count.toLocaleString('en-IN');
  const first = (page - 1) * APPLICANTS_SHOWN + 1;
  return (
    <nav className={styles.pages} aria-label="More applicants" data-testid="applicant-pages">
      <span>
        {said(first)} to {said(first + list.items.length - 1)} of {said(shown)}
      </span>
      {page > 1 ? (
        <ButtonLink size="sm" variant="ghost" href={applicantsHref(place, undefined, page - 1)}>
          Back
        </ButtonLink>
      ) : null}
      {page < pages ? (
        <ButtonLink size="sm" href={applicantsHref(place, undefined, page + 1)}>
          Next {said(Math.min(APPLICANTS_SHOWN, shown - page * APPLICANTS_SHOWN))}
        </ButtonLink>
      ) : null}
    </nav>
  );
}

/** With this few there is room, and reason, to say how more people come. */
const FEW = 2;
function MoreApplicants({ roleId, count }: { roleId: number | null; count: number }) {
  return (
    <aside className={styles.more} data-testid="more-applicants">
      <h3>{count === 1 ? 'One person so far' : 'Two people so far'}</h3>
      <p>Two ways to more, without waiting.</p>
      <Link href={roleId ? `/hiring/people?role=${roleId}` : '/hiring/people'}>
        <Icon name="search" size="sm" />
        Invite people who fit
      </Link>
      <Link href={roleId ? `/hiring/roles/${roleId}` : '/hiring/roles'}>
        <Icon name="link" size="sm" />
        Share the role
      </Link>
    </aside>
  );
}

/** Everybody, then each stage with someone in it. */
function stageOptions(list: ApplicantList, place: ApplicantsPlace) {
  // While something narrows the list every stage keeps its place, also with nobody in it now.
  const isAll = isNarrowed(place.narrowing);
  const stages = APPLICATION_STAGES.filter(
    (item) => isAll || list.counts[item] > 0 || item === place.stage,
  );
  return [
    {
      value: 'all' as ApplicationStage | 'all',
      label: 'All',
      href: applicantsHref({ ...place, stage: null }),
      count: list.total,
    },
    ...stages.map((item) => ({
      value: item,
      label: STAGE_LABEL[item],
      href: applicantsHref({ ...place, stage: item }),
      count: list.counts[item],
    })),
  ];
}

const countOf = (count: number) => (count === 1 ? '1 person' : `${count} people`);

function ApplicantRows({
  list,
  place,
  openId,
}: {
  list: ApplicantList;
  place: ApplicantsPlace;
  openId: number | null;
}) {
  if (list.items.length === 0 && isNarrowed(place.narrowing)) {
    const isElsewhere = place.stage !== null && list.total > 0;
    return (
      <EmptyState
        icon="search"
        title="Nobody fits"
        headingLevel={3}
        action={
          isElsewhere ? (
            <ButtonLink href={applicantsHref({ ...place, stage: null })}>
              Look in every stage
            </ButtonLink>
          ) : (
            <ShowEveryone place={place} />
          )
        }
      >
        {isElsewhere
          ? `Nobody at “${STAGE_LABEL[place.stage!]}”, and ${list.total} in other stages.`
          : 'Nobody has all of this in what they sent.'}
      </EmptyState>
    );
  }
  if (list.items.length === 0) {
    return (
      <EmptyState
        icon="people"
        title="Nobody here right now"
        headingLevel={3}
        action={<ButtonLink href="/hiring/applicants">Show everyone</ButtonLink>}
      >
        {place.stage
          ? `Nobody is at “${STAGE_LABEL[place.stage]}”${place.roleId ? ' for this role' : ''}.`
          : 'Nobody has applied for this role.'}
      </EmptyState>
    );
  }
  const row = (applicant: Applicant) => {
    const [need] = applicant.needs;
    const foot = [
      // Whether they would move stands on their application: here there is room for two facts.
      ...sharedText({ ...applicant.shared, isOpenToMove: false }),
      ...(place.roleId || list.roles.length < 2 ? [] : [applicant.roleTitle]),
    ];
    return (
      <RecordRow
        key={applicant.applicationId}
        data-testid="applicant-row"
        data-stage={applicant.stage}
        href={applicantsHref(place, applicant.applicationId, list.page)}
        picture={<Avatar name={applicant.candidateName} />}
        title={applicant.candidateName}
        // In a list of one role its name is over the list already: only heard, not seen again.
        hiddenTitle={place.roleId ? `for ${applicant.roleTitle}` : undefined}
        detail={
          <>
            <div className={phone.wide}>
              <BackgroundLine background={applicant.background} />
            </div>
            <span className={styles.about}>{applicant.idea}</span>
            {foot.length > 0 ? (
              <span className={`${styles.forRole} ${phone.wide}`} data-testid="row-foot">
                {foot.join(' · ')}
              </span>
            ) : null}
          </>
        }
        value={
          need?.kind === 'new_application' ? (
            // Four rows that all say New say nothing: a phone keeps the point beside the name.
            <span className={styles.new}>{NEED[need.kind].short}</span>
          ) : need ? (
            NEED[need.kind].short
          ) : (
            STAGE_LABEL[applicant.stage]
          )
        }
        valueTone={need ? 'needs' : 'quiet'}
        isCurrent={applicant.applicationId === openId}
        isInPlace
      />
    );
  };
  // Narrowed: how many of all of them this is.
  const ofAll = isNarrowed(place.narrowing)
    ? ` · ${list.items.length} of ${list.everyone} shown`
    : '';
  if (place.narrowing.sort !== 'waiting') {
    return (
      <div className={styles.rows} data-testid="applicants-list">
        <RecordList title={countOf(list.items.length) + ofAll}>{list.items.map(row)}</RecordList>
      </div>
    );
  }
  const waiting = list.items.filter((item) => item.needs.length > 0);
  const others = list.items.filter((item) => item.needs.length === 0);
  return (
    <div className={styles.rows} data-testid="applicants-list">
      {waiting.length > 0 ? (
        <RecordList title={`${waiting.length} waiting for you${ofAll}`}>
          {waiting.map(row)}
        </RecordList>
      ) : null}
      {others.length > 0 ? (
        <RecordList
          title={waiting.length > 0 ? `${others.length} more` : countOf(others.length) + ofAll}
        >
          {others.map(row)}
        </RecordList>
      ) : null}
    </div>
  );
}

function ApplicantsBoard({ list, place }: { list: ApplicantList; place: ApplicantsPlace }) {
  return (
    <Board
      label="Applicants by stage"
      data-testid="applicants-board"
      columns={APPLICATION_STAGES.map((stage) => {
        const people = list.items.filter((item) => item.stage === stage);
        return {
          key: stage,
          title: STAGE_LABEL[stage],
          count: list.counts[stage],
          isYours: people.some((item) => item.needs.length > 0),
          children: people.map((item) => {
            const [need] = item.needs;
            return (
              <BoardCard
                key={item.applicationId}
                data-testid="applicant-card"
                picture={<Avatar name={item.candidateName} size="sm" />}
                title={
                  <Link href={`/hiring/applications/${item.applicationId}`}>
                    {item.candidateName}
                  </Link>
                }
                lead={<BackgroundLine isYearsOnly background={item.background} />}
                detail={
                  <>
                    <span className={styles.about} data-card>
                      {item.idea}
                    </span>
                    {place.roleId || list.roles.length < 2 ? null : (
                      <span className={styles.forRole}>{item.roleTitle}</span>
                    )}
                  </>
                }
                foot={
                  <>
                    {need ? (
                      <strong>{NEED[need.kind].short}</strong>
                    ) : (
                      <time dateTime={item.receivedAt.toISOString()}>
                        {shortWhen(item.receivedAt)}
                      </time>
                    )}
                    <StageMover isIcon {...item} current={item.stage} />
                  </>
                }
              />
            );
          }),
        };
      })}
    />
  );
}

/**
 * One applicant, to decide on without leaving the list: their idea and the case study behind it,
 * with their email and resume a press away. Nothing here is written by Rolish.
 */
function ApplicantPane({
  application,
  backHref,
}: {
  application: ApplicationDetail;
  backHref: string;
}) {
  const { applicationId, candidateName, stage } = application;
  const full = `/hiring/applications/${applicationId}`;
  const move = nextMove(application.state);
  const headline = headlineOf(application.resumeBody, candidateName);
  const background = backgroundText(backgroundOf(application.resumeBody));
  /** The main button already leads to the conversation. */
  const isReply = move.action && 'href' in move.action && move.action.href === '#messages';
  const isClosed = stage === 'hired' || stage === 'not_moving_forward';
  return (
    <SplitPane
      key={applicationId}
      label={`What ${candidateName} sent`}
      data-testid="applicant-pane"
      back={{ href: backHref, label: 'Applicants' }}
      head={
        <>
          <Avatar name={candidateName} size="lg" />
          <div className={styles.person}>
            <h2>{candidateName}</h2>
            <p>
              {shownName(
                background.length > 0
                  ? background.join(' · ')
                  : (headline ?? application.roleTitle),
              )}
            </p>
            <p className={phone.wide} data-testid="shared-facts">
              {sharedTextInFull(application.shared).join(' · ')}
            </p>
          </div>
          <ButtonLink href={full} size="sm">
            <span className={styles.wide}>Full application</span>
            <span className={styles.phone}>Open</span>
            <Icon name="next" size="sm" />
          </ButtonLink>
        </>
      }
      foot={
        <div className={styles.answer}>
          <TipSlot id="applicant-answer" />
          <div className={styles.foot}>
            <div
              className={`${styles.next} ${move.action ? phone.wide : ''}`}
              data-yours={move.isYours || undefined}
            >
              <b className={phone.wide}>{candidateName}</b>
              <span>
                {move.action && 'stage' in move.action ? (
                  // What they are told by the main button says more than that it is to be decided.
                  <>
                    <span className={`${styles.told} ${phone.wide}`}>
                      They read it at once
                      <Popover label="What they read" isIconOnly>
                        <p>{told(move.action.stage)}</p>
                      </Popover>
                    </span>
                    <span className={phone.phone}>{move.text}</span>
                  </>
                ) : (
                  move.text
                )}
              </span>
            </div>
            <div className={styles.actions} data-tip="applicant-answer">
              {move.action ? (
                <PaneAction applicationId={applicationId} action={move.action} />
              ) : null}
              {isReply ? null : (
                <ButtonLink href={`/hiring/messages?application=${applicationId}`} variant="quiet">
                  Message
                </ButtonLink>
              )}
              {isClosed ? null : (
                <PassButton applicationId={applicationId} candidateName={candidateName} />
              )}
            </div>
          </div>
        </div>
      }
    >
      <div className={styles.read}>
        <DotLine
          className={`${styles.facts} ${phone.wide}`}
          items={[
            application.roleTitle,
            STAGE_LABEL[stage],
            `${SOURCE_TEXT[application.source]}, ${formatDay(application.receivedAt)}`,
          ]}
        />
        <h3>{ideaOf(application)}</h3>
        <Documents
          applicationId={applicationId}
          sent={{
            caseStudyTitle: application.caseStudyTitle,
            caseStudyBody: application.caseStudyBody,
            emailSubject: application.emailSubject,
            emailBody: application.emailBody,
            resumeBody: application.resumeBody,
          }}
        />
      </div>
    </SplitPane>
  );
}

/** The next thing to do: a stage to move to here, or its place on the full application. */
function PaneAction({
  applicationId,
  action,
}: {
  applicationId: number;
  action: NonNullable<NextMove['action']>;
}) {
  if ('stage' in action) {
    return (
      <div>
        <MoveButton applicationId={applicationId} to={action.stage} label={action.label} />
      </div>
    );
  }
  return (
    <ButtonLink variant="primary" href={actionHref(applicationId, action.href)}>
      {action.label}
    </ButtonLink>
  );
}
