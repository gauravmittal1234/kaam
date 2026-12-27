import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  BackLink,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  EmptyState,
  Frame,
  Icon,
  Stack,
} from '@/components/ui';
import {
  addressSourceText,
  claimGroups,
  CLAIM_STATUS_LABEL,
  confidenceText,
  contactHelpText,
  contactOptionLabel,
  factsText,
  FOLLOW_UP_NOTE,
  formatDay,
  formatDayTime,
  nameSourceText,
  planSteps,
  recipientName,
  STATUS_LABEL,
  STATUS_TONE,
  type PlanStep,
} from '../format';
import { writeDay } from '@/lib/india-time';
import { RECIPIENT_LABELS, SIZE_BLOCKER, SIZE_TIER_LABELS } from '../recipients';
import { DOC_KINDS, type DocKind } from '../schema';
import { SELF_SENT_TEXT } from '../types';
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
  ApproveButton,
  CopyEmailButton,
  DocumentPanel,
  PitchProgress,
  RecheckButton,
  RecheckRunning,
  RemoveRecipientButton,
  RetryPitchButton,
  SizePicker,
  SomeoneElse,
  VoiceIntroToggle,
  type VersionLine,
} from './PitchControls';
import { PitchDownloads } from './PitchDownloads';
import { CaseStudySheet, EmailSheet, ResumeSheet, titleUnit } from './Sheets';
import {
  ApprovalRegion,
  BringToSending,
  DocumentTabs,
  GoToQuestion,
  OpenDocument,
  PitchWorkspace,
  SendBar,
  SENDING_ID,
  WithDocument,
} from './Workspace';
import styles from './pitch.module.css';

/** People the candidate knows at the company. `KNOWN_PEOPLE_ID` is where the page lists them. */
export interface KnownThere {
  total: number;
  people: { id: number; name: string; position: string | null }[];
}
export const KNOWN_PEOPLE_ID = 'known-people';
const KNOWN_SHOWN = 3;
const SIZE_ID = 'company-size';

/**
 * The pitch as the candidate reviews it: the three documents as they will read, who they
 * go to, what each claim rests on, and approval. Nothing here sends anything by itself.
 * Once it has been sent it is a record: the same words, and nothing to change.
 */
export function PitchReview({
  pitch,
  fromEmail,
  now,
  appliedAt = null,
  isSending = false,
  sendSlot,
  ownWay,
  aside,
  below,
  known = null,
  logo,
}: {
  pitch: PitchView;
  logo?: string | null;
  /** When the candidate applied with this pitch through Rolish, if they did. */
  appliedAt?: Date | null;
  /** The address it goes from. Null while no mailbox is connected: it is not known yet. */
  fromEmail: string | null;
  now: Date;
  /** The email is on its way, or may be: nothing about the pitch can change. */
  isSending?: boolean;
  /** What follows approval: sending. Owned by outreach, shown at the top of the panel. */
  sendSlot?: ReactNode;
  /** For one that has not gone: sent another way, or thrown away. Owned by outreach. */
  ownWay?: ReactNode;
  /** At the end of the panel, such as pay. */
  aside?: ReactNode;
  /** Under the documents, such as people the candidate knows there. */
  below?: ReactNode;
  /** The candidate's own connections at the company, listed in full in `below`. */
  known?: KnownThere | null;
}) {
  const isSent = pitch.sentAt !== null;
  const isSelfSent = pitch.selfSent !== null;
  const isApproved = pitch.status === 'approved' && !isSent && !isSelfSent;
  const isLocked = isSent || isSelfSent || isSending;
  const canChange = !isLocked && pitch.checkStatus !== 'running';
  return (
    <PitchWorkspace>
      <BringToSending stage={isSent ? 'sent' : isApproved ? 'approved' : 'review'} />
      <Stack>
        <Head pitch={pitch} appliedAt={appliedAt} logo={logo} />
        <Frame
          kind="work"
          after={
            <>
              {pitch.documents ? <EvidenceCard pitch={pitch} isLocked={isLocked} /> : null}
              {below}
              {ownWay}
            </>
          }
          // Only who gets it, and sending. What the words rest on goes under the words.
          right={
            pitch.documents ? (
              <>
                {isApproved || isSent ? <SendPanel pitch={pitch} sendSlot={sendSlot} /> : null}
                {/* Who Rolish would have written to says nothing about one they sent themself. */}
                {isSelfSent ? null : (
                  <RecipientsCard pitch={pitch} now={now} isLocked={isLocked} known={known} />
                )}
                {aside}
              </>
            ) : (
              aside
            )
          }
        >
          {pitch.status === 'drafting' ? (
            <PitchProgress
              pitchId={pitch.id}
              stage={pitch.stage}
              startedAtMs={pitch.createdAt.getTime()}
            />
          ) : null}
          {pitch.status === 'failed' ? <Failed pitch={pitch} /> : null}
          {!pitch.documents && (pitch.status === 'needs_review' || pitch.status === 'approved') ? (
            <Unreadable roleId={pitch.role.id} />
          ) : null}
          {pitch.documents ? (
            <Documents
              pitch={pitch}
              documents={pitch.documents}
              fromEmail={fromEmail}
              canChange={canChange}
              isLocked={isLocked}
            />
          ) : null}
        </Frame>
        {pitch.documents && !isLocked ? (
          isApproved ? (
            <SendBar />
          ) : (
            <ApprovalBar pitch={pitch} />
          )
        ) : null}
      </Stack>
    </PitchWorkspace>
  );
}

function Head({
  pitch,
  appliedAt,
  logo,
}: {
  pitch: PitchView;
  appliedAt: Date | null;
  logo?: string | null;
}) {
  return (
    <header className={styles.head}>
      <BackLink href="/tracker" label="Applications" />
      <div className={styles.headIn}>
        <CompanyMark name={pitch.company.name} size="lg" logo={logo} />
        <div className={styles.headText}>
          <h1>
            <span className="visually-hidden">Pitch for </span>
            {pitch.role.title}
          </h1>
          <p>
            {pitch.company.name} · <Link href={`/matches/${pitch.role.id}`}>See the job</Link>
          </p>
        </div>
        <div className={styles.headState}>
          {!pitch.role.isOpen ? <Badge tone="red">Role no longer listed</Badge> : null}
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
          appliedAt && pitch.status === 'needs_review' ? null : (
            <Badge tone={STATUS_TONE[pitch.status]}>
              <span data-testid="pitch-status">{STATUS_LABEL[pitch.status]}</span>
            </Badge>
          )}
        </div>
      </div>
      {pitch.sentAt ? (
        <p className={styles.headNote}>
          Kept exactly as it went out.{' '}
          <Link href={`/tracker/${pitch.id}`}>See replies and follow-ups</Link>
        </p>
      ) : pitch.selfSent ? (
        <p className={styles.headNote}>
          You sent this yourself {SELF_SENT_TEXT[pitch.selfSent.via]} on{' '}
          {writeDay(pitch.selfSent.on)}. Rolish did not send it. It is kept as it was then.{' '}
          <Link href={`/tracker/${pitch.id}`}>Follow this application</Link>
        </p>
      ) : appliedAt ? (
        <p className={styles.headNote}>
          The hiring team has had this pitch since {formatDay(appliedAt)}, as it was then. Changing
          it here changes nothing there.
        </p>
      ) : null}
    </header>
  );
}

function Failed({ pitch }: { pitch: PitchView }) {
  return (
    <Card>
      <CardHeader title="The draft did not finish" />
      <div className={styles.pad}>
        <p className={`${styles.notice} ${styles.bad}`} role="alert" data-testid="pitch-failure">
          <Icon name="alert" size="sm" />
          <span>{pitch.failure ?? 'Drafting did not work.'}</span>
        </p>
        <RetryPitchButton pitchId={pitch.id} />
        <p className={styles.small}>
          Nothing was kept from the failed attempt. Trying again counts towards your daily limit of
          drafts.
        </p>
      </div>
    </Card>
  );
}

/** It should never happen, but a page that says "review this" with nothing on it is worse. */
function Unreadable({ roleId }: { roleId: number }) {
  return (
    <Card data-testid="pitch-unreadable">
      <EmptyState
        art="nothing"
        icon="file"
        title="We could not load this draft"
        action={<ButtonLink href={`/matches/${roleId}`}>See the job</ButtonLink>}
      >
        Its text is missing on our side. Discard it below, then start a new pitch from the job.
      </EmptyState>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// The documents
// ---------------------------------------------------------------------------

function Documents({
  pitch,
  documents: { email, caseStudy, resume },
  fromEmail,
  canChange,
  isLocked,
}: {
  pitch: PitchView;
  documents: NonNullable<PitchView['documents']>;
  fromEmail: string | null;
  canChange: boolean;
  isLocked: boolean;
}) {
  const { plan, voice } = pitch;
  const toCheck = (doc: DocumentView) =>
    doc.notCheckedCount +
    pitch.claims.filter((claim) => claim.doc === doc.kind && claim.status !== 'supported').length;
  const common = (doc: DocumentView) => ({
    pitchId: pitch.id,
    kind: doc.kind,
    title: doc.title,
    body: doc.body,
    subtitle: docSubtitle(doc),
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
            You changed this pitch after approving it, so that approval no longer stands. Read it
            again and approve it.
          </span>
        </p>
      ) : null}
      <Card>
        <DocumentTabs
          toCheck={{
            email: toCheck(email),
            case_study: toCheck(caseStudy),
            resume: toCheck(resume),
          }}
        />
        <DocumentPanel {...common(email)}>
          <EmailSheet
            subject={titleUnit(email)}
            blocks={email.blocks}
            addedLine={
              pitch.sentAt || pitch.selfSent
                ? null
                : 'Rolish adds one line here when you send: “The case study is also online:” and a link to it.'
            }
            // From and to whom is only known for mail that goes out by Rolish.
            lines={
              pitch.selfSent
                ? []
                : [
                    {
                      label: 'From',
                      value: fromEmail ?? (
                        <span className={styles.mute}>The Gmail you connect before sending</span>
                      ),
                    },
                    {
                      label: 'To',
                      testId: 'mail-to',
                      value: plan?.to ? (
                        <Person recipient={plan.to} />
                      ) : (
                        <a href="#recipients">Choose who gets it</a>
                      ),
                    },
                    ...(plan?.cc ? [{ label: 'CC', value: <Person recipient={plan.cc} /> }] : []),
                  ]
            }
          >
            <div className={styles.attachments} role="group" aria-label="Attached to this email">
              <OpenDocument kind="case_study">
                <Icon name="file" size="sm" />
                Case study
              </OpenDocument>
              <OpenDocument kind="resume">
                <Icon name="file" size="sm" />
                Resume
              </OpenDocument>
            </div>
          </EmailSheet>
          <div className={styles.voice}>
            {isLocked ? (
              <p className={styles.small}>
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
              <p className={styles.small}>
                You can add a voice intro. <Link href="/profile">Record one on your profile</Link>
              </p>
            )}
          </div>
        </DocumentPanel>
        <DocumentPanel {...common(caseStudy)}>
          <CaseStudySheet title={titleUnit(caseStudy)} blocks={caseStudy.blocks} />
          <PitchDownloads pitchId={pitch.id} files={['case-study.pdf']} />
        </DocumentPanel>
        <DocumentPanel {...common(resume)}>
          <ResumeSheet
            body={resume.body}
            units={resume.blocks.flat()}
            contact={pitch.resumeContact}
          />
          {pitch.sentAt ? null : (
            <p className={styles.small}>
              How to reach you comes from your Resume page.{' '}
              <Link href="/resume#contact">Change it there</Link>
            </p>
          )}
          <PitchDownloads pitchId={pitch.id} files={['resume.pdf', 'resume.docx']} />
        </DocumentPanel>
      </Card>
    </>
  );
}

const seconds = (value: number | null) =>
  value === null ? '' : `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;

function docSubtitle(doc: DocumentView): string {
  const who = doc.author === 'ai' ? 'Drafted by AI' : 'Edited by you';
  const from = doc.kind === 'resume' ? ' from your profile, nothing added' : '';
  return doc.notCheckedCount > 0
    ? `${who} · ${doc.notCheckedCount} not checked`
    : `${who}${doc.author === 'ai' ? from : ''} · every claim checked`;
}

function versionLines(versions: VersionView[]): VersionLine[] {
  return versions.map((version) => ({
    versionNo: version.versionNo,
    label: `Version ${version.versionNo} · ${version.author === 'ai' ? 'AI draft' : 'you'} · ${formatDayTime(version.createdAt)}`,
    note:
      version.restoredFromVersion !== null
        ? `restored from version ${version.restoredFromVersion}`
        : null,
  }));
}

function Person({ recipient }: { recipient: RecipientView }) {
  return (
    <>
      <b>{recipientName(recipient)}</b> <span className={styles.mute}>{recipient.email}</span>
    </>
  );
}

// ---------------------------------------------------------------------------
// Who it goes to
// ---------------------------------------------------------------------------

const SLOT_LABEL = { to: 'First email · To', cc: 'First email · CC' };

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
  return recipient.email
    ? 'Choose the company size to place them'
    : 'Needs an address before they can be written to';
}

function RecipientsCard({
  pitch,
  now,
  isLocked,
  known,
}: {
  pitch: PitchView;
  now: Date;
  known: KnownThere | null;
  /** Sent, or on its way: who it went to, with nothing to change. */
  isLocked: boolean;
}) {
  const { plan } = pitch;
  const isChecking = pitch.checkStatus === 'running';
  const steps = plan ? planSteps(plan, pitch.sentAt ?? now) : [];
  const stepOf = new Map(steps.map((step) => [step.recipient.id, step]));
  const placed = steps.map((step) => step.recipient);
  // In the order they are written to; the rest after them, and not at all once it is sent.
  const people = isLocked
    ? placed
    : [...placed, ...pitch.recipients.filter((recipient) => !stepOf.has(recipient.id))];
  const size = pitch.sizeTierSource === 'company' && pitch.sizeTier ? pitch.sizeTier : null;
  return (
    <Card data-testid="recipients" id="recipients" className={styles.anchor}>
      <CardHeader
        title="Recipients"
        subtitle={
          isLocked
            ? undefined
            : 'One person first, one copied. The rest only as follow-ups you approve.'
        }
      />
      {/* Asked only when the answer changes who is written to first. */}
      {!isLocked && !size && (pitch.sizeTier || pitch.approval.blockers.includes(SIZE_BLOCKER)) ? (
        <div id={SIZE_ID} className={`${styles.section} ${styles.anchor}`}>
          <SizePicker pitchId={pitch.id} tier={pitch.sizeTier} disabled={isChecking} />
        </div>
      ) : null}
      {people.length > 0 ? (
        <ul className={styles.people} aria-label="Who this pitch goes to">
          {people.map((recipient) => (
            <li key={recipient.id} data-testid="recipient">
              <Avatar name={recipientName(recipient)} size="sm" />
              <div>
                <p className={styles.slot} data-testid="recipient-slot">
                  {slotText(
                    stepOf.get(recipient.id),
                    recipient,
                    plan?.skipped.includes(recipient.type) ?? false,
                    isLocked,
                  )}
                </p>
                <p className={styles.person}>
                  {recipientName(recipient)}
                  {recipient.fullName ? <span> · {RECIPIENT_LABELS[recipient.type]}</span> : null}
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
                <p className={styles.sources} data-testid="recipient-sources">
                  {nameSourceText(recipient) ? `Name: ${nameSourceText(recipient)}. ` : ''}
                  Address: {addressSourceText(recipient)}.
                  {recipient.emailSource !== 'candidate' && confidenceText(recipient)
                    ? ` ${confidenceText(recipient)}.`
                    : ''}
                </p>
                {!isLocked && recipient.nameSource === 'finder' ? (
                  <SomeoneElse pitchId={pitch.id} type={recipient.type} disabled={isChecking} />
                ) : null}
              </div>
              {isLocked ? null : (
                <RemoveRecipientButton
                  pitchId={pitch.id}
                  recipientId={recipient.id}
                  name={recipientName(recipient)}
                  disabled={isChecking}
                />
              )}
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
                  <PeopleYouKnow known={known} companyName={pitch.company.name} />
                ) : null}
                <ContactHelpBox help={pitch.contactHelp} pitch={pitch} />
              </>
            ) : null}
            <AddRecipientForm
              pitchId={pitch.id}
              disabled={isChecking}
              isFinderOff={pitch.contactHelp?.reason === 'finder_off'}
            />
            {plan && plan.missing.length > 0 ? (
              <p className={styles.small} data-testid="recipients-missing">
                Not known yet:{' '}
                {plan.missing.map((type) => RECIPIENT_LABELS[type].toLowerCase()).join(', ')}. We
                never make up a name.
              </p>
            ) : null}
            {size ? (
              <p className={styles.small}>
                {SIZE_TIER_LABELS[size]}, from the company facts on file
                {pitch.company.sizeBand ? ` (${pitch.company.sizeBand} people)` : ''}. The size
                decides who is first.
              </p>
            ) : null}
          </div>
          {steps.length > 0 && pitch.status !== 'approved' ? (
            <div className={styles.section} data-testid="plan">
              <p className={styles.small}>
                {plan && plan.followUps.length > 0
                  ? `${FOLLOW_UP_NOTE} Days count from the first email. `
                  : ''}
                Nothing is scheduled or sent yet.
              </p>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** No address yet, but somebody inside: the best way in, so it comes first. */
function PeopleYouKnow({ known, companyName }: { known: KnownThere; companyName: string }) {
  const shown = known.people.slice(0, KNOWN_SHOWN);
  return (
    <div className={styles.nobody} data-testid="known-there">
      <h3>
        You know {known.total.toLocaleString('en-IN')} {known.total === 1 ? 'person' : 'people'} at{' '}
        {companyName}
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
        Ask who is hiring for this role, or if they can pass your pitch on.
      </p>
      <div>
        <ButtonLink size="sm" href={`#${KNOWN_PEOPLE_ID}`}>
          Write them a note
        </ButtonLink>
      </div>
    </div>
  );
}

/** Nobody to write to by name: what the candidate can still do with these words. */
function ContactHelpBox({ help, pitch }: { help: ContactHelp; pitch: PitchView }) {
  const taken = new Set(pitch.recipients.map((recipient) => recipient.email));
  const options = help.options.filter(
    (option) => option.kind !== 'careers_inbox' || !taken.has(option.email),
  );
  return (
    <div className={styles.nobody} data-testid="nobody-found">
      <h3>Nobody to write to by name yet</h3>
      <p>{contactHelpText(help, taken.size > 0)}</p>
      <ul>
        {options.map((option) => (
          <li key={option.kind}>
            {contactOptionLabel(option)}
            {option.kind === 'careers_inbox' ? <b> {option.email}</b> : null}
            {option.kind === 'apply_link' ? (
              <div>
                <ButtonLink
                  size="sm"
                  href={option.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  prefetch={false}
                >
                  Open the application page
                  <Icon name="external" size="sm" />
                </ButtonLink>
              </div>
            ) : null}
            {option.kind === 'copy_text' ? (
              <CopyEmailButton text={`${option.subject}\n\n${option.body}`} />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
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

function EvidenceCard({ pitch, isLocked }: { pitch: PitchView; isLocked: boolean }) {
  const { counts } = pitch;
  const needsCheck = !isLocked && (counts.notChecked > 0 || pitch.checkStatus === 'failed');
  return (
    <Card data-testid="claims" id="claims">
      <CardHeader title="Evidence" subtitle="The words each numbered claim rests on." />
      <div className={styles.counts}>
        <p className={styles.factCount} data-testid="fact-count">
          <Icon name="check" size="sm" />
          In all three documents: {factsText(pitch.claims, pitch.company.name)}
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
        <WithDocument key={kind} kind={kind}>
          <ClaimList kind={kind} claims={pitch.claims.filter((claim) => claim.doc === kind)} />
        </WithDocument>
      ))}
      <details className={styles.how}>
        <summary>How this is checked</summary>
        <p>
          Each quote was found, word for word, in the source by a program, not by the AI. A second
          AI pass then judged whether the quote backs the claim. Plans and opinions (“I would…”) are
          yours and are not claims.
        </p>
        {pitch.research ? (
          <p>
            {pitch.research.pages.length > 0
              ? `Company pages read on ${formatDay(pitch.research.fetchedAt)}: ${pitch.research.pages.length}.`
              : 'The company’s website could not be read, so nothing about the company comes from it.'}
          </p>
        ) : null}
      </details>
    </Card>
  );
}

function ClaimList({ kind, claims }: { kind: DocKind; claims: ClaimView[] }) {
  if (claims.length === 0) {
    return (
      <div className={styles.section}>
        <p className={styles.small}>The {DOC_NAME[kind]} states no fact that was checked.</p>
      </div>
    );
  }
  const groups = claimGroups(claims).map((group) => (
    <section key={group.title} aria-label={`${group.title}, in the ${DOC_NAME[kind]}`}>
      <h3 className={styles.groupHead}>{group.title}</h3>
      <ol className={styles.claims}>
        {group.claims.map((claim) => (
          <ClaimRow key={claim.number} claim={claim} />
        ))}
      </ol>
    </section>
  ));
  return <div className={styles.groups}>{groups}</div>;
}

function ClaimRow({ claim }: { claim: ClaimView }) {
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
          {CLAIM_STATUS_LABEL[claim.status]}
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
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Approving and sending
// ---------------------------------------------------------------------------

/** Always in reach: the one thing to do, and what is still in its way. */
function ApprovalBar({ pitch }: { pitch: PitchView }) {
  const { approval, counts, plan, voice } = pitch;
  const asksSize = !pitch.sizeTier && approval.blockers.includes(SIZE_BLOCKER);
  const blockers = approval.blockers.filter((blocker) => blocker !== SIZE_BLOCKER);
  const isChecking = pitch.checkStatus === 'running';
  const isOpen = counts.notChecked + counts.flagged > 0;
  const needsRecipients = !asksSize && !plan?.to;
  return (
    <ApprovalRegion>
      <div className={styles.barText}>
        {blockers.length > 0 ? (
          <div data-testid="approval-blockers">
            <h2>Before you can approve</h2>
            <ul>
              {blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
            {needsRecipients ? (
              <a href="#recipients" className={styles.toRecipients}>
                Go to recipients
              </a>
            ) : null}
          </div>
        ) : asksSize ? (
          <>
            <h2>One question left</h2>
            <p>How many people work at {pitch.company.name}?</p>
          </>
        ) : (
          <>
            {isOpen ? (
              <p className={styles.barWarning} data-testid="approval-warning">
                {counts.notChecked > 0
                  ? `${counts.notChecked} ${counts.notChecked === 1 ? 'sentence' : 'sentences'} not checked. `
                  : ''}
                {counts.flagged > 0
                  ? `${counts.flagged} ${counts.flagged === 1 ? 'claim' : 'claims'} not backed. `
                  : ''}
                Read them once more before you approve.
              </p>
            ) : (
              <h2>
                {plan?.to
                  ? `To ${recipientName(plan.to)}${plan.cc ? `, CC ${recipientName(plan.cc)}` : ''}${
                      plan.followUps.length > 0
                        ? `, then ${plan.followUps.length} planned follow-up${plan.followUps.length === 1 ? '' : 's'}`
                        : ''
                    }`
                  : 'Ready to approve'}
              </h2>
            )}
            <p className={styles.barMore}>
              You approve the words{voice.isIncluded ? ' and your voice intro' : ''} exactly as
              written. Nothing is sent until you press Send.
            </p>
          </>
        )}
      </div>
      {asksSize && blockers.length === 0 ? (
        <GoToQuestion id={SIZE_ID}>Choose the size</GoToQuestion>
      ) : (
        <ApproveButton pitchId={pitch.id} disabled={approval.blockers.length > 0 || isChecking} />
      )}
    </ApprovalRegion>
  );
}

function SendPanel({ pitch, sendSlot }: { pitch: PitchView; sendSlot?: ReactNode }) {
  return (
    <Card data-testid="approval" id={SENDING_ID} className={styles.anchor}>
      <CardHeader title={pitch.sentAt ? 'Sent' : 'Ready to send'} />
      <div className={styles.send}>
        {pitch.sentAt || !pitch.approval.approvedAt ? null : (
          <p role="status" className={styles.small} data-testid="approved">
            Approved on {formatDayTime(pitch.approval.approvedAt)}. Nothing has been sent. If you
            change the words, the recipients or the voice intro, you will be asked to approve again.
          </p>
        )}
        {sendSlot}
      </div>
    </Card>
  );
}
