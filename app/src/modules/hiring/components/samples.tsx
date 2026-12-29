import { Avatar, Badge, Icon } from '@/components/ui';
import { SAMPLE_APPLICATION as SAMPLE } from '../sample-application';
import { ideaOf } from '../sent-text';
import styles from './start.module.css';

/** Three made-up people, as the applicants page has them. */
export function SampleApplicants() {
  return (
    <div className={styles.sheet}>
      <div className={styles.applicant} data-main>
        <Avatar name={SAMPLE.candidateName} size="lg" />
        <b>{SAMPLE.candidateName}</b>
        <Badge tone="amber">New</Badge>
        <p>{ideaOf(SAMPLE)}</p>
        <ul>
          <li>
            <Icon name="idea" size="sm" />
            Case study
          </li>
          <li>
            <Icon name="send" size="sm" />
            Pitch
          </li>
          <li>
            <Icon name="file" size="sm" />
            Resume
          </li>
        </ul>
      </div>
      <div className={styles.applicant}>
        <Avatar name="Dev Placeholder" size="lg" />
        <b>Dev Placeholder</b>
        <Badge>Shortlisted</Badge>
        <p>Give every failed payment a reason and one button to try again</p>
      </div>
      <div className={styles.applicant}>
        <Avatar name="Leena Example" size="lg" />
        <b>Leena Example</b>
        <Badge tone="indigo">Interview</Badge>
        <p>Turn the ten most common support calls into the roadmap</p>
      </div>
    </div>
  );
}
