import { indiaDate, writeDay, writeMoment, writeTime } from '@/lib/india-time';
import { shownName } from '@/lib/shown-name';
import type { OwnInterview } from '@/modules/interviews';
import type { DayMark } from '@/modules/interviews/components';
import type { OwnOffer } from '@/modules/offers';

/** What is on a calendar: booked interviews, times to choose from, and answer-by dates. */
export function marksOf(
  interviews: OwnInterview[],
  offers: OwnOffer[],
  today: string,
  /** Where an interview opens. */
  hrefOf: (interview: OwnInterview) => string,
): DayMark[] {
  const at = (item: OwnInterview, startsAt: Date, kind: 'booked' | 'offered'): DayMark => ({
    key: `${item.id}-${startsAt.getTime()}`,
    day: indiaDate(startsAt),
    kind,
    short: writeTime(startsAt),
    name: shownName(item.companyName),
    text: `${kind === 'booked' ? 'Interview' : 'A time to choose'} with ${shownName(item.companyName)}, ${writeMoment(startsAt)}`,
    href: hrefOf(item),
  });
  return [
    ...interviews.flatMap((item) =>
      item.startsAt
        ? [at(item, item.startsAt, 'booked')]
        : item.slots
            .filter((slot) => !slot.isPast)
            .map((slot) => at(item, slot.startsAt, 'offered')),
    ),
    ...offers.flatMap((offer) =>
      offer.status === 'open' && offer.answerBy && offer.answerBy >= today
        ? [
            {
              key: `offer-${offer.id}`,
              day: offer.answerBy,
              kind: 'answer' as const,
              short: 'Answer',
              name: shownName(offer.companyName),
              text: `Answer the offer from ${shownName(offer.companyName)} by ${writeDay(offer.answerBy)}`,
              href: `/offers/${offer.id}`,
            },
          ]
        : [],
    ),
  ];
}
