import Link from 'next/link';
import { panelStyles as styles } from '@/components/forms';
import { Badge, Card, CardHeader, type BadgeTone } from '@/components/ui';
import { formatDay } from '@/modules/matching/format';
import type { AgainstGoal, AgainstRange, OfferHelp } from '../types';
import { AskForm, CounterEditor } from './CounterForms';

const RANGE: Record<AgainstRange, { text: string; tone: BadgeTone }> = {
  below: { text: 'Below the range', tone: 'amber' },
  within: { text: 'Within the range', tone: 'green' },
  above: { text: 'Above the range', tone: 'green' },
};
const GOAL: Record<AgainstGoal, { text: string; tone: BadgeTone }> = {
  below: { text: 'Below your minimum', tone: 'amber' },
  meets: { text: 'Equal to your minimum', tone: 'green' },
  above: { text: 'Above your minimum', tone: 'green' },
};

/** Where the offer stands. Only comparisons of like with like; the rest says why there is none. */
export function CompareCard({ help }: { help: OfferHelp }) {
  const { offer, pay, isSameWork, againstPosting, againstSimilar, goal } = help;
  const what = offer.engagement === 'full_time' ? 'Fixed pay' : 'The rate';
  return (
    <Card data-testid="compare-card">
      <CardHeader title="How it compares" subtitle={`${what} only, before tax.`} />
      <section className={styles.section}>
        <h3>Against this posting</h3>
        {againstPosting ? (
          <div>
            <Badge tone={RANGE[againstPosting].tone}>{RANGE[againstPosting].text}</Badge>
          </div>
        ) : (
          <p className={styles.small}>
            {pay?.posted && !isSameWork
              ? 'The posting and this offer are not for the same kind of work, so their pay can’t be compared.'
              : pay?.posted
                ? 'The posting states pay in a way that can’t be compared with this offer.'
                : 'The posting does not state pay.'}
          </p>
        )}
      </section>
      <section className={styles.section}>
        <h3>Against similar open roles</h3>
        {againstSimilar && pay?.range ? (
          <>
            <div>
              <Badge tone={RANGE[againstSimilar].tone}>{RANGE[againstSimilar].text}</Badge>
            </div>
            <p className={styles.small}>
              From {pay.range.postingCount} postings at {pay.range.companyCount} companies. A
              posting may state more than fixed pay, so read a few of them below.
            </p>
          </>
        ) : (
          <p className={styles.small}>Not enough posted pay to compare.</p>
        )}
      </section>
      <section className={styles.section} data-testid="own-goal">
        <h3>Against your own minimum</h3>
        {goal ? (
          <>
            <div>
              <Badge tone={GOAL[goal].tone}>{GOAL[goal].text}</Badge>
            </div>
            <p className={styles.small}>
              Only you see this. Your minimum is never shown to a hiring team or used in a draft.
            </p>
          </>
        ) : offer.engagement === 'full_time' ? (
          <p className={styles.small}>
            You have not set a minimum. You can, in <Link href="/preferences">Preferences</Link>.
            Only you see it.
          </p>
        ) : (
          <p className={styles.small}>
            Your minimum is for a year of full-time work, so it is not compared with a rate.
          </p>
        )}
      </section>
    </Card>
  );
}

/** Ask for more or ask a question: choose, draft, edit, send. */
export function CounterCard({ help }: { help: OfferHelp }) {
  const { offer, counter } = help;
  const isSent = Boolean(counter?.sentAt);
  return (
    <Card data-testid="counter-card">
      <CardHeader
        title="Ask for more, or ask a question"
        subtitle="Choose what to ask. We draft a message, you edit it, and nothing goes until you send it."
      />
      {isSent && counter ? (
        <section className={styles.section} data-testid="counter-sent">
          <h3>You sent this on {formatDay(counter.sentAt as Date)}</h3>
          <p className={styles.typed}>{counter.body}</p>
          <p className={styles.small}>
            <Link href={`/messages/hiring/${offer.applicationId}`}>Open the thread</Link>
          </p>
        </section>
      ) : null}
      <section className={styles.section}>
        <h3>1. Say what you want</h3>
        <AskForm
          offerId={offer.id}
          asksFor={offer.engagement === 'full_time' ? 'year' : 'rate'}
          questions={help.questions}
          hasCounter={counter !== null && !isSent}
        />
        <p className={styles.small}>
          A company may say no, or keep the offer as it is. This is not legal or tax advice.
        </p>
      </section>
      <section className={styles.section}>
        <h3>2. Check the message and send it</h3>
        {counter?.isAiDraft && !isSent ? (
          <p className={styles.small}>
            Put together by AI from set sentences. The figures you asked for and your reasons are as
            you typed them. Any other pay in it is what a posting states.
          </p>
        ) : null}
        <CounterEditor
          key={isSent ? 'new' : (counter?.savedAt.getTime() ?? 'new')}
          offerId={offer.id}
          initial={isSent ? '' : (counter?.body ?? '')}
          sendsTo={help.sendsTo}
          pitchId={offer.pitchId}
          isMain={offer.source === 'outside' || offer.isPastDue || offer.isOnHold}
        />
      </section>
    </Card>
  );
}
