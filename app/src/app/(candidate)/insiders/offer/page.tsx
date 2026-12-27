import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  Frame,
  Icon,
  PageHeader,
  Stack,
  type BadgeTone,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  getOwnInsider,
  getPayoutBalance,
  isBookingOn,
  paymentsMode,
  type OwnInsider,
} from '@/modules/insiders';
import {
  HoursForm,
  insiderStyles as styles,
  NetworkTabs,
  NotOpenYet,
  PauseAndStop,
  ProfileForm,
  WorkEmailForm,
} from '@/modules/insiders/components';
import { formatPaise } from '@/modules/insiders/constants';
import { PAYOUT_POLICY } from '@/modules/insiders/policy';
import { formatDate, formatWhen, indiaDateOf } from '@/modules/insiders/schedule';

export const metadata: Metadata = {
  title: 'Be an insider',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

const STATE: Record<OwnInsider['state'], [string, BadgeTone, string]> = {
  listed: [
    'Shown to candidates',
    'green',
    'Candidates can see your profile. No real booking can be made until booking opens.',
  ],
  needs_check: [
    'Hidden: work email not confirmed',
    'amber',
    'Confirm your work email below. It has to be confirmed again every 90 days.',
  ],
  company_on_hold: [
    'Hidden: company on hold',
    'amber',
    'Your company is on hold while Rolish checks its details. Candidates cannot see you until that is done.',
  ],
  needs_hours: ['Hidden: no hours', 'amber', 'Add when you are free below.'],
  paused: ['Paused', 'neutral', 'You are hidden. Sessions that are booked stay.'],
  suspended: [
    'Suspended',
    'red',
    'Rolish has suspended your insider profile, so candidates cannot see you.',
  ],
};

export default async function OfferPage() {
  const user = await requirePageUser('candidate');
  const now = new Date();
  const own = await getOwnInsider(user.id, { now });
  const balance = await getPayoutBalance(user.id);
  const state = own ? STATE[own.state] : null;
  const isOn = isBookingOn();
  return (
    <Stack>
      <PageHeader
        title="Be an insider"
        subtitle="Talk to candidates about where you work, at times you choose. You can set up your profile now, before booking opens."
        actions={state ? <Badge tone={state[1]}>{state[0]}</Badge> : undefined}
      />
      <NetworkTabs current="/insiders/offer" isBookingOn={isOn} />
      <NotOpenYet mode={paymentsMode()} />
      <Frame
        kind="rail"
        right={
          <>
            <Card>
              <CardHeader title="Who can see you" />
              <CardBody>
                <p>
                  Candidates see your first name, role and company. Hiring accounts never see that
                  you are an insider, and neither does anyone Rolish knows to work at your company.
                  We go by their work email, sign-in address and profile, so we cannot catch a
                  colleague who has told us nothing.
                </p>
              </CardBody>
            </Card>
            {own || balance.lines.length > 0 ? (
              <Card>
                <CardHeader title="Your payouts" />
                <CardBody className={styles.cardStack}>
                  <div>
                    <p className={styles.balance} data-testid="payout-balance">
                      {formatPaise(balance.balancePaise)}
                    </p>
                    <p className={styles.small}>
                      Test entries: no money is behind this balance and nothing can be paid out yet.
                    </p>
                  </div>
                  {balance.lines.length > 0 ? (
                    <ul className={styles.entries} aria-label="Payout entries">
                      {balance.lines.map((line, index) => (
                        <li key={index}>
                          <Link href={`/insiders/sessions/${line.sessionId}`}>
                            {formatPaise(line.amountPaise)}
                          </Link>
                          <span className={styles.small}>Added {formatWhen(line.at)} IST</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <details className={styles.how}>
                    <summary>
                      How payouts will work
                      <Icon name="down" size="sm" />
                    </summary>
                    <ul className={styles.policy}>
                      {PAYOUT_POLICY.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </details>
                </CardBody>
              </Card>
            ) : null}
          </>
        }
      >
        {state ? <p>{state[2]}</p> : null}
        {own && own.state !== 'suspended' ? (
          <>
            <Card>
              <CardHeader
                title="Work email"
                subtitle={
                  own.checkEndsAt
                    ? `Confirmed at ${own.companyName} until ${formatDate(indiaDateOf(own.checkEndsAt))}. This shows you can read mail there, nothing more. Check again before then to stay visible, or with your new work email if you change jobs. What is booked stays.`
                    : 'Shows that you can read mail at your company. Your company has to be on Rolish already.'
                }
              />
              <CardBody>
                <WorkEmailForm
                  key={own.checkEndsAt?.toISOString() ?? 'none'}
                  isCodePending={own.isCodePending}
                  isChecked={own.checkEndsAt !== null}
                />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="When you are free" />
              <CardBody>
                <HoursForm weekly={own.weekly} changes={own.changes} today={indiaDateOf(now)} />
              </CardBody>
            </Card>
          </>
        ) : null}
        {own?.state === 'suspended' ? null : (
          <Card>
            <CardHeader title={own ? 'Your details' : 'Start with your details'} />
            <CardBody>
              <ProfileForm own={own} />
            </CardBody>
            {own ? (
              <div className={styles.section}>
                <PauseAndStop isPaused={own.state === 'paused'} />
              </div>
            ) : null}
          </Card>
        )}
      </Frame>
    </Stack>
  );
}
