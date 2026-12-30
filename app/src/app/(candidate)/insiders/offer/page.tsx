import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  DrawerButton,
  Icon,
  PageHeader,
  Popover,
  Stack,
  type BadgeTone,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getOwnInsider, getPayoutBalance, paymentsMode, type OwnInsider } from '@/modules/insiders';
import {
  BecomeInsider,
  HoursForm,
  InsidersClosed,
  insiderStyles as styles,
  meetStyles as meet,
  NetworkTabs,
  NotOpenYet,
  PauseAndStop,
  PersonCard,
  ProfileForm,
  Rules,
  WorkEmailForm,
} from '@/modules/insiders/components';
import { formatPaise, LANGUAGE_LABEL } from '@/modules/insiders/constants';
import { PAYOUT_POLICY } from '@/modules/insiders/policy';
import { formatDate, formatWhen, indiaDateOf } from '@/modules/insiders/schedule';
import { getOpenings } from '@/modules/openings';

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
    'Confirm your work email. It has to be confirmed again every 90 days.',
  ],
  company_on_hold: [
    'Hidden: company on hold',
    'amber',
    'Your company is on hold while Rolish checks its details. Candidates cannot see you until that is done.',
  ],
  needs_hours: ['Hidden: no hours', 'amber', 'Add when you are free, and candidates can see you.'],
  paused: ['Paused', 'neutral', 'You are hidden. Sessions that are booked stay.'],
  suspended: [
    'Suspended',
    'red',
    'Rolish has suspended your insider profile, so candidates cannot see you.',
  ],
};

export default async function OfferPage() {
  const user = await requirePageUser('candidate');
  if (!(await getOpenings(user.id)).insiders) return <InsidersClosed />;
  const now = new Date();
  const own = await getOwnInsider(user.id, { now });
  const balance = await getPayoutBalance(user.id);
  const state = own ? STATE[own.state] : null;
  const privacy = (
    <Popover label="Who can see you" icon="eye">
      <p>
        Candidates see your first name, role and company. Hiring accounts never see that you are an
        insider, and neither does anyone Rolish knows to work at your company. We go by their work
        email, sign-in address and profile, so we cannot catch a colleague who has told us nothing.
      </p>
    </Popover>
  );
  const payouts = (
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
        <Rules label="How payouts will work" lines={PAYOUT_POLICY} />
      </CardBody>
    </Card>
  );
  if (!own || !state) {
    return (
      <Stack>
        <PageHeader title="Be an insider" actions={privacy} />
        <NetworkTabs current="/insiders" hasInsiders />
        <BecomeInsider />
        <NotOpenYet mode={paymentsMode()} />
        {balance.lines.length > 0 ? payouts : null}
      </Stack>
    );
  }
  const emailCard = (
    <Card key="email">
      <CardHeader
        title="Work email"
        subtitle={
          own.checkEndsAt
            ? `Confirmed at ${own.companyName} until ${formatDate(indiaDateOf(own.checkEndsAt))}`
            : 'Shows that you can read mail at your company. Your company has to be on Rolish already.'
        }
        actions={
          own.checkEndsAt ? (
            <Popover label="What this means" isIconOnly>
              <p>
                This shows you can read mail there, nothing more. Check again before then to stay
                visible, or with your new work email if you change jobs. What is booked stays.
              </p>
            </Popover>
          ) : undefined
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
  );
  const hoursCard = (
    <Card key="hours">
      <CardHeader title="When you are free" />
      <CardBody>
        <HoursForm weekly={own.weekly} changes={own.changes} today={indiaDateOf(now)} />
      </CardBody>
    </Card>
  );
  return (
    <Stack>
      <PageHeader title="Your insider page" actions={privacy} />
      <NetworkTabs current="/insiders" hasInsiders />
      <section className={meet.stand} aria-label="Where you stand">
        <div>
          <Badge tone={state[1]}>{state[0]}</Badge>
          <p>{state[2]}</p>
        </div>
        <ul>
          {(
            [
              ['Your details', own.hasCurrentTerms],
              ['Work email', own.checkEndsAt !== null],
              ['Hours', own.weekly.length > 0 || own.changes.length > 0],
            ] as const
          ).map(([label, isDone]) => (
            <li key={label} data-done={isDone || undefined}>
              <span aria-hidden="true">{isDone ? <Icon name="check" size="sm" /> : null}</span>
              {label}
              <span className="visually-hidden">{isDone ? 'done' : 'still to do'}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className={styles.own}>
        <Stack>
          {own.state === 'suspended'
            ? null
            : own.checkEndsAt
              ? [hoursCard, emailCard]
              : [emailCard, hoursCard]}
          {own.state !== 'suspended' && !own.hasCurrentTerms ? (
            <Card>
              <CardHeader
                title="Please agree again"
                subtitle="What insiders agree to has changed since you last saved."
              />
              <CardBody>
                <ProfileForm own={own} />
              </CardBody>
            </Card>
          ) : null}
          {payouts}
        </Stack>
        <Stack>
          <div className={styles.cardStack}>
            <PersonCard
              level="h2"
              insiderId={own.insiderId}
              firstName={own.firstName}
              roleTitle={own.roleTitle}
              companyName={own.companyName}
              about={own.about}
              topics={own.topics}
              foot={
                <span>
                  Speaks {own.languages.map((language) => LANGUAGE_LABEL[language]).join(', ')}
                </span>
              }
            />
            {own.state === 'suspended' ? null : (
              <>
                {own.hasCurrentTerms ? (
                  <div>
                    <DrawerButton label="Edit your details" title="Your details">
                      <ProfileForm own={own} />
                    </DrawerButton>
                  </div>
                ) : null}
                <PauseAndStop isPaused={own.state === 'paused'} />
              </>
            )}
          </div>
          <NotOpenYet mode={paymentsMode()} />
        </Stack>
      </div>
    </Stack>
  );
}
