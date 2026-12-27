import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  Avatar,
  Badge,
  Card,
  CardBody,
  CardHeader,
  Frame,
  PageHeader,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getInsider, isBookingOn, paymentsMode } from '@/modules/insiders';
import {
  BookingForm,
  insiderStyles as styles,
  NotOpenYet,
  ReportForm,
} from '@/modules/insiders/components';
import { LANGUAGE_LABEL, TOPIC_LABEL } from '@/modules/insiders/constants';
import { REFUND_POLICY } from '@/modules/insiders/policy';
import { idFrom } from '../ids';

export const metadata: Metadata = { title: 'Insider', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function InsiderPage({ params }: { params: Promise<{ insiderId: string }> }) {
  const user = await requirePageUser('candidate');
  const insiderId = idFrom((await params).insiderId);
  const insider = insiderId ? await getInsider(user.id, insiderId) : null;
  if (!insider) notFound();
  const isOn = isBookingOn();
  return (
    <Stack>
      <PageHeader
        back={{ href: '/insiders', label: 'Insiders' }}
        title={insider.firstName}
        subtitle={`${insider.roleTitle}, ${insider.companyName}`}
      />
      <NotOpenYet mode={paymentsMode()} />
      <Frame
        kind="rail"
        right={
          <>
            <Card>
              <CardBody className={styles.cardStack}>
                <Avatar name={insider.firstName} size="xl" />
                {insider.about ? <p className={styles.text}>{insider.about}</p> : null}
                <div className={styles.badges}>
                  {insider.topics.map((topic) => (
                    <Badge key={topic}>{TOPIC_LABEL[topic]}</Badge>
                  ))}
                </div>
                <p>
                  Speaks {insider.languages.map((language) => LANGUAGE_LABEL[language]).join(', ')}.
                </p>
                <p className={styles.small}>
                  Rolish checked, within the last 90 days, that this person can read mail at{' '}
                  {insider.companyName}. We have not checked their role or anything else.
                </p>
              </CardBody>
              <div className={styles.section}>
                <ReportForm insiderId={insider.insiderId} />
              </div>
            </Card>
          </>
        }
      >
        <Card>
          <CardHeader title={isOn ? 'Try booking a conversation' : 'What a conversation will be'} />
          <CardBody className={styles.cardStack}>
            <p>
              You {isOn ? 'are buying' : 'will buy'} a conversation from Rolish. It is not a
              referral, an interview or a job. Insiders agree not to sell or promise one, not to
              share confidential information or interview questions, and not to record.
            </p>
            {isOn ? (
              <BookingForm
                insiderId={insider.insiderId}
                slots={insider.slots}
                mode={paymentsMode()}
              />
            ) : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="If plans change" />
          <CardBody>
            <ul className={styles.policy}>
              {REFUND_POLICY.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </Frame>
    </Stack>
  );
}
