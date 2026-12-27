import { BackLink, ButtonLink, CompanyMark, Icon } from '@/components/ui';
import type { ApplyPreview } from '@/modules/hiring';
import { ApplyButton } from '@/modules/hiring/components/HiringControls';
import {
  CaseStudySheet,
  EmailSheet,
  plainBlocks,
  plainTitle,
  ResumeSheet,
} from '@/modules/pitch/components';
import styles from './apply.module.css';

/** Exactly what the hiring team would receive, and the button that sends it to them. */
export function ApplyReview({ preview }: { preview: ApplyPreview }) {
  const hasApplied = preview.applicationId !== null;
  return (
    <div className={styles.apply}>
      <Decide preview={preview} hasApplied={hasApplied} />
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
    </div>
  );
}

/** Who gets it and what they see, beside the words themselves until they have decided. */
function Decide({ preview, hasApplied }: { preview: ApplyPreview; hasApplied: boolean }) {
  const { companyName, companyDomain } = preview;
  const voice = preview.includesVoiceIntro
    ? 'Your voice intro is included. The hiring team can play it.'
    : 'No voice intro is included.';
  return (
    <header className={styles.decide} data-done={hasApplied ? '' : undefined}>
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
      <h1>{hasApplied ? 'You applied through Rolish' : 'Apply through Rolish'}</h1>
      <p className={styles.role}>{preview.roleTitle}</p>
      {hasApplied ? (
        <>
          <p data-testid="applied-notice">
            You applied. The hiring team has this pitch on Rolish. {voice}
          </p>
          <ButtonLink href={`/tracker/${preview.pitchId}`} variant="primary" block>
            Open your application
          </ButtonLink>
        </>
      ) : (
        <>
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
        </>
      )}
    </header>
  );
}
