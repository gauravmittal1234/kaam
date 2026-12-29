import { BackLink, Icon, Stack } from '@/components/ui';
import type { ApplyPreview } from '@/modules/hiring';
import { GonePanel } from '@/modules/outreach/components';
import {
  CaseStudySheet,
  EmailSheet,
  plainBlocks,
  plainTitle,
  ResumeSheet,
} from '@/modules/pitch/components';
import styles from './apply.module.css';

/** They applied: what happens now, and what was sent. */
export function Applied({
  preview,
  nextHref,
}: {
  preview: ApplyPreview;
  /** Where the next pitch starts. */
  nextHref: string | null;
}) {
  return (
    <div className={styles.column}>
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
          {preview.includesVoiceIntro ? 'They can play your voice intro. ' : ''}You see here when
          they answer.
        </GonePanel>
        <details className={styles.sent}>
          <summary>
            What you sent
            <Icon name="down" size="sm" />
          </summary>
          <Words preview={preview} />
        </details>
      </Stack>
    </div>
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
