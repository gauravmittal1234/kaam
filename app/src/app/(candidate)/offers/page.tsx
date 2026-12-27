import type { Metadata } from 'next';
import {
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  Icon,
  PageHeader,
  Popover,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaDate } from '@/lib/india-time';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnInterviews, type OwnInterview } from '@/modules/interviews';
import {
  AddOutsideInterview,
  FromTheStart,
  MonthStrip,
  OwnInterviewList,
  SHOWN_DAYS,
  WhileWaiting,
  type DayMark,
} from '@/modules/interviews/components';
import { listOwnOffers } from '@/modules/offers';
import {
  AddOutsideOffer,
  comparable,
  CompareOffers,
  OwnOfferList,
} from '@/modules/offers/components';
import { isPrepOn } from '@/modules/prep';
import { marksOf } from './marks';
import styles from './offers.module.css';

export const metadata: Metadata = { title: 'Interviews and offers' };
export const dynamic = 'force-dynamic';

export default async function OffersPage() {
  const user = await requirePageUser('candidate');
  // Only the caller's own are ever read.
  const [offers, interviews] = await Promise.all([
    listOwnOffers(user.id),
    listOwnInterviews(user.id),
  ]);
  const logos = await getCompanyLogos(offers.map((offer) => offer.companyId));
  const isAhead = (item: OwnInterview) => item.status !== 'cancelled' && !item.hasStarted;
  const ahead = interviews.filter(isAhead);
  const now = new Date();
  const today = indiaDate(now);
  const isEmpty = offers.length + interviews.length === 0;
  const canPrepare = isPrepOn();
  const isAsked = (item: OwnInterview) =>
    isAhead(item) &&
    item.status === 'proposed' &&
    !item.isOnHold &&
    item.slots.some((slot) => !slot.isPast);
  const toAnswer = offers.filter(
    (offer) => offer.status === 'open' && !offer.isPastDue && !offer.isOnHold,
  );
  // Under the calendar is only what asks for an answer. What is booked opens from its day, and
  // what is on no day is folded away under it.
  const end = indiaDate(new Date(now.getTime() + (SHOWN_DAYS - 1) * 86_400_000));
  const isOnDay = (item: OwnInterview) =>
    isAhead(item) && item.startsAt !== null && indiaDate(item.startsAt) <= end;
  const others = interviews.filter((item) => !isAsked(item) && !isOnDay(item));
  // Side by side says all the list would, so an offer is never on the page twice.
  const isAllCompared = toAnswer.length > 1 && comparable(toAnswer).length === toAnswer.length;
  const otherOffers = offers.filter((offer) => !toAnswer.includes(offer));
  const restCount = others.length + otherOffers.length;
  const next = ahead
    .filter((item) => item.status === 'booked' && isOnDay(item))
    .sort((a, b) => Number(a.startsAt) - Number(b.startsAt))[0];
  const isAnswered = toAnswer.length === 0 && !interviews.some(isAsked);
  const marks = marksOf(ahead, offers, today, () => '#interviews').map((mark) => {
    const item = ahead.find((each) => mark.key.startsWith(`${each.id}-`));
    return !item || isAsked(item)
      ? mark
      : {
          ...mark,
          opens: {
            title: `Interview with ${item.companyName}`,
            content: (
              <div className={styles.opened}>
                <OwnInterviewList
                  interviews={[item]}
                  others={ahead}
                  withTitle
                  canPrepare={canPrepare}
                />
              </div>
            ),
          },
        };
  });
  return (
    <Stack>
      <PageHeader
        back={{ href: '/tracker', label: 'Applications' }}
        title="Interviews and offers"
        actions={
          <>
            <AddOutsideInterview />
            <AddOutsideOffer />
            <Popover isIconOnly label="About what you add">
              Add what was arranged by email or phone, to keep it all in one place. Only you see it.
              All times are India time.
            </Popover>
          </>
        }
      />
      <MonthStrip today={today} marks={isEmpty ? sampleMarks(today) : marks} isSample={isEmpty} />
      {isEmpty ? (
        <Card>
          <EmptyState
            art="offer"
            title="Nothing booked or offered yet"
            icon="calendar"
            action={
              <ButtonLink href="/tracker" variant="primary">
                See your applications
              </ButtonLink>
            }
          >
            Times to choose, booked interviews and answer-by dates land on this calendar.
          </EmptyState>
        </Card>
      ) : null}
      <FromTheStart isShown={isAnswered && next !== undefined}>
        <Card data-testid="next-interview">
          <CardHeader title="Next interview" />
          <OwnInterviewList
            interviews={next ? [next] : []}
            others={ahead}
            withTitle
            canPrepare={canPrepare}
          />
        </Card>
      </FromTheStart>
      <div className={styles.cols}>
        <Card data-testid="interviews-list" id="interviews" className={styles.asked}>
          <CardHeader title="Choose a time" />
          {ahead.map((item) => (
            <WhileWaiting key={item.id} isWaiting={isAsked(item)}>
              <OwnInterviewList interviews={[item]} others={ahead} withTitle />
            </WhileWaiting>
          ))}
        </Card>
        {toAnswer.length > 0 ? (
          <Stack>
            {isAllCompared ? null : (
              <Card data-testid="offers-list">
                <CardHeader
                  title={toAnswer.length === 1 ? 'Offer to answer' : 'Offers to answer'}
                />
                <OwnOfferList offers={toAnswer} withTitle logos={logos} />
              </Card>
            )}
            <CompareOffers
              offers={offers}
              logos={logos}
              title={isAllCompared ? 'Offers to answer' : undefined}
            />
          </Stack>
        ) : null}
      </div>
      {restCount > 0 ? (
        <Card>
          <details className={styles.rest} data-testid="not-on-calendar">
            <summary>
              Not on the calendar <span>{restCount.toLocaleString('en-IN')}</span>
              <Icon name="down" size="sm" />
            </summary>
            <OwnInterviewList interviews={others} others={ahead} withTitle />
            <OwnOfferList offers={otherOffers} withTitle logos={logos} />
          </details>
        </Card>
      ) : null}
    </Stack>
  );
}

/** What a busy fortnight looks like. Marked as an example, and linked to nothing. */
function sampleMarks(today: string): DayMark[] {
  const day = (count: number) =>
    indiaDate(new Date(Date.parse(`${today}T06:00:00Z`) + count * 86_400_000));
  const mark = (count: number, kind: DayMark['kind'], short: string): DayMark => ({
    key: kind,
    day: day(count),
    kind,
    short,
    name: 'A company',
    text: '',
    href: '',
  });
  return [
    mark(1, 'offered', '10:30 am'),
    mark(3, 'booked', '4:00 pm'),
    mark(6, 'answer', 'Answer'),
  ];
}
