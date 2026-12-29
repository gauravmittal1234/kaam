import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BackLink, Badge, CompanyMark, Icon, Popover, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { getInsider, isBookingOn, paymentsMode } from '@/modules/insiders';
import {
  BookingForm,
  InsiderFace,
  InsidersClosed,
  insiderStyles as styles,
  NotOpenYet,
  ReportForm,
  Rules,
} from '@/modules/insiders/components';
import {
  formatPaise,
  LANGUAGE_LABEL,
  SESSION_KINDS,
  TOPIC_LABEL,
} from '@/modules/insiders/constants';
import { REFUND_POLICY } from '@/modules/insiders/policy';
import { indiaDateOf, WEEKDAY_NAMES, weekdayOf } from '@/modules/insiders/schedule';
import { getOpenings } from '@/modules/openings';
import { idFrom } from '../ids';

export const metadata: Metadata = { title: 'Insider', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** From the statements every insider agrees to before they are shown. */
const INSIDER_LIMITS = [
  'Sell or promise a referral, an interview or a job.',
  'Share confidential information or interview questions.',
  'Record the call.',
];

export default async function InsiderPage({ params }: { params: Promise<{ insiderId: string }> }) {
  const user = await requirePageUser('candidate');
  if (!(await getOpenings(user.id)).insiders) return <InsidersClosed />;
  const insiderId = idFrom((await params).insiderId);
  const insider = insiderId ? await getInsider(user.id, insiderId) : null;
  if (!insider) notFound();
  const isOn = isBookingOn();
  const mode = paymentsMode();
  const logo = (await getCompanyLogos([insider.companyId])).get(insider.companyId) ?? null;
  const kinds = SESSION_KINDS.filter((kind) => insider.sessionMinutes.includes(kind.minutes));
  const freeDays = new Set(
    Object.values(insider.slots)
      .flatMap((slots) => slots ?? [])
      .map((slot) => weekdayOf(indiaDateOf(new Date(slot)))),
  );
  return (
    <Stack>
      <BackLink href="/insiders" label="Insiders" />
      <div className={styles.meet}>
        <article className={styles.hero}>
          <div className={styles.cover} />
          <div className={styles.heroIn}>
            <div className={styles.heroFace}>
              <InsiderFace id={insider.insiderId} />
            </div>
            <h1>{insider.firstName}</h1>
            <p className={styles.heroRole}>{insider.roleTitle}</p>
            <div className={styles.heroWork}>
              <CompanyMark name={insider.companyName} logo={logo} size="sm" />
              {insider.companyName}
              <Popover label="What Rolish checked" icon="shield" isIconOnly>
                <p>
                  Rolish checked, within the last 90 days, that this person can read mail at{' '}
                  {insider.companyName}. We have not checked their role or anything else.
                </p>
              </Popover>
            </div>
            {insider.about ? <p className={styles.quote}>{insider.about}</p> : null}
            <h2>Ask {insider.firstName} about</h2>
            <ul className={styles.topics}>
              {insider.topics.map((topic) => (
                <li key={topic}>
                  <Icon name="chat" size="sm" />
                  {TOPIC_LABEL[topic]}
                </li>
              ))}
            </ul>
          </div>
          <div className={styles.heroFoot}>
            <span>
              Speaks {insider.languages.map((language) => LANGUAGE_LABEL[language]).join(', ')}
            </span>
            <ReportForm insiderId={insider.insiderId} />
          </div>
        </article>
        <section className={styles.side} aria-labelledby="book">
          <header>
            <h2 id="book">{isOn ? 'Book a call' : `A call with ${insider.firstName}`}</h2>
            {isOn ? null : <Badge>Not open yet</Badge>}
          </header>
          {isOn ? (
            <BookingForm insiderId={insider.insiderId} slots={insider.slots} mode={mode} />
          ) : (
            <>
              <dl className={styles.prices}>
                {kinds.map((kind) => (
                  <div key={kind.minutes}>
                    <dt>{kind.minutes} minutes, planned</dt>
                    <dd>{formatPaise(kind.pricePaise)}</dd>
                  </div>
                ))}
              </dl>
              {freeDays.size > 0 ? (
                <div className={styles.usual}>
                  <p>Days with free time, next four weeks</p>
                  <ul>
                    {WEEKDAY_NAMES.map((day, index) =>
                      freeDays.has(index + 1) ? (
                        <li key={day} data-free>
                          {day.slice(0, 3)}
                        </li>
                      ) : (
                        <li key={day} aria-hidden="true">
                          {day.slice(0, 3)}
                        </li>
                      ),
                    )}
                  </ul>
                </div>
              ) : null}
            </>
          )}
          <p className={styles.sideNote}>
            A conversation, bought from Rolish. It is not a referral, an interview or a job.
          </p>
          <div>
            <Rules label="What insiders agree not to do" lines={INSIDER_LIMITS} />
            <Rules label="If plans change" lines={REFUND_POLICY} />
          </div>
          {isOn ? <NotOpenYet mode={mode} /> : null}
        </section>
      </div>
    </Stack>
  );
}
