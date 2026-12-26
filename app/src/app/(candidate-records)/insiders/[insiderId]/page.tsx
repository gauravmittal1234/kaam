import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Badge, ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getInsider, isBookingOn } from '@/modules/insiders';
import {
  BookingForm,
  insiderStyles as styles,
  ReportForm,
  TestMoney,
} from '@/modules/insiders/components';
import { BOOKING_OFF, LANGUAGE_LABEL, TOPIC_LABEL } from '@/modules/insiders/constants';
import { REFUND_POLICY } from '@/modules/insiders/policy';
import { idFrom } from '../ids';

export const metadata: Metadata = { title: 'Insider', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function InsiderPage({ params }: { params: Promise<{ insiderId: string }> }) {
  const user = await requirePageUser('candidate');
  const insiderId = idFrom((await params).insiderId);
  const insider = insiderId ? await getInsider(user.id, insiderId) : null;
  if (!insider) notFound();
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title={insider.firstName}
          subtitle={`${insider.roleTitle}, ${insider.companyName}`}
          actions={
            <ButtonLink href="/insiders" variant="quiet" size="sm">
              All insiders
            </ButtonLink>
          }
        />
        <div className={styles.section}>
          {insider.about ? <p className={styles.text}>{insider.about}</p> : null}
          <div className={styles.badges}>
            {insider.topics.map((topic) => (
              <Badge key={topic}>{TOPIC_LABEL[topic]}</Badge>
            ))}
          </div>
          <p>Speaks {insider.languages.map((language) => LANGUAGE_LABEL[language]).join(', ')}.</p>
          <p className={styles.small}>
            Rolish checked, within the last 90 days, that this person can read mail at{' '}
            {insider.companyName}. We have not checked their role or anything else.
          </p>
        </div>
      </Card>
      <Card>
        <CardHeader title="Book a conversation" />
        <div className={styles.section}>
          <p className={styles.notice}>
            <Icon name="info" size="sm" />
            <span>
              You are buying a conversation from Rolish. It is not a referral, an interview or a
              job. Insiders agree not to sell or promise one, not to share confidential information
              or interview questions, and not to record.
            </span>
          </p>
          <TestMoney />
          {isBookingOn() ? (
            <BookingForm insiderId={insider.insiderId} slots={insider.slots} />
          ) : (
            <p className={styles.notice} data-testid="booking-off">
              <Icon name="lock" size="sm" />
              <span>{BOOKING_OFF}</span>
            </p>
          )}
        </div>
        <div className={styles.section}>
          <h3>If plans change</h3>
          <ul className={styles.policy}>
            {REFUND_POLICY.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <div className={styles.section}>
          <ReportForm insiderId={insider.insiderId} />
        </div>
      </Card>
    </div>
  );
}
