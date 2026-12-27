import type { Metadata } from 'next';
import {
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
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
  MonthStrip,
  OwnInterviewList,
  type DayMark,
} from '@/modules/interviews/components';
import { listOwnOffers } from '@/modules/offers';
import { AddOutsideOffer, CompareOffers, OwnOfferList } from '@/modules/offers/components';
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
  const earlier = interviews.filter((item) => !isAhead(item));
  const today = indiaDate(new Date());
  const isEmpty = offers.length + interviews.length === 0;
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
      <MonthStrip
        today={today}
        marks={isEmpty ? sampleMarks(today) : marksOf(ahead, offers, today, () => '#interviews')}
        isSample={isEmpty}
      />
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
      <div
        className={styles.cols}
        data-both={(offers.length > 0 && interviews.length > 0) || undefined}
      >
        {interviews.length > 0 ? (
          <Stack>
            {ahead.length > 0 ? (
              <Card data-testid="interviews-list" id="interviews">
                <CardHeader title="Interviews" />
                <OwnInterviewList interviews={ahead} withTitle canPrepare={isPrepOn()} />
              </Card>
            ) : null}
            {earlier.length > 0 ? (
              <Card>
                <CardHeader title="Past and cancelled interviews" />
                <OwnInterviewList interviews={earlier} withTitle />
              </Card>
            ) : null}
          </Stack>
        ) : null}
        {offers.length > 0 ? (
          <Stack>
            <Card data-testid="offers-list">
              <CardHeader title="Offers" />
              <OwnOfferList offers={offers} withTitle logos={logos} />
            </Card>
            <CompareOffers offers={offers} logos={logos} />
          </Stack>
        ) : null}
      </div>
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
