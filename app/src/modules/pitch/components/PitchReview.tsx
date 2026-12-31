import Link from 'next/link';
import type { ReactNode } from 'react';
import { JobCard } from '@/components/job-card';
import {
  Art,
  Avatar,
  BackLink,
  Badge,
  ButtonLink,
  Card,
  CompanyMark,
  Icon,
  Popover,
  Stack,
  Said,
  Short,
  Wide,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { shownName } from '@/lib/shown-name';
import {
  addressSourceText,
  claimGroups,
  CLAIM_STATUS_LABEL,
  confidenceText,
  contactHelpText,
  contactOptionLabel,
  factsText,
  followUpText,
  formatDay,
  formatDayTime,
  isReadyForOwnAi,
  nameSourceText,
  planSteps,
  READY_FOR_OWN_AI,
  recipientName,
  STATUS_LABEL,
  STATUS_TONE,
  type PlanStep,
} from '../format';
import { BrokenRules } from '@/modules/email-rules/components';
import { writeNearDay } from '@/lib/india-time';
import { parseStudy, plainStudy } from '@/modules/study/read';
import { freeDay } from '../limits';
import { RECIPIENT_LABELS, SIZE_TIER_LABELS } from '../recipients';
import { DOC_KINDS, type DocKind } from '../schema';
import { DOC_LABELS, PITCH_GENERATIONS_PER_DAY, PITCH_STEPS, SELF_SENT_TEXT } from '../types';
import type {
  ClaimView,
  ContactHelp,
  DocumentView,
  PitchView,
  RecipientView,
  VersionView,
} from '../types';
import {
  AddRecipientForm,
  CopyEmailButton,
  DocumentPanel,
  PitchProgress,
  RecheckButton,
  RecheckRunning,
  RemoveRecipientButton,
  RetryPitchButton,
  SizePicker,
  SomeoneElse,
  SwapFirstButton,
  VoiceIntroToggle,
  type VersionLine,
} from './PitchControls';
import { PitchDownloads } from './PitchDownloads';
import { CaseStudySheet, EmailSheet, ResumeSheet, titleUnit } from './Sheets';
import { StudyReview, StudyTopicChoice } from './StudyReview';
import {
  ApprovalRegion,
  BringToSending,
  FilesToRead,
  GoToQuestion,
  MoreAbout,
  PitchWorkspace,
  RecipientFold,
  SENDING_ID,
  Steps,
  type SidePanel,
  ArrivedNews,
} from './Workspace';
import { isShownOnPage } from '../shown-sources';
import styles from './pitch.module.css';

/** People the candidate knows at the company. `KNOWN_PEOPLE_ID` is where the page lists them. */
export interface KnownThere {
  total: number;
  people: { id: number; name: string; position: string | null }[];
}
export const KNOWN_PEOPLE_ID = 'known-people';
const KNOWN_SHOWN = 3;

/**
 * The pitch as the candidate reviews it: the three documents as they will read, who they
 * go to, what each claim rests on, and approval. Nothing here sends anything by itself.
 * Once it has been sent it is a record: the same words, and nothing to change.
 */
export function PitchReview({
  pitch,
  fromEmail,
  isByHand = false,
  now,
  appliedAt = null,
  isSending = false,
  hasFailed = false,
  sendSlot,
  ownWay,
  aside,
  below,
  known = null,
  logo,
  areSourcesShown = false,
  apply = null,
  tooSoon = null,
  applyOnPage = null,
  sendAct = null,
  ownWriting = null,
}: {
  pitch: PitchView;
  logo?: string | null;
  /** The page the email links to shows, or will show, where its facts about the company were read. */
  areSourcesShown?: boolean;
  /** The role takes applications through Rolish: that is the way, and email is the other one. */
  apply?: ApplyRoute | null;
  /** Somebody it would go to has had all the pitches one address may for now: why, and until when. */
  tooSoon?: { from: Date; text: string } | null;
  /**
   * "Apply on their page with this pitch": the way on while there is nobody to write to. Owned by
   * outreach. Null where the company gives no page to apply on.
   */
  applyOnPage?: ReactNode;
  /** When the candidate applied with this pitch through Rolish, if they did. */
  appliedAt?: Date | null;
  /** The address it goes from. Null while no mailbox is connected: it is not known yet. */
  fromEmail: string | null;
  /** Rolish sends nothing itself: it goes from their own email, with no page and no follow-ups. */
  isByHand?: boolean;
  now: Date;
  /** The email is on its way, or may be: nothing about the pitch can change. */
  isSending?: boolean;
  /** The last try to send it did not work. */
  hasFailed?: boolean;
  /**
   * What became of sending it: on its way, gone, or why it did not go. Owned by outreach, first
   * on the page. Nothing in it while there is nothing to say.
   */
  sendSlot?: ReactNode;
  /** The button that sends it, with the sheet it opens. Owned by outreach. Null: it cannot go. */
  sendAct?: ReactNode;
  /** For one that has not gone: sent another way, or thrown away. Owned by outreach. */
  ownWay?: ReactNode;
  /** While it waits for the person's own AI: the brief to hand over, and the answer to take in. */
  ownWriting?: ReactNode;
  /** At the end of the panel, such as pay. */
  aside?: ReactNode;
  /** Under the documents, such as people the candidate knows there. */
  below?: ReactNode;
  /** The candidate's own connections at the company, listed in full in `below`. */
  known?: KnownThere | null;
}) {
  const isSent = pitch.sentAt !== null;
  const isSelfSent = pitch.selfSent !== null;
  // The hiring team has it on Rolish and no email went: a record, like one that was sent.
  const isApplied = appliedAt !== null && !isSent && !isSelfSent;
  const isLocked = isSent || isSelfSent || isApplied || isSending;
  const canChange = !isLocked && pitch.checkStatus !== 'running';
  // While it is being written, or did not finish, there is nothing to read or approve yet.
  const documents = ['drafting', 'failed'].includes(pitch.status) ? null : pitch.documents;
  const hasWords = documents !== null;
  // It is written, and the one thing left is a day to come.
  const goesFrom = !isLocked && !apply ? (tooSoon?.from ?? null) : null;
  const panels: SidePanel[] = [
    {
      key: 'proof',
      icon: 'shield',
      label: 'Proof',
      title: 'What each claim rests on',
      isYours: !isLocked && pitch.counts.notChecked + pitch.counts.flagged > 0,
      content: <ProofPanel pitch={pitch} isLocked={isLocked} areSourcesShown={areSourcesShown} />,
    },
    {
      key: 'files',
      icon: 'file',
      label: 'Files',
      title: apply || isApplied ? 'What goes with your pitch' : 'What goes with the email',
      content: <FilesPanel pitch={pitch} canChange={canChange} isLocked={isLocked} />,
    },
    ...(aside
      ? [
          {
            key: 'pay' as const,
            icon: 'rupee' as const,
            label: 'Pay',
            title: pitch.role.isDirect ? 'Pay for this work' : 'Pay for this role',
            content: <div className={styles.bareCard}>{aside}</div>,
          },
        ]
      : []),
  ];
  const files = documents && !isLocked ? [documents.caseStudy, documents.resume] : [];
  // With somebody to write to there is one line. Without, what is missing stands open.
  const isPeopleNeeded = !isLocked && !applyOnPage && !pitch.plan.to;
  return (
    <PitchWorkspace
      pitchId={pitch.id}
      files={files.map(({ kind, versionNo }) => ({ kind, versionNo }))}
    >
      <BringToSending
        stage={isSent ? 'sent' : isSending ? 'sending' : hasFailed ? 'failed' : 'review'}
      />
      <Stack className={phone.sections}>
        <Head
          pitch={pitch}
          appliedAt={appliedAt}
          logo={logo}
          isBare={!hasWords && pitch.status !== 'drafting'}
          goesFrom={goesFrom}
          isSending={isSending && !isSent}
        />
        {hasWords && sendSlot && !isApplied && !isSelfSent ? (
          <section
            id={SENDING_ID}
            className={styles.sending}
            aria-label={isSent ? 'Sent' : 'Sending'}
            data-testid="send-status"
          >
            {sendSlot}
          </section>
        ) : null}
        {documents ? (
          <Steps>
            {/* Who Rolish would have written to says nothing about one that went another way. */}
            {isSelfSent || isApplied ? null : isLocked ? (
              <Step no={null} title={isSent ? 'Who got it' : PITCH_STEPS[0]}>
                <div className={styles.to} data-testid="recipients" id="recipients">
                  <PeoplePanel pitch={pitch} now={now} isLocked known={known} isOnRolish={false} />
                </div>
              </Step>
            ) : apply ? (
              <Step no={1} title={PITCH_STEPS[0]}>
                <RecipientFold
                  label="By email instead"
                  openLabel="Close"
                  testId="by-email"
                  line={
                    <p className={styles.toWho} data-testid="mail-to">
                      <CompanyMark name={pitch.company.name} size="sm" logo={logo} />
                      <span>
                        <b>Their hiring team, on Rolish</b>
                        <Wide>They take applications here.</Wide>
                      </span>
                    </p>
                  }
                >
                  {tooSoon ? <p className={styles.section}>{tooSoon.text}</p> : null}
                  <PeoplePanel
                    pitch={pitch}
                    now={now}
                    isLocked={false}
                    known={known}
                    isOnRolish
                    isByHand={isByHand}
                  />
                  {tooSoon ? null : <EmailInstead pitch={pitch} sendAct={sendAct} />}
                </RecipientFold>
              </Step>
            ) : (
              <Step no={1} title={PITCH_STEPS[0]}>
                <RecipientFold
                  label={pitch.plan.to && !pitch.contactHelp ? 'Change' : 'Add someone'}
                  openTitle={pitch.plan.to ? 'Everyone on this pitch' : undefined}
                  isNeeded={isPeopleNeeded}
                  line={
                    <Recipients pitch={pitch} hasPage={applyOnPage !== null} isByHand={isByHand} />
                  }
                  aside={<SwapFirst pitch={pitch} />}
                  hint={
                    pitch.contactHelp && pitch.plan.to && !apply
                      ? contactHelpText(pitch.contactHelp, true)
                      : null
                  }
                >
                  <PeoplePanel
                    isByHand={isByHand}
                    pitch={pitch}
                    now={now}
                    isLocked={false}
                    known={known}
                    isOnRolish={false}
                    hasPageButton={applyOnPage !== null}
                  />
                </RecipientFold>
              </Step>
            )}
            <Step
              no={isLocked ? null : 2}
              title={isLocked ? 'Your pitch' : PITCH_STEPS[1]}
              beside={<FilesToRead />}
            >
              <Documents
                pitch={pitch}
                documents={documents}
                fromEmail={fromEmail}
                isByHand={isByHand}
                canChange={canChange}
                isLocked={isLocked}
                areSourcesShown={areSourcesShown}
                isOnRolish={isApplied || (apply !== null && !isLocked)}
              />
              <MoreAbout panels={panels}>{ownWay}</MoreAbout>
            </Step>
            {isApplied ? (
              <AppliedBar pitch={pitch} appliedAt={appliedAt} />
            ) : isLocked ? null : apply ? (
              <ApplyBar pitch={pitch} apply={apply} />
            ) : (
              <SendingBar
                pitch={pitch}
                tooSoon={tooSoon}
                applyOnPage={applyOnPage}
                sendAct={sendAct}
              />
            )}
          </Steps>
        ) : isReadyForOwnAi(pitch) ? (
          ownWriting
        ) : pitch.status === 'drafting' ? (
          <PitchProgress
            pitchId={pitch.id}
            stage={pitch.stage}
            startedAtMs={pitch.draftingSince.getTime()}
            companyName={pitch.company.name}
            roleTitle={pitch.role.title}
            isDirect={pitch.role.isDirect}
            isForOwnAi={pitch.writer === 'own_ai'}
          />
        ) : pitch.status === 'failed' ? (
          <Trouble pitch={pitch} logo={logo} title="The draft did not finish">
            <p role="alert" data-testid="pitch-failure">
              {pitch.failure ?? 'Drafting did not work.'}
            </p>
          </Trouble>
        ) : (
          <Trouble
            pitch={pitch}
            logo={logo}
            title="We could not load this draft"
            testId="pitch-unreadable"
          >
            <p>
              {pitch.partDocuments?.length
                ? 'Some of its text is missing on our side, so it cannot be sent. The rest is below.'
                : 'Some of its text is missing on our side, so there is nothing to send.'}
            </p>
          </Trouble>
        )}
        {!hasWords && pitch.status !== 'drafting'
          ? pitch.partDocuments?.map((doc) => (
              <Card key={doc.kind} title={DOC_LABELS[doc.kind]} data-testid="part-document">
                <div className={styles.part}>
                  {doc.title ? <h3>{doc.title}</h3> : null}
                  <p>{plainStudy(doc.body)}</p>
                </div>
              </Card>
            ))
          : null}
        <div className={styles.after} data-ways={hasWords ? undefined : ''}>
          {hasWords ? below : ownWay}
        </div>
      </Stack>
    </PitchWorkspace>
  );
}

/** One of the three steps. `no` is null once it has gone: there is nothing left to do then. */
function Step({
  no,
  title,
  beside,
  children,
}: {
  no: number | null;
  title: string;
  /** At the end of the line of its name. */
  beside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.step} aria-label={title}>
      <div className={styles.stepLine}>
        <h2 className={styles.stepHead}>
          {no === null ? null : <span aria-hidden="true">{no}</span>}
          {title}
        </h2>
        {beside}
      </div>
      {children}
    </section>
  );
}

/** One press puts the person who has the copy first. */
function SwapFirst({ pitch }: { pitch: PitchView }) {
  const { to, cc } = pitch.plan;
  if (!to || !cc) return null;
  return (
    <SwapFirstButton
      pitchId={pitch.id}
      recipientId={cc.id}
      name={recipientName(cc)}
      disabled={pitch.checkStatus === 'running'}
    />
  );
}

/** Who gets the first email, on one line: the name, the address, and who is copied. */
function Recipients({
  pitch: { plan, company },
  hasPage,
  isByHand,
}: {
  pitch: PitchView;
  hasPage: boolean;
  isByHand: boolean;
}) {
  if (!plan.to)
    return (
      <p className={styles.toWho} data-testid="mail-to">
        <span>
          <b>
            {hasPage ? (
              <>
                Their <Said>own application </Said>page
              </>
            ) : (
              'Nobody yet'
            )}
          </b>
          <span>
            {hasPage ? (
              <>
                No address<Said> for {shownName(company.name)}</Said> yet
              </>
            ) : (
              <Wide>Choose who gets this at {shownName(company.name)}.</Wide>
            )}
          </span>
        </span>
      </p>
    );
  const { to, cc, followUps } = plan;
  const later = isByHand ? 0 : followUps.length;
  return (
    <p className={styles.toWho} data-testid="mail-to">
      <Avatar name={recipientName(to)} size="sm" />
      <span>
        <b>{recipientName(to)}</b>
        <span>{to.email}</span>
        {to.emailSource === 'finder' && !to.isEmailVerified ? (
          <Badge tone="amber">Not verified</Badge>
        ) : null}
        {cc || later > 0 ? (
          <small>
            {[
              cc ? `Copy to ${recipientName(cc)}` : null,
              later > 0 ? `${later} planned follow-up${later === 1 ? '' : 's'}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        ) : null}
      </span>
    </p>
  );
}

function Head({
  pitch,
  appliedAt,
  logo,
  isBare,
  goesFrom,
  isSending,
}: {
  pitch: PitchView;
  appliedAt: Date | null;
  logo?: string | null;
  /** The job stands on a card of its own below. */
  isBare: boolean;
  /** Nobody it goes to can be written to before this day. */
  goesFrom: Date | null;
  isSending: boolean;
}) {
  if (isBare)
    return (
      <header className={styles.head}>
        <BackLink href="/tracker" label="Applications" />
        <h1 className="visually-hidden">Pitch for {pitch.role.title}</h1>
      </header>
    );
  // On a phone the steps below say it, and the room goes to the email.
  const isInSteps =
    pitch.role.isOpen && !appliedAt && !pitch.sentAt && !pitch.selfSent && !isSending;
  return (
    // As wide as what stands under it: the page being written takes the whole width.
    <header className={styles.head} data-wide={pitch.status === 'drafting' || undefined}>
      <BackLink href="/tracker" label="Applications" />
      <div className={styles.headIn}>
        <CompanyMark name={pitch.company.name} size="lg" logo={logo} />
        <div className={styles.headText}>
          <h1>
            <span className="visually-hidden">Pitch for </span>
            {pitch.role.title}
          </h1>
          <p>
            {shownName(pitch.company.name)} ·{' '}
            {pitch.role.isDirect ? (
              'No posted job'
            ) : (
              <Link href={`/matches/${pitch.role.id}`}>See the job</Link>
            )}
            {pitch.sentAt ? (
              <>
                {' '}
                · <Link href={`/tracker/${pitch.id}`}>Replies and follow-ups</Link>
              </>
            ) : null}
          </p>
        </div>
        <div className={styles.headState} data-in-steps={isInSteps || undefined}>
          {!pitch.role.isOpen ? (
            <Badge tone="red">
              {pitch.role.isPrivate ? 'Removed from your jobs' : 'Role no longer listed'}
            </Badge>
          ) : null}
          {appliedAt ? <Badge tone="indigo">Applied through Rolish</Badge> : null}
          {pitch.sentAt ? (
            <Badge tone="green">
              <span data-testid="pitch-status">Sent {formatDay(pitch.sentAt)}</span>
            </Badge>
          ) : pitch.selfSent ? (
            <Badge tone="indigo">
              <span data-testid="pitch-status">Sent by you</span>
            </Badge>
          ) : // A review is no longer waited for once the pitch has gone to the hiring team.
          appliedAt ? null : isSending ? (
            <Badge tone="indigo">
              <span data-testid="pitch-status">Sending</span>
            </Badge>
          ) : goesFrom ? (
            <Badge tone="amber">
              <span data-testid="pitch-status">Can go from {freeDay(goesFrom)}</span>
            </Badge>
          ) : (
            <Badge tone={STATUS_TONE[pitch.status]}>
              <span data-testid="pitch-status">
                {isReadyForOwnAi(pitch) ? READY_FOR_OWN_AI : STATUS_LABEL[pitch.status]}
              </span>
            </Badge>
          )}
        </div>
      </div>
      {pitch.selfSent ? (
        <p className={styles.headNote}>
          You sent this yourself {SELF_SENT_TEXT[pitch.selfSent.via]} on{' '}
          {writeNearDay(pitch.selfSent.on)}. Rolish did not send it. It is kept as it was then.{' '}
          <Link href={`/tracker/${pitch.id}`}>Follow this application</Link>
        </p>
      ) : appliedAt && !pitch.sentAt ? (
        <p className={styles.headNote}>
          The hiring team has had this pitch since {formatDay(appliedAt)}. It is kept as it was, so
          it can no longer be changed. <Link href={`/apply/${pitch.id}`}>See what you sent</Link>
        </p>
      ) : null}
    </header>
  );
}

/** Nothing to read, for whatever reason: which job it was for, what happened, one way on. */
function Trouble({
  pitch,
  logo,
  title,
  testId,
  children,
}: {
  pitch: PitchView;
  logo?: string | null;
  title: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.trouble} data-testid={testId}>
      <Art name="draft" size="lg" />
      <h2>{title}</h2>
      {children}
      <div className={styles.troubleJob}>
        <JobCard
          as="div"
          look="inset"
          level={null}
          company={pitch.company.name}
          logo={logo}
          title={
            pitch.role.isDirect ? (
              pitch.role.title
            ) : (
              <Link href={`/matches/${pitch.role.id}`}>{pitch.role.title}</Link>
            )
          }
          status={
            <Badge tone={STATUS_TONE[pitch.status]}>
              <span data-testid="pitch-status">{STATUS_LABEL[pitch.status]}</span>
            </Badge>
          }
        />
      </div>
      <div className={styles.troubleAct}>
        {pitch.status === 'approved' && !pitch.role.isDirect ? (
          <ButtonLink href={`/matches/${pitch.role.id}`} variant="primary">
            See the job
          </ButtonLink>
        ) : (
          <RetryPitchButton pitchId={pitch.id} writer={pitch.writer} />
        )}
      </div>
      {pitch.status === 'approved' ? null : (
        <p className={styles.small}>It counts as one of your drafts for today.</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// The documents
// ---------------------------------------------------------------------------

function Documents({
  pitch,
  documents: { email, caseStudy, resume },
  fromEmail,
  isByHand,
  canChange,
  isLocked,
  areSourcesShown,
  isOnRolish,
}: {
  pitch: PitchView;
  documents: NonNullable<PitchView['documents']>;
  fromEmail: string | null;
  isByHand: boolean;
  canChange: boolean;
  isLocked: boolean;
  areSourcesShown: boolean;
  /** It goes, or went, to the hiring team on Rolish: no address, no added line, no page. */
  isOnRolish: boolean;
}) {
  const { plan, voice } = pitch;
  const isStudy = parseStudy(caseStudy.body) !== null;
  const hasNotes =
    areSourcesShown &&
    pitch.claims.some((claim) => isShownOnPage(claim, pitch.company.websiteDomain));
  const notBacked = (doc: DocumentView) =>
    pitch.claims.filter((claim) => claim.doc === doc.kind && claim.status !== 'supported').length;
  const common = (doc: DocumentView) => ({
    pitchId: pitch.id,
    kind: doc.kind,
    title: doc.title,
    body: doc.body,
    subtitle: docSubtitle(doc, notBacked(doc), pitch.writer === 'own_ai'),
    toCheck: doc.notCheckedCount + notBacked(doc),
    versions: versionLines(doc.versions),
    canEdit: canChange,
  });
  return (
    <>
      {pitch.checkStatus === 'running' && !isLocked ? <RecheckRunning pitchId={pitch.id} /> : null}
      {pitch.approval.voidedAt && pitch.status !== 'approved' ? (
        <p className={styles.notice} role="status" data-testid="approval-voided">
          <Icon name="alert" size="sm" />
          <span>
            You changed this pitch after you said it could go, so it was not sent. Read it again
            before you send it.
          </span>
        </p>
      ) : null}
      {pitch.failure && !isLocked ? (
        <p className={styles.notice} role="status" data-testid="rewrite-failed">
          <Icon name="alert" size="sm" />
          <span>{pitch.failure}</span>
        </p>
      ) : null}
      {!isLocked && [email, caseStudy, resume].some((doc) => doc.author === 'own_ai') ? (
        <p className={`${styles.notice} ${styles.info}`} role="note" data-testid="own-ai-note">
          <Icon name="info" size="sm" />
          <span>
            <ArrivedNews />
            Your own AI wrote this.{' '}
            <Wide>
              A program looked for the quote behind each fact. It cannot judge meaning, and it marks
              what it was unsure of as not checked.{' '}
            </Wide>
            Read it closely.
          </span>
        </p>
      ) : null}
      <div className={styles.document}>
        <DocumentPanel {...common(email)}>
          {isLocked || pitch.brokenRules.length === 0 ? null : (
            <div className={styles.onSheet}>
              <BrokenRules broken={pitch.brokenRules} />
            </div>
          )}
          <EmailSheet
            subject={titleUnit(email)}
            blocks={email.blocks}
            addedLine={
              pitch.sentAt || pitch.selfSent || isOnRolish || isByHand
                ? null
                : 'Rolish adds one line here when you send: “The case study is also online:” and a link to it.'
            }
            // Before it goes, who gets it is the step above. Afterwards the letter says it.
            lines={
              pitch.sentAt || (isLocked && !pitch.selfSent && !isOnRolish)
                ? [
                    { label: 'From', value: fromEmail ?? 'Your own mailbox' },
                    ...(plan.to
                      ? [{ label: 'To', testId: 'mail-to', value: <Person recipient={plan.to} /> }]
                      : []),
                    ...(plan.cc ? [{ label: 'CC', value: <Person recipient={plan.cc} /> }] : []),
                  ]
                : []
            }
          >
            {voice.isIncluded ? (
              <p className={styles.withVoice}>
                <Icon name="mic" size="sm" />
                Your voice intro ({seconds(voice.durationSeconds)}){' '}
                {isOnRolish ? 'goes with it.' : 'plays on the page the email links to.'}
              </p>
            ) : null}
          </EmailSheet>
        </DocumentPanel>
        <div role="group" aria-label={isOnRolish ? 'Goes with it' : 'Attached to this email'}>
          <DocumentPanel {...common(caseStudy)} isEditedInPlace={isStudy}>
            {pitch.topics && !isLocked ? (
              <StudyTopicChoice
                pitchId={pitch.id}
                topics={pitch.topics}
                perDay={PITCH_GENERATIONS_PER_DAY}
                isForOwnAi={pitch.writer === 'own_ai'}
                canChange={canChange}
              />
            ) : null}
            {isStudy ? (
              <StudyReview
                pitchId={pitch.id}
                title={titleUnit(caseStudy)}
                body={caseStudy.body}
                units={caseStudy.blocks.flat()}
                versionNo={caseStudy.versionNo}
                canEdit={canChange}
              />
            ) : (
              <CaseStudySheet title={titleUnit(caseStudy)} blocks={caseStudy.blocks} />
            )}
            {hasNotes ? (
              <p className={styles.underSheet} data-testid="page-notes">
                <Wide>
                  The page also shows where each fact about {shownName(pitch.company.name)} was
                  read.{' '}
                </Wide>
                <Short>The page shows its sources. </Short>
                <a href="#claims">See which</a>
              </p>
            ) : null}
          </DocumentPanel>
          <DocumentPanel {...common(resume)}>
            <ResumeSheet
              body={resume.body}
              units={resume.blocks.flat()}
              // On Rolish they answer there: how to reach the candidate is not passed on.
              contact={isOnRolish ? [] : pitch.resumeContact}
            />
            {pitch.sentAt || isOnRolish ? null : (
              <p className={styles.underSheet}>
                <Wide>How to reach you comes from your Resume page. </Wide>
                <Short>Your contact details. </Short>
                <Link href="/resume#contact">
                  Change it<Said> there</Said>
                </Link>
              </p>
            )}
          </DocumentPanel>
        </div>
      </div>
    </>
  );
}

const seconds = (value: number | null) =>
  value === null ? '' : `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;

const WRITTEN_BY: Record<DocumentView['author'], string> = {
  ai: 'Drafted by AI',
  own_ai: 'Written by your AI',
  candidate: 'Edited by you',
};

function docSubtitle(doc: DocumentView, notBacked: number, isByRule: boolean): ReactNode {
  const who = WRITTEN_BY[doc.author];
  const from = doc.kind === 'resume' ? ' from your profile, nothing added' : '';
  const open = [
    doc.notCheckedCount > 0 ? `${doc.notCheckedCount} not checked` : null,
    notBacked > 0 ? `${notBacked} not backed` : null,
  ].filter(Boolean);
  if (open.length > 0) return [who, ...open].join(' · ');
  // Nobody judged what a quote means where only a program looked.
  return (
    <>
      {who}
      <Said>
        {doc.author === 'ai' ? from : ''} · {isByRule ? 'every quote found' : 'every claim checked'}
      </Said>
    </>
  );
}

const VERSION_BY: Record<VersionView['author'], string> = {
  ai: 'AI draft',
  own_ai: 'your AI',
  candidate: 'you',
};

function versionLines(versions: VersionView[]): VersionLine[] {
  return versions.map((version) => ({
    versionNo: version.versionNo,
    label: `Version ${version.versionNo} · ${VERSION_BY[version.author]} · ${formatDayTime(version.createdAt)}`,
    note:
      version.restoredFromVersion !== null
        ? `restored from version ${version.restoredFromVersion}`
        : null,
  }));
}

/** A person in the To line of a letter that went. */
function Person({ recipient }: { recipient: RecipientView }) {
  return (
    <span className={styles.chip}>
      <Avatar name={recipientName(recipient)} size="sm" />
      <b>{recipientName(recipient)}</b>
      <span>{recipient.email}</span>
    </span>
  );
}

/** What travels with the email, to keep a copy of; and the voice, which is theirs to add. */
function FilesPanel({
  pitch,
  canChange,
  isLocked,
}: {
  pitch: PitchView;
  canChange: boolean;
  isLocked: boolean;
}) {
  const { voice } = pitch;
  return (
    <div className={styles.files}>
      <PitchDownloads pitchId={pitch.id} />
      <div className={styles.section}>
        {isLocked ? (
          <p>
            {voice.isIncluded ? 'Your voice intro is included.' : 'No voice intro is included.'}
          </p>
        ) : voice.isAvailable ? (
          <VoiceIntroToggle
            pitchId={pitch.id}
            included={voice.isIncluded}
            disabled={!canChange}
            lengthText={seconds(voice.durationSeconds)}
          />
        ) : (
          <p>
            You can add a voice intro. <Link href="/profile">Record one on your profile</Link>
          </p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Who it goes to
// ---------------------------------------------------------------------------

const SLOT_LABEL = { to: 'First email · To', cc: 'First email · Copy' };

function slotText(
  step: PlanStep | undefined,
  recipient: RecipientView,
  isSkipped: boolean,
  isSent: boolean,
): string {
  if (step?.slot === 'follow_up') {
    const day = `Follow-up · day ${step.afterDays}`;
    return isSent ? day : `${day}, about ${formatDay(step.plannedFor)}`;
  }
  if (step) return SLOT_LABEL[step.slot as 'to' | 'cc'];
  if (isSkipped) return 'Not written to at a company this size';
  return 'Needs an address before they can be written to';
}

function PeoplePanel({
  pitch,
  isByHand = false,
  now,
  isLocked,
  known,
  isOnRolish,
  hasPageButton = false,
}: {
  pitch: PitchView;
  now: Date;
  /** They send it themselves, so nothing follows by itself. */
  isByHand?: boolean;
  /** The main button of the page leads to their own page already. */
  hasPageButton?: boolean;
  /** The role takes applications here, so its own page is not a way to offer. */
  isOnRolish: boolean;
  known: KnownThere | null;
  /** Sent, or on its way: who it went to, with nothing to change. */
  isLocked: boolean;
}) {
  const { plan } = pitch;
  const isChecking = pitch.checkStatus === 'running';
  const steps = planSteps(plan, pitch.sentAt ?? now);
  const stepOf = new Map(steps.map((step) => [step.recipient.id, step]));
  const placed = steps.map((step) => step.recipient);
  // In the order they are written to; the rest after them, and not at all once it is sent.
  const people = isLocked
    ? placed
    : [...placed, ...pitch.recipients.filter((recipient) => !stepOf.has(recipient.id))];
  return (
    <>
      {isLocked || people.length < 2 ? null : (
        <p className={styles.lead}>
          The first person gets the email, the second a copy.
          {isByHand ? null : ' The rest only as follow-ups you approve.'}
        </p>
      )}
      {people.length > 0 ? (
        <ul className={styles.people} aria-label="Who this pitch goes to">
          {people.map((recipient) => (
            <li key={recipient.id} data-testid="recipient">
              <Avatar name={recipientName(recipient)} size="sm" />
              <div className={styles.whom}>
                <p className={styles.person}>
                  {recipientName(recipient)}{' '}
                  <span className={styles.slot} data-testid="recipient-slot">
                    {slotText(
                      stepOf.get(recipient.id),
                      recipient,
                      plan.skipped.includes(recipient.type),
                      isLocked,
                    )}
                  </span>
                </p>
                <p className={styles.address}>
                  {recipient.email ?? 'No address yet'}
                  {recipient.emailSource === 'finder' && !recipient.isEmailVerified ? (
                    <>
                      {' '}
                      <Badge tone="amber">Not verified</Badge>
                    </>
                  ) : null}
                </p>
                {!isLocked && recipient.nameSource === 'finder' ? (
                  <SomeoneElse pitchId={pitch.id} type={recipient.type} disabled={isChecking} />
                ) : null}
              </div>
              {!isLocked && plan.cc?.id === recipient.id ? (
                <div className={styles.swap}>
                  <SwapFirstButton
                    pitchId={pitch.id}
                    recipientId={recipient.id}
                    name={recipientName(recipient)}
                    disabled={isChecking}
                  />
                </div>
              ) : null}
              <div className={styles.personActs}>
                <Popover
                  isIconOnly
                  label={`How we found ${recipientName(recipient)}`}
                  title={RECIPIENT_LABELS[recipient.type]}
                >
                  <p data-testid="recipient-sources">
                    {nameSourceText(recipient) ? `Name: ${nameSourceText(recipient)}. ` : ''}
                    Address: {addressSourceText(recipient)}.
                    {recipient.emailSource !== 'candidate' && confidenceText(recipient)
                      ? ` ${confidenceText(recipient)}.`
                      : ''}
                  </p>
                </Popover>
                {isLocked ? null : (
                  <RemoveRecipientButton
                    pitchId={pitch.id}
                    recipientId={recipient.id}
                    name={recipientName(recipient)}
                    disabled={isChecking}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {isLocked ? null : (
        <>
          <div className={styles.section}>
            {pitch.contactHelp ? (
              <>
                {known && known.total > 0 ? (
                  <PeopleYouKnow
                    known={known}
                    companyName={pitch.company.name}
                    isDirect={pitch.role.isDirect}
                  />
                ) : null}
                <ContactHelpBox help={pitch.contactHelp} pitch={pitch} />
              </>
            ) : null}
            <div className={styles.ways}>
              <AddRecipientForm
                pitchId={pitch.id}
                disabled={isChecking}
                isFinderOff={pitch.contactHelp?.reason === 'finder_off'}
              />
              {pitch.contactHelp ? (
                <OtherWays help={pitch.contactHelp} hasPage={!isOnRolish && !hasPageButton} />
              ) : null}
            </div>
            {plan.missing.length > 0 ? (
              <p className={styles.small} data-testid="recipients-missing">
                Not known yet:{' '}
                {plan.missing.map((type) => RECIPIENT_LABELS[type].toLowerCase()).join(', ')}. We
                never make up a name.
              </p>
            ) : null}
            {pitch.sizeTierSource === 'company' && pitch.sizeTier ? (
              <p className={styles.small}>
                {pitch.company.sizeBand
                  ? `${shownName(pitch.company.name)} has ${pitch.company.sizeBand} people`
                  : SIZE_TIER_LABELS[pitch.sizeTier]}
                , from the company facts on file. The size sets this order.
              </p>
            ) : people.length > 1 ? (
              // Never asked and never in the way: theirs to say, if they know.
              <SizePicker pitchId={pitch.id} tier={pitch.sizeTier} disabled={isChecking} />
            ) : null}
          </div>
          {plan.to && !isByHand ? (
            <div className={styles.section} data-testid="plan">
              <p className={styles.small}>{followUpText(plan, now)}</p>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}

/** No address yet, but somebody inside: the best way in, so it comes first. */
function PeopleYouKnow({
  known,
  companyName,
  isDirect,
}: {
  known: KnownThere;
  companyName: string;
  isDirect: boolean;
}) {
  const shown = known.people.slice(0, KNOWN_SHOWN);
  return (
    <div className={styles.nobody} data-testid="known-there">
      <h3>
        You know {known.total.toLocaleString('en-IN')} {known.total === 1 ? 'person' : 'people'} at{' '}
        {shownName(companyName)}
      </h3>
      <ul>
        {shown.map((person) => (
          <li key={person.id}>
            <b>{person.name}</b>
            {person.position ? `, ${person.position}` : ''}
          </li>
        ))}
      </ul>
      <p>
        {known.total > shown.length
          ? `And ${(known.total - shown.length).toLocaleString('en-IN')} more. `
          : ''}
        {isDirect
          ? 'Ask who leads this work, or if they can pass your pitch on.'
          : 'Ask who is hiring for this role, or if they can pass your pitch on.'}
      </p>
      <div>
        <ButtonLink size="sm" href={`#${KNOWN_PEOPLE_ID}`}>
          Write them a note
        </ButtonLink>
      </div>
    </div>
  );
}

/** Nobody to write to by name: said plainly, with the inbox the company gives where it has one. */
function ContactHelpBox({ help, pitch }: { help: ContactHelp; pitch: PitchView }) {
  const taken = new Set(pitch.recipients.map((recipient) => recipient.email));
  const inbox = help.options.find((option) => option.kind === 'careers_inbox');
  return (
    <div className={styles.nobody} data-testid="nobody-found">
      <h3>Nobody to write to by name yet</h3>
      <p>
        {contactHelpText(help, taken.size > 0)}
        {inbox?.kind === 'careers_inbox' && !taken.has(inbox.email) ? (
          <>
            {' '}
            {contactOptionLabel(inbox)}: <b>{inbox.email}</b>
          </>
        ) : null}
      </p>
    </div>
  );
}

/** What else they can do with these words, beside adding somebody. */
function OtherWays({ help, hasPage }: { help: ContactHelp; hasPage: boolean }) {
  return help.options.map((option) =>
    option.kind === 'apply_link' && hasPage ? (
      <ButtonLink
        key={option.kind}
        size="sm"
        variant="quiet"
        href={option.url}
        target="_blank"
        rel="noopener noreferrer"
        prefetch={false}
      >
        Open the application page
        <Icon name="external" size="sm" />
        <span className="visually-hidden"> (opens in a new tab)</span>
      </ButtonLink>
    ) : option.kind === 'copy_text' ? (
      <CopyEmailButton key={option.kind} text={`${option.subject}\n\n${option.body}`} />
    ) : null,
  );
}

// ---------------------------------------------------------------------------
// Claims and their evidence
// ---------------------------------------------------------------------------

const DOC_NAME: Record<DocKind, string> = {
  email: 'email',
  case_study: 'case study',
  resume: 'resume',
};

function ProofPanel({
  pitch,
  isLocked,
  areSourcesShown,
}: {
  pitch: PitchView;
  isLocked: boolean;
  areSourcesShown: boolean;
}) {
  const { counts } = pitch;
  const isOwn = pitch.writer === 'own_ai';
  // A page only their AI read stays unchecked, however often we look.
  const hasEdits =
    !isOwn ||
    Object.values(pitch.documents ?? {}).some(
      (doc) => doc.author === 'candidate' && doc.notCheckedCount > 0,
    );
  const needsCheck =
    !isLocked && ((counts.notChecked > 0 && hasEdits) || pitch.checkStatus === 'failed');
  return (
    <div data-testid="claims" id="claims">
      <div className={styles.counts}>
        <p className={styles.factCount} data-testid="fact-count">
          <Icon name="check" size="sm" />
          In all three documents: {factsText(pitch.claims, shownName(pitch.company.name))}
        </p>
        {counts.flagged > 0 ? (
          <Badge tone="red">
            <span data-testid="count-flagged">{counts.flagged} not backed</span>
          </Badge>
        ) : null}
        {counts.notChecked > 0 ? (
          <Badge tone="amber">
            <span data-testid="count-not-checked">
              {counts.notChecked} {counts.notChecked === 1 ? 'sentence' : 'sentences'} not checked
            </span>
          </Badge>
        ) : null}
      </div>
      {needsCheck && pitch.checkStatus !== 'running' ? (
        <div className={styles.section}>
          {pitch.checkStatus === 'failed' ? (
            <p className={`${styles.notice} ${styles.bad}`} role="alert">
              <Icon name="alert" size="sm" />
              <span>The last re-check did not finish. Your text is unchanged.</span>
            </p>
          ) : (
            <p className={styles.small}>
              What you changed has not been checked against your profile and the sources.
            </p>
          )}
          <div>
            <RecheckButton
              pitchId={pitch.id}
              label={
                pitch.checkStatus === 'failed' ? 'Try the re-check again' : 'Re-check my edits'
              }
            />
          </div>
        </div>
      ) : null}
      {DOC_KINDS.map((kind) => (
        <section key={kind} aria-label={`In the ${DOC_NAME[kind]}`}>
          <h3 className={styles.docHead}>{DOC_LABELS[kind]}</h3>
          <ClaimList
            kind={kind}
            claims={pitch.claims.filter((claim) => claim.doc === kind)}
            isShown={(claim) =>
              areSourcesShown && isShownOnPage(claim, pitch.company.websiteDomain)
            }
          />
        </section>
      ))}
      {pitch.ownPages.length > 0 ? <OwnPages pages={pitch.ownPages} /> : null}
      <div className={styles.how}>
        <Popover label="How this is checked">
          {isOwn ? (
            <>
              <p>
                Your AI gave a quote for each fact. A program found each quote, word for word, in
                your profile, the job post or a page we read, and compared its figures, employers
                and strong words with the sentence.
              </p>
              <p>
                It cannot judge meaning, and no second AI looked. Plans and opinions (“I would…”)
                are yours and are not claims.
              </p>
            </>
          ) : (
            <p>
              Each quote was found, word for word, in the source by a program, not by the AI. A
              second AI pass then judged whether the quote backs the claim. Plans and opinions (“I
              would…”) are yours and are not claims.
            </p>
          )}
          {pitch.research ? (
            <p>
              {pitch.research.pages.length > 0
                ? `Company pages read on ${formatDay(pitch.research.fetchedAt)}: ${pitch.research.pages.length}.`
                : 'The company’s website could not be read, so nothing about the company comes from it.'}
            </p>
          ) : null}
        </Popover>
      </div>
    </div>
  );
}

/** What the person's own AI says it read. We did not, so the person is asked to look. */
function OwnPages({ pages }: { pages: PitchView['ownPages'] }) {
  return (
    <section aria-label="Pages your AI read" data-testid="own-pages">
      <h3 className={styles.docHead}>Not checked: pages your AI read</h3>
      <div className={styles.section}>
        <p className={styles.small}>
          Rolish did not read these pages. Open each one and see that it says this.
        </p>
        <ul className={styles.ownPages}>
          {pages.map((page) => (
            <li key={page.url}>
              <a href={page.url} target="_blank" rel="noopener noreferrer nofollow">
                {page.title}
                <span className="visually-hidden"> (opens in a new tab)</span>
              </a>
              <small>{hostOf(page.url)}</small>
              <blockquote className={styles.quote}>“{page.quote}”</blockquote>
              {page.sentences.length > 0 ? (
                <p className={styles.small}>Used for: {page.sentences.join(' ')}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

function ClaimList({
  kind,
  claims,
  isShown,
}: {
  kind: DocKind;
  claims: ClaimView[];
  isShown: (claim: ClaimView) => boolean;
}) {
  if (claims.length === 0) {
    return (
      <div className={styles.section}>
        <p className={styles.small}>The {DOC_NAME[kind]} states no fact that was checked.</p>
      </div>
    );
  }
  const groups = claimGroups(claims).map((group) => (
    <section key={group.title} aria-label={`${group.title}, in the ${DOC_NAME[kind]}`}>
      <h4 className={styles.groupHead}>{group.title}</h4>
      <ol className={styles.claims}>
        {group.claims.map((claim) => (
          <ClaimRow key={claim.number} claim={claim} isShown={isShown(claim)} />
        ))}
      </ol>
    </section>
  ));
  return <div className={styles.groups}>{groups}</div>;
}

function ClaimRow({ claim, isShown }: { claim: ClaimView; isShown: boolean }) {
  const isSupported = claim.status === 'supported';
  return (
    <li
      id={`claim-${claim.number}`}
      data-status={isSupported ? 'supported' : 'flagged'}
      data-testid="claim"
    >
      <a
        href={`#mark-${claim.number}`}
        className={styles.claimNo}
        aria-label={`Claim ${claim.number}: show it in the text`}
      >
        {claim.number}
      </a>
      <div className={styles.claimBody}>
        {/* A backed claim shows the words it rests on: the claim itself is in the text beside it. */}
        <p className={isSupported ? 'visually-hidden' : undefined}>{claim.claim}</p>
        <span className={isSupported ? 'visually-hidden' : styles.verdict}>
          {isSupported && claim.checkedBy === 'rule'
            ? 'Quote found in the source'
            : CLAIM_STATUS_LABEL[claim.status]}
        </span>
        {claim.quote ? (
          <blockquote className={styles.quote} data-testid="claim-quote">
            “{claim.quote}”
          </blockquote>
        ) : (
          <span className={styles.small}>
            Change the sentence, or add the fact to your profile if it is true.
          </span>
        )}
        {claim.sourceLabel ? (
          <span
            className={
              isSupported && claim.sourceKind === 'profile' ? 'visually-hidden' : styles.where
            }
            data-testid="claim-source"
          >
            {claim.sourceUrl ? (
              <a href={claim.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
                {claim.sourceLabel}
                <span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            ) : (
              claim.sourceLabel
            )}
            {claim.sourceFetchedAt ? ` · read ${formatDay(claim.sourceFetchedAt)}` : ''}
          </span>
        ) : null}
        {isShown ? (
          <span className={styles.onPage} data-testid="shown-on-page">
            <Icon name="eye" size="sm" />
            Shown on the page
          </span>
        ) : null}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Approving and sending
// ---------------------------------------------------------------------------

/** The way through Rolish. `blockers`: what in the pitch itself is still in the way. */
export interface ApplyRoute {
  blockers: string[];
  /** The button, with the sheet it opens. Owned by hiring. */
  act?: ReactNode;
}

/** What of the words is not backed or not checked, said beside the button. */
function OpenClaims({ counts, before }: { counts: PitchView['counts']; before: string }) {
  return (
    <p className={styles.barWarning} data-testid="approval-warning">
      {counts.notChecked > 0
        ? `${counts.notChecked} ${counts.notChecked === 1 ? 'sentence' : 'sentences'} not checked. `
        : ''}
      {counts.flagged > 0
        ? `${counts.flagged} ${counts.flagged === 1 ? 'claim' : 'claims'} not backed. `
        : ''}
      <span className={styles.barMore}>
        <a href="#claims">Read them</a> once more before you {before}.
      </span>
    </p>
  );
}

const NOT_YET = 'Nothing goes until you confirm it.';

/** For a role that takes applications here: the way that works, always in reach. */
function ApplyBar({ pitch, apply }: { pitch: PitchView; apply: ApplyRoute }) {
  const { counts } = pitch;
  const isBlocked = apply.blockers.length > 0;
  return (
    <ApprovalRegion label="Apply through Rolish" testId="apply-bar">
      <div className={styles.barText} data-more={isBlocked || undefined}>
        <h2>
          <StepNo no={3} />
          {isBlocked ? 'Before you can apply' : PITCH_STEPS[2]}
        </h2>
        {isBlocked ? (
          <ul data-testid="apply-blockers">
            {apply.blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        ) : counts.notChecked + counts.flagged > 0 ? (
          <OpenClaims counts={counts} before="apply" />
        ) : (
          <p className={styles.barMore}>{NOT_YET}</p>
        )}
      </div>
      {isBlocked ? null : apply.act}
    </ApprovalRegion>
  );
}

/** The second way for such a role, under the people it would go to. */
function EmailInstead({ pitch, sendAct }: { pitch: PitchView; sendAct: ReactNode }) {
  // With nobody on it yet, adding someone right above is the only thing to do.
  if (!pitch.plan.to) return null;
  return (
    <div className={styles.section} data-testid="email-instead">
      {pitch.approval.blockers.length > 0
        ? pitch.approval.blockers.map((blocker) => <p key={blocker}>{blocker}</p>)
        : sendAct}
    </div>
  );
}

/** Once applied, all there is to do is on the application's own page. */
function AppliedBar({ pitch, appliedAt }: { pitch: PitchView; appliedAt: Date }) {
  return (
    <section
      className={styles.bar}
      data-action-bar
      data-testid="applied-bar"
      aria-label="Your application"
    >
      <div className={styles.barText}>
        <h2>
          You applied<span className={styles.barMore}> on {formatDay(appliedAt)}</span>
        </h2>
        <p className={styles.barMore}>
          Where it stands, and what the hiring team writes, is with your application.
        </p>
      </div>
      <ButtonLink href={`/tracker/${pitch.id}`} variant="primary">
        Open your application
      </ButtonLink>
    </section>
  );
}

const StepNo = ({ no }: { no: number }) => (
  <span className={styles.stepNo} aria-hidden="true">
    {no}
  </span>
);

/** Always in reach: what is still in its way, or the one button that sends it. */
function SendingBar({
  pitch,
  tooSoon,
  applyOnPage,
  sendAct,
}: {
  pitch: PitchView;
  tooSoon: { from: Date; text: string } | null;
  applyOnPage: ReactNode;
  sendAct: ReactNode;
}) {
  const { approval, counts, plan } = pitch;
  const needsPeople = !plan.to;
  // With nobody to write to, their own page is a way that is open today.
  const isByPage = Boolean(applyOnPage) && (needsPeople || tooSoon !== null);
  const blockers = [...(tooSoon ? [tooSoon.text] : []), ...approval.blockers];
  const isOpen = counts.notChecked + counts.flagged > 0;
  const hasMore = isByPage || blockers.length > 0;
  return (
    <ApprovalRegion>
      <div
        className={styles.barText}
        data-more={hasMore || undefined}
        // "No address yet" stands at the top of a phone's page already.
        data-said={(isByPage && !tooSoon && !isOpen) || undefined}
      >
        {isByPage ? (
          <>
            <h2>
              <StepNo no={3} />
              {tooSoon ? `The email can go from ${freeDay(tooSoon.from)}` : 'No address found yet'}
            </h2>
            {isOpen ? <OpenClaims counts={counts} before="apply" /> : null}
            <p data-testid="approval-blockers">
              {tooSoon ? (
                tooSoon.text
              ) : (
                <Wide>Use it on their own page today, or add somebody.</Wide>
              )}
            </p>
          </>
        ) : blockers.length > 0 ? (
          <div data-testid="approval-blockers">
            <h2>
              <StepNo no={3} />
              Before you can send it
            </h2>
            <ul>
              {blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            <h2>
              <StepNo no={3} />
              {PITCH_STEPS[2]}
            </h2>
            {isOpen ? (
              <OpenClaims counts={counts} before="send" />
            ) : (
              <p className={styles.barMore}>{NOT_YET}</p>
            )}
          </>
        )}
      </div>
      {isByPage ? (
        tooSoon ? (
          <div className={styles.twoActs}>
            {applyOnPage}
            <GoToQuestion id="recipients" isQuiet>
              Choose someone else
            </GoToQuestion>
          </div>
        ) : (
          applyOnPage
        )
      ) : needsPeople && blockers.length > 0 ? (
        <GoToQuestion id="recipients">Choose who gets it</GoToQuestion>
      ) : tooSoon ? (
        <GoToQuestion id="recipients">Choose someone else</GoToQuestion>
      ) : blockers.length > 0 ? null : (
        sendAct
      )}
    </ApprovalRegion>
  );
}
