import { ButtonLink, Card, CardHeader, Frame, Icon, PageHeader, Stack } from '@/components/ui';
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
    <Stack>
      <PageHeader
        back={{ href: `/pitches/${preview.pitchId}`, label: 'Your pitch' }}
        title={hasApplied ? 'You applied through Rolish' : 'Apply through Rolish'}
        subtitle={`${preview.roleTitle} · ${preview.companyName}${
          preview.companyDomain ? ` (${preview.companyDomain})` : ''
        }${preview.isCompanyReviewed ? '' : ' · Not reviewed by Rolish'}`}
      />
      <div className={styles.frame}>
        <Frame kind="work" right={<Decide preview={preview} hasApplied={hasApplied} />}>
          <div data-testid="apply-content">
            <Stack>
              <Card className={styles.doc}>
                <h2>Email</h2>
                <EmailSheet
                  subject={plainTitle(preview.subject)}
                  lines={[{ label: 'From', value: preview.candidateName }]}
                  blocks={plainBlocks(preview.body)}
                />
              </Card>
              <Card className={styles.doc}>
                <h2>Case study</h2>
                <CaseStudySheet
                  title={plainTitle(preview.caseStudyTitle ?? '')}
                  blocks={plainBlocks(preview.caseStudyBody)}
                />
              </Card>
              <Card className={styles.doc}>
                <h2>Resume</h2>
                <ResumeSheet body={preview.resumeBody} />
              </Card>
            </Stack>
          </div>
        </Frame>
      </div>
    </Stack>
  );
}

function Decide({ preview, hasApplied }: { preview: ApplyPreview; hasApplied: boolean }) {
  const voice = preview.includesVoiceIntro
    ? 'Your voice intro is included. The hiring team can play it.'
    : 'No voice intro is included.';
  if (hasApplied) {
    return (
      <Card className={styles.decide}>
        <CardHeader title="With the hiring team" />
        <div className={styles.panel}>
          <p className={styles.done} data-testid="applied-notice">
            You applied. The hiring team has this pitch on Rolish. {voice}
          </p>
          <ButtonLink href={`/tracker/${preview.pitchId}`} variant="primary" block>
            Open your application
          </ButtonLink>
        </div>
      </Card>
    );
  }
  return (
    <Card className={styles.decide}>
      <CardHeader title="Who sees this" />
      <div className={styles.panel}>
        <ul className={styles.facts}>
          <li>
            <Icon name="people" size="sm" />
            <span>
              People at {preview.companyName} whose work email
              {preview.companyDomain ? ` at ${preview.companyDomain}` : ''} is checked.
            </span>
          </li>
          <li>
            <Icon name="file" size="sm" />
            <span>They see your name and exactly the words shown here. {voice}</span>
          </li>
          <li>
            <Icon name="lock" size="sm" />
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
          <>
            <ApplyButton pitchId={preview.pitchId} fingerprint={preview.fingerprint} />
            <div>
              <ButtonLink href={`/pitches/${preview.pitchId}`}>Edit the pitch first</ButtonLink>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
