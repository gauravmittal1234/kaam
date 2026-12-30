import Link from 'next/link';
import { CompanyMark, Icon } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { shownName } from '@/lib/shown-name';
import type { InsiderCard } from '../browse';
import {
  formatPaise,
  LANGUAGE_LABEL,
  testMark,
  TOPIC_SHORT,
  type PaymentsMode,
  type Topic,
} from '../constants';
import { STARTERS } from '../questions';
import { formatDate, formatTime, indiaDateOf } from '../schedule';
import { InsiderFace } from './Face';
import styles from './meet.module.css';

/** People to talk to: who they are, what they can tell you, and times to pick from right there. */
export function PeopleRows({
  people,
  logos,
  isBookingOn,
  mode,
  topic = null,
  label,
}: {
  people: InsiderCard[];
  logos: ReadonlyMap<number, string>;
  isBookingOn: boolean;
  mode: PaymentsMode;
  /** What was asked for: put first, with a question to ask. */
  topic?: Topic | null;
  label?: string;
}) {
  return (
    <ul className={styles.rows} aria-label={label}>
      {people.map((insider, index) => {
        const topics = topic
          ? [topic, ...insider.topics.filter((one) => one !== topic)]
          : insider.topics;
        const price = insider.prices[insider.timesMinutes] ?? 0;
        return (
          <li key={insider.insiderId} data-testid="insider-row">
            <div className={styles.who}>
              <InsiderFace id={insider.insiderId} size="lg" />
              <div>
                <h3>
                  <Link
                    href={`/insiders/${insider.insiderId}`}
                    aria-label={`${isBookingOn ? 'See times for' : 'See the profile of'} ${insider.firstName}, ${shownName(insider.companyName)}`}
                  >
                    {insider.firstName}
                  </Link>
                </h3>
                <p>
                  {insider.roleTitle}
                  <span className={phone.phone}>, {shownName(insider.companyName)}</span>
                </p>
                <p className={`${styles.at} ${phone.wide}`}>
                  <CompanyMark
                    name={insider.companyName}
                    logo={logos.get(insider.companyId) ?? null}
                    size="sm"
                  />
                  {shownName(insider.companyName)}
                </p>
              </div>
              {/* A phone shows who it is and how soon. What they tell, and all times, are on their page. */}
              <span className={styles.soon}>
                {isBookingOn && insider.times[0] ? (
                  <>
                    <span className="visually-hidden">Free from </span>
                    {formatDate(indiaDateOf(insider.times[0]))}
                  </>
                ) : (
                  <Icon name="next" size="sm" />
                )}
              </span>
            </div>
            <div className={`${styles.tells} ${phone.wide}`}>
              {insider.about ? <p className={styles.says}>{insider.about}</p> : null}
              <p>
                <b>Ask about</b> {topics.map((one) => TOPIC_SHORT[one].toLowerCase()).join(', ')}
              </p>
              {topic ? (
                <p className={styles.tryAsking}>
                  “{STARTERS[topic][index % STARTERS[topic].length]}”
                </p>
              ) : null}
              <p className={styles.speaks}>
                Speaks {insider.languages.map((language) => LANGUAGE_LABEL[language]).join(', ')}
              </p>
            </div>
            {isBookingOn ? (
              <div className={`${styles.free} ${phone.wide}`}>
                <p>
                  <b>{insider.timesMinutes} minutes</b> {formatPaise(price)}
                  {testMark(mode)}
                </p>
                <ul aria-label={`Free times with ${insider.firstName}, India time`}>
                  {insider.times.map((time) => (
                    <li key={time.toISOString()}>
                      <Link
                        href={`/insiders/${insider.insiderId}?at=${encodeURIComponent(time.toISOString())}&minutes=${insider.timesMinutes}`}
                        prefetch={false}
                      >
                        <span>{formatDate(indiaDateOf(time))}</span>
                        <b>{formatTime(time)}</b>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
