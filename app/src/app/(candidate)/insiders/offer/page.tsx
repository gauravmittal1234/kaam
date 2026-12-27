import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Card, CardHeader, Icon, type BadgeTone } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getOwnInsider, getPayoutBalance, type OwnInsider } from '@/modules/insiders';
import {
  HoursForm,
  insiderStyles as styles,
  NetworkTabs,
  PauseAndStop,
  ProfileForm,
  TestMoney,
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
  listed: ['Shown to candidates', 'green', 'Candidates can find you and book your free times.'],
  needs_check: [
    'Hidden: work email not confirmed',
    'amber',
    'Confirm your work email below. It has to be confirmed again every 90 days.',
  ],
  company_on_hold: [
    'Hidden: company on hold',
    'amber',
    'Your company is on hold while Rolish checks its details. Candidates cannot see or book you until that is done.',
  ],
  needs_hours: ['Hidden: no hours', 'amber', 'Add when you are free below.'],
  paused: ['Paused', 'neutral', 'You are hidden. Sessions that are booked stay.'],
  suspended: [
    'Suspended',
    'red',
    'Rolish has suspended your insider profile, so candidates cannot see or book you.',
  ],
};

export default async function OfferPage() {
  const user = await requirePageUser('candidate');
  const now = new Date();
  const own = await getOwnInsider(user.id, { now });
  const balance = await getPayoutBalance(user.id);
  const state = own ? STATE[own.state] : null;
  return (
    <div className={styles.stack}>
      <NetworkTabs current="/insiders/offer" />
      <Card>
        <CardHeader
          level={1}
          title="Be an insider"
          subtitle="Talk to candidates about where you work, at times you choose. Rolish sells the session and owes you a payout for it."
        />
        <div className={styles.section}>
          {state ? (
            <div className={styles.row}>
              <Badge tone={state[1]}>{state[0]}</Badge>
              <span>{state[2]}</span>
            </div>
          ) : null}
          <p className={styles.notice}>
            <Icon name="shield" size="sm" />
            <span>
              Candidates see your first name, role and company. Hiring accounts never see that you
              are an insider, and neither does anyone Rolish knows to work at your company. We go by
              their work email, sign-in address and profile, so we cannot catch a colleague who has
              told us nothing.
            </span>
          </p>
          <TestMoney />
        </div>
      </Card>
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
            <div className={styles.section}>
              <WorkEmailForm
                key={own.checkEndsAt?.toISOString() ?? 'none'}
                isCodePending={own.isCodePending}
                isChecked={own.checkEndsAt !== null}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="When you are free" />
            <div className={styles.section}>
              <HoursForm weekly={own.weekly} changes={own.changes} today={indiaDateOf(now)} />
            </div>
          </Card>
        </>
      ) : null}
      {own || balance.lines.length > 0 ? (
        <Card>
          <CardHeader title="Your payouts" subtitle="What your sessions have earned so far." />
          <div className={styles.section}>
            <p className={styles.balance} data-testid="payout-balance">
              {formatPaise(balance.balancePaise)}
            </p>
            <p className={styles.small}>
              Test entries: no money is behind this balance and nothing can be paid out yet.
            </p>
            <ul className={styles.policy}>
              {PAYOUT_POLICY.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          {balance.lines.length > 0 ? (
            <ul className={styles.list} aria-label="Payout entries">
              {balance.lines.map((line, index) => (
                <li key={index}>
                  <Icon name="text" />
                  <div className={styles.who}>
                    <Link href={`/insiders/sessions/${line.sessionId}`}>
                      {formatPaise(line.amountPaise)}
                    </Link>
                    <span className={styles.small}>Added {formatWhen(line.at)} IST</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      ) : null}
      {own?.state === 'suspended' ? null : (
        <Card>
          <CardHeader title={own ? 'Your details' : 'Start with your details'} />
          <div className={styles.section}>
            <ProfileForm own={own} />
          </div>
          {own ? (
            <div className={styles.section}>
              <PauseAndStop isPaused={own.state === 'paused'} />
            </div>
          ) : null}
        </Card>
      )}
    </div>
  );
}
