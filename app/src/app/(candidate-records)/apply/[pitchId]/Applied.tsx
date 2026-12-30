import { shownName } from '@/lib/shown-name';
import { sharedText } from '@/lib/shared-facts';
import { BackLink, Icon, Stack } from '@/components/ui';
import type { ApplyPreview } from '@/modules/hiring';
import { DoorsLink } from '@/modules/doors/components/DoorsLink';
import { GonePanel } from '@/modules/outreach/components';
import {
  CaseStudySheet,
  EmailSheet,
  plainBlocks,
  plainTitle,
  ResumeSheet,
} from '@/modules/pitch/components';
import { StudyDocument } from '@/modules/study/components';
import { parseStudy } from '@/modules/study/read';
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
  const shared = sharedText(preview.shared);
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
          The hiring team at {shownName(preview.companyName)} has your pitch for {preview.roleTitle}
          . {preview.includesVoiceIntro ? 'They can play your voice intro. ' : ''}You see here when
          they answer.
        </GonePanel>
        <div>
          <DoorsLink pitchId={preview.pitchId} />
        </div>
        <details className={styles.sent}>
          <summary>
            What you sent
            <Icon name="down" size="sm" />
          </summary>
          {shared.length > 0 ? (
            <p className={styles.shared} data-testid="also-shared">
              You also shared: {shared.join(' · ')}
            </p>
          ) : null}
          <Words preview={preview} />
        </details>
      </Stack>
    </div>
  );
}

/** The three documents, as they arrive. */
function Words({ preview }: { preview: ApplyPreview }) {
  const study = parseStudy(preview.caseStudyBody);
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
        {study ? (
          <div className={styles.study} data-testid="case-study-body">
            <h3>{preview.caseStudyTitle}</h3>
            <StudyDocument study={study} id="case-study" />
          </div>
        ) : (
          <CaseStudySheet
            title={plainTitle(preview.caseStudyTitle ?? '')}
            blocks={plainBlocks(preview.caseStudyBody)}
          />
        )}
      </section>
      <section className={styles.doc}>
        <h2>Resume</h2>
        <ResumeSheet body={preview.resumeBody} />
      </section>
    </div>
  );
}
