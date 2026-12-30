import { Card, CardHeader, Icon, Popover } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { PEOPLE_NEEDED, GRACE_DAYS, type AnswerRate } from '../rates';
import { datesText, daysText, HOW_IT_IS_COUNTED } from '../words';
import styles from './answers.module.css';

/** The rate on a job, in one line, with how it is counted one press away. */
export function RateLine({ text, dates, how }: { text: string; dates: string; how: string[] }) {
  return (
    <div className={styles.line} data-testid="who-answers">
      <Icon name="chat" size="sm" />
      <p>
        <b>{text}</b>
        <span>{dates}, on Rolish</span>
      </p>
      <Popover isIconOnly label="How this is counted" title="How this is counted">
        <ul className={styles.how}>
          {how.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}

/** A company's own number, for its hiring team: the count, who sees it, how it is made. */
export function OwnRate({ rate, companyName }: { rate: AnswerRate | null; companyName: string }) {
  const isShown = rate !== null && rate.people >= PEOPLE_NEEDED;
  const missing = PEOPLE_NEEDED - (rate?.people ?? 0);
  return (
    <Card data-testid="own-rate">
      <CardHeader
        title="How often you answer"
        subtitle={
          isShown
            ? `Candidates see this on every job at ${shownName(companyName)}.`
            : 'Only your team sees this for now.'
        }
      />
      <div className={styles.own}>
        {rate ? (
          <>
            <div className={styles.figures}>
              <div>
                <b>
                  {rate.answered} <small>of {rate.people}</small>
                </b>
                <span>people got an answer</span>
              </div>
              <div>
                <b>{rate.usualDays === null ? 'Not known' : daysText(rate.usualDays)}</b>
                <span>usual time to an answer</span>
              </div>
            </div>
            <p className={styles.dates}>{datesText(rate)}</p>
          </>
        ) : (
          <p>
            Nothing to count yet. A person counts {GRACE_DAYS} days after their pitch or application
            reached you.
          </p>
        )}
        {isShown ? null : (
          <p className={styles.dates}>
            Candidates see it once {missing} more {missing === 1 ? 'person counts' : 'people count'}
            .
          </p>
        )}
        <details className={styles.fold}>
          <summary>
            How it is worked out
            <Icon name="down" size="sm" />
          </summary>
          <ul className={styles.how}>
            {HOW_IT_IS_COUNTED.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </details>
      </div>
    </Card>
  );
}
