import { BackLink, ButtonLink, CompanyMark, Icon, Stack } from '@/components/ui';
import type { ApplyPreview } from '@/modules/hiring';
import { ApplyButton } from '@/modules/hiring/components/HiringControls';
import { GonePanel } from '@/modules/outreach/components';
import {
  CaseStudySheet,
  EmailSheet,
  plainBlocks,
  plainTitle,
  ResumeSheet,
} from '@/modules/pitch/components';
import styles from './apply.module.css';

/** Exactly what the hiring team would receive, and the button that sends it to them. */
export function ApplyReview({
  preview,
  nextHref,
}: {
  preview: ApplyPreview;
  /** Where the next pitch starts, once this one has gone. */
  nextHref: string | null;
}) {
  if (preview.applicationId === null) {
    return (
      <div className={styles.apply}>
        <Decide preview={preview} />
        <Words preview={preview} />
      </div>
    );
  }
  return (
    <Stack>
      <BackLink href="/tracker" label="Applications" />
      <GonePanel
        testId="applied-notice"
        level={1}
        title="You applied through Rolish"
        href={`/tracker/${preview.pitchId}`}
        label="See your application"
        nextHref={nextHref}
      >
        The hiring team at {preview.companyName} has your pitch for {preview.roleTitle}.{' '}
        {preview.includesVoiceIntro ? 'They can play your voice intro. ' : ''}You see here when they
        answer.
      </GonePanel>
      <details className={styles.sent}>
        <summary>
          What you sent
          <Icon name="down" size="sm" />
        </summary>
        <Words preview={preview} />
      </details>
    </Stack>
  );
}

/** The three documents, as they arrive. */
function Words({ preview }: { preview: ApplyPreview }) {
  return (
    <div className={styles.content} data-testid="apply-content">
      <section className={styles.doc}>
        <h2>Email</h2>
        <EmailSheet
          subject={plainTitle(preview.subject)}
          lines={[{ label: 'From', value: preview.candidateName }]}
          blocks={plainBlocks(preview.body)}
        />
      </section>
      <section className={styles.doc}>
        <h2>Case study</h2>
        <CaseStudySheet
          title={plainTitle(preview.caseStudyTitle ?? '')}
          blocks={plainBlocks(preview.caseStudyBody)}
        />
      </section>
      <section className={styles.doc}>
        <h2>Resume</h2>
        <ResumeSheet body={preview.resumeBody} />
      </section>
    </div>
  );
}

/** Who gets it and what they see, beside the words themselves until they have decided. */
function Decide({ preview }: { preview: ApplyPreview }) {
  const { companyName, companyDomain } = preview;
  const voice = preview.includesVoiceIntro
    ? 'Your voice intro is included. The hiring team can play it.'
    : 'No voice intro is included.';
  return (
    <header className={styles.decide}>
      <BackLink href={`/pitches/${preview.pitchId}`} label="Your pitch" />
      <div className={styles.to}>
        <CompanyMark name={companyName} size="lg" />
        <p>
          <b>{companyName}</b>
          {[companyDomain, preview.isCompanyReviewed ? null : 'Not reviewed by Rolish']
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <h1>Apply through Rolish</h1>
      <p className={styles.role}>{preview.roleTitle}</p>
      <ul className={styles.facts} aria-label="Who sees this">
        <li>
          <Icon name="people" />
          <span>
            People at {companyName} whose work email
            {companyDomain ? ` at ${companyDomain}` : ''} is checked.
          </span>
        </li>
        <li>
          <Icon name="file" />
          <span>They see your name and exactly the words shown here. {voice}</span>
        </li>
        <li>
          <Icon name="lock" />
          <span>
            Nothing else: not your pay, your other applications, your matches or your contact
            details. No email is sent.
          </span>
        </li>
      </ul>
      {preview.blockers.length > 0 ? (
        <ul className={styles.blockers} data-testid="apply-blockers">
          {preview.blockers.map((blocker) => (
            <li key={blocker}>{blocker}</li>
          ))}
        </ul>
      ) : (
        <div className={styles.act}>
          <ApplyButton pitchId={preview.pitchId} fingerprint={preview.fingerprint} />
          <ButtonLink href={`/pitches/${preview.pitchId}`} variant="ghost" block>
            Edit the pitch first
          </ButtonLink>
        </div>
      )}
    </header>
  );
}
