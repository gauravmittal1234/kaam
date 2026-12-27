import Link from 'next/link';
import { panelStyles as styles } from '@/components/forms';
import { Badge, ButtonLink, Card, CardHeader, type BadgeTone } from '@/components/ui';
import { writeMoment } from '@/lib/india-time';
import type { OwnInterview } from '@/modules/interviews';
import type { PrepSummary } from '../types';

const STATUS: Record<PrepSummary['status'], { text: string; tone: BadgeTone }> = {
  researching: { text: 'Researching', tone: 'indigo' },
  writing: { text: 'Writing', tone: 'indigo' },
  ready: { text: 'Ready', tone: 'green' },
  failed: { text: 'Did not finish', tone: 'red' },
};

export function PrepList({ preps }: { preps: PrepSummary[] }) {
  return preps.map((prep) => (
    <section key={prep.id} className={styles.section} data-testid="prep-item">
      <div className={styles.between}>
        <p className={styles.title}>
          <Link href={`/prep/${prep.id}`}>{prep.roleTitle}</Link>{' '}
          <span className={styles.small}>{prep.companyName}</span>
        </p>
        <Badge tone={STATUS[prep.status].tone}>{STATUS[prep.status].text}</Badge>
      </div>
      {prep.startsAt ? (
        <p className={styles.small}>Interview on {writeMoment(prep.startsAt)}, India time</p>
      ) : null}
    </section>
  ));
}

export function UpcomingInterviews({ interviews }: { interviews: OwnInterview[] }) {
  return (
    <Card data-testid="prep-upcoming">
      <CardHeader title="Your coming interviews" />
      {interviews.map((interview) => (
        <section key={interview.id} className={styles.section}>
          <div className={styles.between}>
            <div>
              <p className={styles.title}>
                {interview.roleTitle} <span className={styles.small}>{interview.companyName}</span>
              </p>
              <p className={styles.small}>
                {interview.startsAt
                  ? `${writeMoment(interview.startsAt)}, India time`
                  : 'Time not fixed yet'}
              </p>
            </div>
            <ButtonLink href={`/prep/new?interview=${interview.id}`} size="sm" variant="outline">
              Prepare<span className="visually-hidden"> for {interview.companyName}</span>
            </ButtonLink>
          </div>
        </section>
      ))}
    </Card>
  );
}
