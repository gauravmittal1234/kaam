import Link from 'next/link';
import { HOME_CURRENCY } from '@/lib/currencies';
import { Badge, Card, CardHeader, Icon, Popover, type BadgeTone } from '@/components/ui';
import { formatDay } from '@/modules/matching/format';
import type { AgainstGoal, AgainstRange, OfferHelp } from '../types';
import type { AskSetup } from './AskTool';
import styles from './ask.module.css';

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

const Mark = ({ text, tone }: { text: string; tone: BadgeTone }) => (
  <Badge tone={tone}>{text}</Badge>
);

/** Where the offer stands. Only comparisons of like with like; the rest says why there is none. */
export function CompareCard({ help }: { help: OfferHelp }) {
  const { offer, pay, isSameWork, againstPosting, againstSimilar, goal } = help;
  const what = offer.engagement === 'full_time' ? 'fixed pay' : 'the rate';
  return (
    <Card data-testid="compare-card">
      <CardHeader
        title="How it compares"
        actions={
          <Popover isIconOnly label="How this is compared">
            Only {what}, before tax, and only with the same kind of work.
            {againstSimilar && pay?.range
              ? ` Similar roles are ${pay.range.postingCount} postings at ${pay.range.companyCount} companies. A posting may state more than fixed pay.`
              : ''}{' '}
            Your minimum is never shown to a hiring team or used in a message.
          </Popover>
        }
      />
      <ul className={styles.compare}>
        <li>
          <span>This posting</span>
          <span>
            {againstPosting ? (
              <Mark {...RANGE[againstPosting]} />
            ) : (
              <small>
                {pay?.posted && !isSameWork
                  ? 'For another kind of work'
                  : pay?.posted
                    ? 'States pay another way'
                    : 'States no pay'}
              </small>
            )}
          </span>
        </li>
        <li>
          <span>Similar open roles</span>
          <span>
            {againstSimilar && pay?.range ? (
              <Mark {...RANGE[againstSimilar]} />
            ) : (
              <small>Not enough posted pay</small>
            )}
          </span>
        </li>
        <li data-testid="own-goal">
          <span>
            Your own minimum <small>(only you see this)</small>
          </span>
          <span>
            {goal ? (
              <Mark {...GOAL[goal]} />
            ) : offer.currency !== HOME_CURRENCY ? (
              <small>Yours is in rupees, so it is not compared</small>
            ) : offer.engagement === 'full_time' ? (
              <Link href="/preferences#pay">Set one</Link>
            ) : (
              <small>For full-time work only</small>
            )}
          </span>
        </li>
      </ul>
    </Card>
  );
}

/** What is given to the bar and the message in the browser. Never the minimum, nor their notes. */
export function askSetup(help: OfferHelp): AskSetup | null {
  const { offer, counter } = help;
  const offered = offer.engagement === 'full_time' ? offer.fixedYearly : offer.rate;
  if (offered === null) return null;
  return {
    offerId: offer.id,
    currency: offer.currency,
    asksFor: offer.engagement === 'full_time' ? 'year' : 'rate',
    ratePeriod: offer.ratePeriod,
    offered,
    offeredJoining: offer.joiningBonus,
    postedRange: help.postedRange,
    similarRange: help.similarRange,
    payFacts: help.payFacts,
    questions: help.questions,
    name: help.name,
    saved:
      counter && !counter.sentAt
        ? { body: counter.body, isAiDraft: counter.isAiDraft, key: counter.savedAt.getTime() }
        : null,
    sendsTo: help.sendsTo,
    pitchId: offer.pitchId,
    isMain: offer.source === 'outside' || offer.isPastDue || offer.isOnHold,
  };
}

/** The last message that went, under the one being written. */
export function SentCounter({ help }: { help: OfferHelp }) {
  const { counter, offer } = help;
  if (!counter?.sentAt) return null;
  return (
    <section className={styles.sent} data-testid="counter-sent">
      <h3>
        <Icon name="check" size="sm" />
        You sent this on {formatDay(counter.sentAt)}
      </h3>
      <p>{counter.body}</p>
      <Link href={`/messages/hiring/${offer.applicationId}`}>Open the thread</Link>
    </section>
  );
}
