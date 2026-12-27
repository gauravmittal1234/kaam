import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge, ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
import {
  addressSourceText,
  claimGroups,
  CLAIM_STATUS_LABEL,
  confidenceText,
  FOLLOW_UP_NOTE,
  formatDay,
  formatDayTime,
  NAME_SOURCE_LABEL,
  planSteps,
  recipientName,
  STATUS_LABEL,
  STATUS_TONE,
} from '../format';
import { RECIPIENT_LABELS, SIZE_TIER_LABELS } from '../recipients';
import { isHeadingLine } from '../text';
import type {
  ClaimView,
  DocumentView,
  PitchView,
  RecipientView,
  UnitView,
  VersionView,
} from '../types';
import {
  AddRecipientForm,
  ApproveButton,
  DocumentCard,
  PitchProgress,
  RecheckButton,
  RecheckRunning,
  RemoveRecipientButton,
  RetryPitchButton,
  SizePicker,
  VoiceIntroToggle,
  type VersionLine,
} from './PitchControls';
import { PitchDownloads } from './PitchDownloads';
import styles from './pitch.module.css';

/**
 * The pitch as the candidate reviews it: the email as it will read, the case study and
 * the tailored resume, every claim beside its evidence, who it would go to and why, the
 * follow-up plan, and approval. Nothing on this screen sends anything.
 */
export function PitchReview({
  pitch,
  fromEmail,
  now,
  appliedAt = null,
  sendSlot,
}: {
  pitch: PitchView;
  /** When the candidate applied with this pitch through Rolish, if they did. */
  appliedAt?: Date | null;
  /** The candidate's own address: the email will go from their mailbox. */
  /** Null while no mailbox is connected: the address is not known yet. */
  fromEmail: string | null;
  now: Date;
  /** What follows approval: sending. Owned by outreach, shown inside the approval card. */
  sendSlot?: ReactNode;
}) {
  return (
    <div className={styles.stack}>
      <Link href="/pitches" className={styles.back}>
        ← All pitches
      </Link>
      <Card>
        <div className={styles.head}>
          <div className={styles.row}>
            {/* A review is no longer waited for once the pitch has gone to the hiring team. */}
            {appliedAt && pitch.status === 'needs_review' ? null : (
              <Badge tone={STATUS_TONE[pitch.status]}>
                <span data-testid="pitch-status">{STATUS_LABEL[pitch.status]}</span>
              </Badge>
            )}
            {appliedAt ? <Badge tone="indigo">Applied through Rolish</Badge> : null}
            {!pitch.role.isOpen ? <Badge tone="red">Role no longer listed</Badge> : null}
          </div>
          <h1>Pitch for {pitch.role.title}</h1>
          <p className={styles.headMeta}>
            {pitch.company.name} ·{' '}
            <Link href={`/matches/${pitch.role.id}`}>See the role and how it fits you</Link>
          </p>
          <p className={styles.small}>
            {pitch.sentAt
              ? 'This pitch has been sent. It is kept here exactly as it went out.'
              : appliedAt
                ? `The hiring team has had this pitch since ${formatDay(appliedAt)}, as it was then. Changing it here changes nothing there.`
                : 'Nothing is sent until you approve the exact words and then press Send.'}
          </p>
        </div>
      </Card>

      {pitch.status === 'drafting' ? (
        <PitchProgress
          pitchId={pitch.id}
          stage={pitch.stage}
          startedAtMs={pitch.createdAt.getTime()}
        />
      ) : null}

      {pitch.status === 'failed' ? (
        <Card>
          <CardHeader title="The draft did not finish" />
          <div className={styles.pad}>
            <p
              className={`${styles.notice} ${styles.bad}`}
              role="alert"
              data-testid="pitch-failure"
            >
              <Icon name="alert" size="sm" />
              <span>{pitch.failure ?? 'Drafting did not work.'}</span>
            </p>
            <p className={styles.small}>
              Nothing was kept from the failed attempt. Trying again counts towards your daily limit
              of drafts.
            </p>
            <RetryPitchButton pitchId={pitch.id} />
          </div>
        </Card>
      ) : null}

      {pitch.documents ? (
        <Review pitch={pitch} fromEmail={fromEmail} now={now} sendSlot={sendSlot} />
      ) : null}
    </div>
  );
}

function Review({
  pitch,
  fromEmail,
  now,
  sendSlot,
}: {
  pitch: PitchView;
  /** Null while no mailbox is connected: the address is not known yet. */
  fromEmail: string | null;
  now: Date;
  sendSlot?: ReactNode;
}) {
  const { email, caseStudy, resume } = pitch.documents!;
  const checking = pitch.checkStatus === 'running';
  const canEdit = !checking;
  const { plan, counts } = pitch;
  const claimsNeedWork =
    counts.flagged > 0 || counts.notChecked > 0 || pitch.checkStatus !== 'idle';
  return (
    <div className={styles.twoCol}>
      <div className={styles.stack}>
        {checking ? <RecheckRunning pitchId={pitch.id} /> : null}
        {pitch.approval.voidedAt && pitch.status !== 'approved' ? (
          <p className={styles.notice} role="status" data-testid="approval-voided">
            <Icon name="alert" size="sm" />
            <span>
              You changed this pitch after approving it, so that approval no longer stands. Review
              it and approve again.
            </span>
          </p>
        ) : null}

        <DocumentCard
          pitchId={pitch.id}
          kind="email"
          title={email.title}
          body={email.body}
          subtitle={docSubtitle(email)}
          versions={versionLines(email.versions)}
          canEdit={canEdit}
        >
          <dl className={styles.mailHead}>
            <dt>From</dt>
            <dd>
              {fromEmail ? (
                <>
                  {fromEmail} <span className={styles.small}>· your own mailbox</span>
                </>
              ) : (
                'The Gmail you connect before sending'
              )}
            </dd>
            <dt>To</dt>
            <dd data-testid="mail-to">
              {plan?.to ? (
                <Person recipient={plan.to} />
              ) : (
                <span className={styles.small}>Not chosen yet. See “Who it goes to”.</span>
              )}
            </dd>
            {plan?.cc ? (
              <>
                <dt>CC</dt>
                <dd>
                  <Person recipient={plan.cc} />
                </dd>
              </>
            ) : null}
            <dt>Subject</dt>
            <dd>
              <b>
                <Unit unit={titleUnit(email)} />
              </b>
            </dd>
          </dl>
          <div className={styles.docBody} data-testid="email-body">
            {email.blocks.map((block, index) => (
              <p key={index}>
                <Units units={block} />
              </p>
            ))}
          </div>
          <div className={styles.attachments} aria-label="Attached to this email">
            <a className={styles.file} href="#case-study">
              <Icon name="file" size="sm" />
              Case study <span>attached</span>
            </a>
            <a className={styles.file} href="#tailored-resume">
              <Icon name="file" size="sm" />
              Tailored resume <span>attached</span>
            </a>
            {pitch.voice.isIncluded && pitch.voice.isAvailable ? (
              <span className={styles.file}>
                <Icon name="mic" size="sm" />
                Voice intro <span>{seconds(pitch.voice.durationSeconds)}</span>
              </span>
            ) : null}
          </div>
        </DocumentCard>

        <div id="case-study">
          <DocumentCard
            pitchId={pitch.id}
            kind="case_study"
            title={caseStudy.title}
            body={caseStudy.body}
            subtitle={docSubtitle(caseStudy)}
            versions={versionLines(caseStudy.versions)}
            canEdit={canEdit}
          >
            <div className={styles.docBody} data-testid="case-study-body">
              <h3 className={styles.docTitle}>
                <Unit unit={titleUnit(caseStudy)} />
              </h3>
              {caseStudy.blocks.map((block, index) => (
                <p key={index} className={isHeading(block) ? styles.heading : undefined}>
                  <Units units={block} />
                </p>
              ))}
            </div>
            <PitchDownloads pitchId={pitch.id} files={['case-study.pdf']} />
          </DocumentCard>
        </div>

        <div id="tailored-resume">
          <DocumentCard
            pitchId={pitch.id}
            kind="resume"
            title={null}
            body={resume.body}
            subtitle={`${docSubtitle(resume)} · Re-ordered and re-worded from your profile. Nothing added.`}
            versions={versionLines(resume.versions)}
            canEdit={canEdit}
          >
            <ResumeBody resume={resume} />
            <PitchDownloads pitchId={pitch.id} files={['resume.pdf', 'resume.docx']} />
          </DocumentCard>
        </div>
      </div>

      <div className={styles.stack}>
        {/* What is left to do comes first; proof that all is well can wait below. */}
        {claimsNeedWork ? <ClaimsCard pitch={pitch} /> : null}
        <RecipientsCard pitch={pitch} now={now} />
        <ApprovalCard pitch={pitch} sendSlot={sendSlot} />
        {claimsNeedWork ? null : <ClaimsCard pitch={pitch} />}
      </div>
    </div>
  );
}

const seconds = (value: number | null) =>
  value === null ? '' : `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;

const titleUnit = (doc: DocumentView): UnitView => ({
  text: doc.title ?? '',
  state: doc.titleState,
  claimNumbers: doc.titleClaimNumbers,
});

const isHeading = (block: UnitView[]) => block.length === 1 && isHeadingLine(block[0]!.text);

function docSubtitle(doc: DocumentView): string {
  const who = doc.author === 'ai' ? 'Drafted by AI' : 'Edited by you';
  return doc.notCheckedCount > 0
    ? `${who} · ${doc.notCheckedCount} not checked`
    : `${who} · every claim checked`;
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
      <b>{recipientName(recipient)}</b>
      {recipient.fullName ? (
        <span className={styles.small}> · {RECIPIENT_LABELS[recipient.type]}</span>
      ) : null}
      <span className={styles.small}> · {recipient.email}</span>
    </>
  );
}

function Units({ units }: { units: UnitView[] }) {
  return units.map((unit, index) => (
    <span key={index}>
      {index > 0 ? ' ' : null}
      <Unit unit={unit} />
    </span>
  ));
}

/** One sentence, marked by what the check found. The words carry the meaning, not the colour. */
function Unit({ unit }: { unit: UnitView }) {
  if (unit.state === 'plain') return unit.text;
  if (unit.state === 'not_checked') {
    return (
      <span className={styles.notChecked} data-state="not_checked">
        {unit.text}
        <span className={styles.tag}>not checked</span>
      </span>
    );
  }
  const flagged = unit.state === 'flagged';
  return (
    <span className={flagged ? styles.flagged : styles.claim} data-state={unit.state}>
      {unit.text}
      <sup className={styles.num}>
        {unit.claimNumbers.map((number) => (
          <a key={number} href={`#claim-${number}`} aria-label={`Evidence for claim ${number}`}>
            {number}
          </a>
        ))}
      </sup>
      {flagged ? <span className={`${styles.tag} ${styles.bad}`}>not backed</span> : null}
    </span>
  );
}

const SECTION_NAMES = new Set(['Summary', 'Experience', 'Education', 'Skills']);

function ResumeBody({ resume }: { resume: DocumentView }) {
  const lines = resume.body.split('\n');
  const units = new Map(resume.blocks.flat().map((unit) => [unit.text, unit]));
  return (
    <div className={`${styles.docBody} ${styles.resume}`} data-testid="resume-body">
      {lines.map((line, index) => {
        const text = line.trim();
        if (text === '') return <div key={index} className={styles.gap} />;
        const unit = units.get(text) ?? { text, state: 'plain' as const, claimNumbers: [] };
        const className =
          index === 0
            ? styles.name
            : SECTION_NAMES.has(text)
              ? styles.heading
              : text.includes(' — ')
                ? styles.job
                : undefined;
        return (
          <p key={index} className={className}>
            <Unit unit={unit} />
          </p>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Claims and their evidence
// ---------------------------------------------------------------------------

function ClaimsCard({ pitch }: { pitch: PitchView }) {
  const { counts } = pitch;
  const needsCheck = counts.notChecked > 0 || pitch.checkStatus === 'failed';
  return (
    <Card data-testid="claims" id="claims">
      <CardHeader
        title="Claims and evidence"
        subtitle="Every statement of fact, beside the words it rests on."
      />
      <div className={styles.counts}>
        <Badge tone="green">
          <Icon name="shield" size="sm" />
          <span data-testid="count-supported">
            {counts.supported} {counts.supported === 1 ? 'claim' : 'claims'} backed
          </span>
        </Badge>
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
              You changed the text. What you changed is marked “not checked” until it is checked
              against your profile and the sources again.
            </p>
          )}
          <div className={styles.row}>
            <RecheckButton
              pitchId={pitch.id}
              label={
                pitch.checkStatus === 'failed' ? 'Try the re-check again' : 'Re-check my edits'
              }
            />
          </div>
        </div>
      ) : null}
      {claimGroups(pitch.claims).map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3 className={styles.groupHead}>
            {group.title}
            <span className="num">{group.claims.length}</span>
          </h3>
          <ol className={styles.claims}>
            {group.claims.map((claim) => (
              <ClaimRow key={claim.number} claim={claim} />
            ))}
          </ol>
        </section>
      ))}
      {pitch.claims.length === 0 ? (
        <div className={styles.section}>
          <p className={styles.small}>No statement of fact was found in the current text.</p>
        </div>
      ) : null}
      <div className={styles.section}>
        <p className={styles.small}>
          Each quote was found, word for word, in the source by a program, not by the AI. A second
          AI pass then judged whether the quote backs the claim. Plans and opinions (“I would…”) are
          yours and are not claims.
        </p>
        {pitch.research ? (
          <p className={styles.small}>
            {pitch.research.pages.length > 0
              ? `Company pages read on ${formatDay(pitch.research.fetchedAt)}: ${pitch.research.pages.length}.`
              : 'The company’s website could not be read, so nothing about the company comes from it.'}
          </p>
        ) : null}
      </div>
    </Card>
  );
}

function ClaimRow({ claim }: { claim: ClaimView }) {
  const supported = claim.status === 'supported';
  return (
    <li
      id={`claim-${claim.number}`}
      data-status={supported ? 'supported' : 'flagged'}
      data-testid="claim"
    >
      <span className={styles.claimNo} aria-hidden="true">
        {claim.number}
      </span>
      <div className={styles.claimBody}>
        <b>
          <span className="visually-hidden">Claim {claim.number}: </span>
          {claim.claim}
        </b>
        <span className={styles.verdict}>{CLAIM_STATUS_LABEL[claim.status]}</span>
        {claim.quote ? (
          <blockquote className={styles.quote} data-testid="claim-quote">
            “{claim.quote}”
          </blockquote>
        ) : (
          <span>
            Nothing in your profile, the job post or the company’s pages was found to back this.
            Change the sentence, or add the fact to your profile if it is true.
          </span>
        )}
        {claim.sourceLabel ? (
          <span className={styles.where} data-testid="claim-source">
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
// Recipients and the follow-up plan
// ---------------------------------------------------------------------------

const SLOT_LABEL = { to: 'First email · To', cc: 'First email · CC', follow_up: 'Follow-up' };

function RecipientsCard({ pitch, now }: { pitch: PitchView; now: Date }) {
  const { plan } = pitch;
  const locked = pitch.checkStatus === 'running';
  const steps = plan ? planSteps(plan, now) : [];
  const slotOf = new Map(steps.map((step) => [step.recipient.id, step]));
  return (
    <Card data-testid="recipients">
      <CardHeader
        title="Who it goes to"
        subtitle="One person first, one copied. The rest only as follow-ups you approve."
      />
      <div className={styles.section}>
        {pitch.sizeTierSource === 'company' && pitch.sizeTier ? (
          <p>
            <b>{SIZE_TIER_LABELS[pitch.sizeTier]}</b>
            <span className={styles.small}>
              <br />
              From the company facts on file
              {pitch.company.sizeBand ? ` (${pitch.company.sizeBand} people)` : ''}.
            </span>
          </p>
        ) : (
          <SizePicker pitchId={pitch.id} tier={pitch.sizeTier} disabled={locked} />
        )}
      </div>

      {pitch.recipients.length > 0 ? (
        <ul className={styles.people} aria-label="People and inboxes found so far">
          {pitch.recipients.map((recipient) => {
            const step = slotOf.get(recipient.id);
            const skipped = plan?.skipped.includes(recipient.type);
            return (
              <li key={recipient.id} data-testid="recipient">
                <span className={styles.slot} data-testid="recipient-slot">
                  {step
                    ? step.slot === 'follow_up'
                      ? `Follow-up · day ${step.afterDays}`
                      : SLOT_LABEL[step.slot]
                    : skipped
                      ? 'Not written to at a company this size'
                      : !recipient.email
                        ? 'Needs an address before they can be written to'
                        : 'Choose the company size to place them'}
                </span>
                <span className={styles.person}>
                  {recipientName(recipient)}
                  {recipient.fullName ? <span> · {RECIPIENT_LABELS[recipient.type]}</span> : null}
                </span>
                <span className={styles.address}>
                  {recipient.email ?? 'No address yet'}
                  {recipient.emailSource === 'finder' && !recipient.isEmailVerified ? (
                    <>
                      {' '}
                      <Badge tone="amber">Not verified</Badge>
                    </>
                  ) : null}
                </span>
                <span className={styles.sources} data-testid="recipient-sources">
                  {recipient.nameSource ? `Name: ${NAME_SOURCE_LABEL[recipient.nameSource]}. ` : ''}
                  Address: {addressSourceText(recipient)}.
                  {confidenceText(recipient) ? ` ${confidenceText(recipient)}.` : ''}
                </span>
                <div className={styles.row}>
                  <RemoveRecipientButton
                    pitchId={pitch.id}
                    recipientId={recipient.id}
                    name={recipientName(recipient)}
                    disabled={locked}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.section}>
          <p className={styles.small}>
            The job post names nobody and the company’s website shows no careers address. Add the
            person you want to write to.
          </p>
        </div>
      )}

      {plan && plan.missing.length > 0 ? (
        <div className={styles.section}>
          <p className={styles.small} data-testid="recipients-missing">
            Not known yet:{' '}
            {plan.missing.map((type) => RECIPIENT_LABELS[type].toLowerCase()).join(', ')}. We never
            guess a name or an address.
          </p>
        </div>
      ) : null}

      <div className={styles.section}>
        <h3>Add someone you know of</h3>
        <AddRecipientForm pitchId={pitch.id} disabled={locked} />
      </div>

      <div className={styles.section} data-testid="plan">
        <h3>Planned order</h3>
        {steps.length > 0 ? (
          <>
            <ol className={styles.plan}>
              {steps.map((step) => (
                <li key={step.recipient.id}>
                  <span>
                    {step.afterDays === 0 ? 'Day 0' : `Day ${step.afterDays}`}
                    {step.afterDays > 0 ? (
                      <>
                        <br />
                        {formatDay(step.plannedFor)}
                      </>
                    ) : null}
                  </span>
                  <span>
                    {step.slot === 'to' ? 'To ' : step.slot === 'cc' ? 'CC ' : 'Follow-up to '}
                    <b>{recipientName(step.recipient)}</b>
                    {step.recipient.fullName
                      ? `, ${RECIPIENT_LABELS[step.recipient.type].toLowerCase()}`
                      : ''}
                  </span>
                </li>
              ))}
            </ol>
            <p className={styles.small}>
              Dates are counted as if the first email went today. {FOLLOW_UP_NOTE} Nothing is
              scheduled or sent yet.
            </p>
          </>
        ) : (
          <p className={styles.small}>
            {pitch.sizeTier
              ? 'Add someone with an address to see the order.'
              : 'Choose the company size to see who would be written to first.'}
          </p>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Approval
// ---------------------------------------------------------------------------

function ApprovalCard({ pitch, sendSlot }: { pitch: PitchView; sendSlot?: ReactNode }) {
  const { approval, counts, plan, voice } = pitch;
  const approved = pitch.status === 'approved' && approval.approvedAt !== null;
  const locked = pitch.checkStatus === 'running';
  const open = counts.notChecked + counts.flagged;
  return (
    <Card data-testid="approval">
      <CardHeader title="Approve" subtitle="You approve these exact words and these recipients." />
      <div className={styles.section}>
        {voice.isAvailable ? (
          <VoiceIntroToggle
            pitchId={pitch.id}
            included={voice.isIncluded}
            disabled={locked}
            lengthText={seconds(voice.durationSeconds)}
          />
        ) : (
          <p className={styles.small}>
            Voice intro: you have not recorded one. You can{' '}
            <Link href="/profile">record one on your profile</Link> and include it here.
          </p>
        )}
      </div>
      <div className={styles.section}>
        {approved ? (
          <>
            <p className={`${styles.notice} ${styles.good}`} role="status" data-testid="approved">
              <Icon name="check" size="sm" />
              <span>
                Approved on {formatDayTime(approval.approvedAt!)}.{' '}
                {pitch.sentAt
                  ? 'These exact words were sent.'
                  : 'Nothing has been sent: approving and sending are separate steps.'}
              </span>
            </p>
            {pitch.sentAt ? null : (
              <p className={styles.small}>
                If you change the email, an attachment, the recipients or the voice intro, this
                approval is cancelled and you will be asked to approve again.
              </p>
            )}
            {sendSlot}
          </>
        ) : (
          <>
            <h3>What your approval covers</h3>
            <ul className={styles.covers}>
              <li>The email subject and text, exactly as shown</li>
              <li>
                The case study and the tailored resume
                {voice.isIncluded ? ', and your voice intro' : ''}
              </li>
              <li>
                {plan?.to
                  ? `To ${recipientName(plan.to)}${plan.cc ? `, CC ${recipientName(plan.cc)}` : ''}${
                      plan.followUps.length > 0
                        ? `, then ${plan.followUps.length} planned follow-up${plan.followUps.length === 1 ? '' : 's'}`
                        : ''
                    }`
                  : 'The recipients, once chosen'}
              </li>
            </ul>
            {approval.blockers.length > 0 ? (
              <div className={styles.notice} data-testid="approval-blockers">
                <Icon name="info" size="sm" />
                <div>
                  Before you can approve:
                  <ul className={styles.blockers}>
                    {approval.blockers.map((blocker) => (
                      <li key={blocker}>{blocker}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : null}
            {open > 0 && approval.blockers.length === 0 ? (
              <p className={styles.notice} data-testid="approval-warning">
                <Icon name="alert" size="sm" />
                <span>
                  {counts.notChecked > 0
                    ? `${counts.notChecked} ${counts.notChecked === 1 ? 'sentence is' : 'sentences are'} not checked. `
                    : ''}
                  {counts.flagged > 0
                    ? `${counts.flagged} ${counts.flagged === 1 ? 'claim is' : 'claims are'} not backed by a source. `
                    : ''}
                  These are your own words, so you may approve them, but read them once more.
                </span>
              </p>
            ) : null}
            <ApproveButton pitchId={pitch.id} disabled={approval.blockers.length > 0 || locked} />
            <ButtonLink href="/pitches" variant="ghost" size="sm">
              Decide later
            </ButtonLink>
          </>
        )}
      </div>
    </Card>
  );
}
