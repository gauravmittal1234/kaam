import { Avatar, Badge, ButtonLink, Card, DotLine, Icon, PageHeader, Stack } from '@/components/ui';
import { sharedTextInFull } from '@/lib/shared-facts';
import { backgroundOf, backgroundText } from '../background';
import { SAMPLE_APPLICATION as SAMPLE } from '../sample-application';
import { headlineOf, ideaOf } from '../sent-text';
import application from './application.module.css';
import { Documents } from './Documents';
import styles from './sample.module.css';

const IS_SAMPLE = 'A made-up person and made-up companies. Nobody has applied.';

/** On the first Home: what an application looks like, and the way to read one whole. */
export function SampleCard() {
  return (
    <Card data-testid="sample-card">
      <div className={styles.card}>
        <div>
          <Badge tone="indigo">Sample</Badge>
          <h2>What an application looks like</h2>
          <p>
            Each person sends one idea for your team, worked out in a case study, with a pitch and
            their resume. Read one before the first arrives.
          </p>
          <ButtonLink href="/hiring/sample">Open the sample</ButtonLink>
        </div>
        <div className={styles.preview}>
          <Avatar name={SAMPLE.candidateName} size="lg" />
          <div>
            <b>{SAMPLE.candidateName}</b>
            <span>{backgroundText(backgroundOf(SAMPLE.resumeBody)).join(' · ')}</span>
            <strong>{ideaOf(SAMPLE)}</strong>
          </div>
        </div>
      </div>
    </Card>
  );
}

/** The sample, laid out as a real application is. There is nothing to press but the documents. */
export function SampleApplicationView() {
  const headline = headlineOf(SAMPLE.resumeBody, SAMPLE.candidateName);
  return (
    <Stack>
      <PageHeader
        back={{ href: '/hiring', label: 'Home' }}
        title="A sample application"
        actions={
          <ButtonLink href="/hiring/roles/new" variant="primary">
            Post a role
          </ButtonLink>
        }
      />
      <p className={styles.notice} data-testid="sample-notice">
        <Icon name="info" size="sm" />
        <span>
          <b>This is a sample.</b> {IS_SAMPLE}
        </span>
      </p>
      <div className={application.page}>
        <div className={application.column}>
          <Card data-testid="sample-application">
            <div className={styles.who}>
              <Avatar name={SAMPLE.candidateName} size="lg" />
              <div>
                <h2>{SAMPLE.candidateName}</h2>
                {headline ? <p>{headline}</p> : null}
                <p>
                  <b>{backgroundText(backgroundOf(SAMPLE.resumeBody)).join(' · ')}</b>
                </p>
                <DotLine items={sharedTextInFull(SAMPLE.shared)} />
              </div>
              <Badge tone="indigo">Sample</Badge>
            </div>
            <div className={application.idea}>
              <p>Their idea for you</p>
              <h2>{ideaOf(SAMPLE)}</h2>
            </div>
            <Documents sent={SAMPLE} />
          </Card>
        </div>
        <div className={application.beside}>
          <Card>
            <div className={styles.next}>
              <h2>What you do with one</h2>
              <ul>
                <li>
                  <b>Shortlist or decline.</b> You read what they will be told before you press.
                </li>
                <li>
                  <b>Write to them.</b> Messages stay on Rolish, and both of you see them.
                </li>
                <li>
                  <b>Offer times.</b> They accept one, or ask for others.
                </li>
                <li>
                  <b>Make an offer.</b> They read the terms and answer here.
                </li>
              </ul>
            </div>
          </Card>
        </div>
      </div>
    </Stack>
  );
}
