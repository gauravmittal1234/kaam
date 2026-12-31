import { Badge, Icon, Popover, type BadgeTone } from '@/components/ui';
import { ENGAGEMENT_LABEL, monthsText } from '@/lib/engagement';
import { writeDay } from '@/lib/india-time';
import { fullAmount, shortAmount } from '@/lib/rupees';
import {
  breakdownOf,
  NOT_A_CONTRACT,
  type BreakdownLine,
  type Offer,
  type OfferTerms,
} from '../types';
import own from './sheet.module.css';

const CERTAINTY: Record<BreakdownLine['certainty'], { text: string; tone: BadgeTone }> = {
  fixed: { text: 'Fixed', tone: 'green' },
  not_guaranteed: { text: 'Not guaranteed', tone: 'amber' },
  once: { text: 'Paid once', tone: 'neutral' },
  not_cash: { text: 'Not cash', tone: 'neutral' },
  while_working: { text: 'For work done', tone: 'neutral' },
};

/** The parts of the first year on one bar, in the proportions they have. */
function Shares({ lines, total }: { lines: BreakdownLine[]; total: number }) {
  const parts = lines.filter((line) => line.yearly !== null && line.yearly > 0);
  if (parts.length === 0 || total <= 0) return null;
  const widths = parts.map((line) => ((line.yearly ?? 0) / total) * 100);
  return (
    // Drawn with attributes, not styles: the security policy allows no inline style.
    <svg className={own.bar} viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
      {parts.map((line, index) => (
        <rect
          key={line.key}
          x={widths.slice(0, index).reduce((sum, width) => sum + width, 0)}
          y="0"
          width={Math.max((widths[index] ?? 0) - (index < parts.length - 1 ? 0.4 : 0), 0.4)}
          height="10"
          data-part={line.key}
        />
      ))}
    </svg>
  );
}

/** What the sheet needs of an offer: also what is still being typed. */
export type SheetOffer = OfferTerms & Pick<Offer, 'startDate' | 'answerBy' | 'note' | 'source'>;

/** The whole offer, split into what is fixed and what is not. */
export function OfferSheet({
  offer,
  side,
  withTotal = true,
}: {
  offer: SheetOffer;
  side: 'hiring' | 'candidate';
  /** Off where the page says the total itself: only its parts are drawn. */
  withTotal?: boolean;
}) {
  const { lines, total } = breakdownOf(offer);
  const noteLabel =
    offer.source === 'outside'
      ? 'Your notes'
      : side === 'hiring'
        ? 'Your note'
        : 'From the hiring team';
  return (
    <div data-testid="offer-sheet">
      {total ? (
        <div className={own.hero}>
          {withTotal ? (
            <>
              <p className={own.small}>{total.label}, before tax</p>
              <p className={own.amount} data-testid="offer-total">
                {shortAmount(total.amount, offer.currency)}
              </p>
            </>
          ) : (
            <h2 className={own.partsName}>What is in it</h2>
          )}
          <Shares lines={lines} total={total.amount} />
        </div>
      ) : null}
      <ul className={own.lines}>
        {lines.map((line) => (
          <li
            key={line.key}
            data-testid={`offer-${line.key}`}
            data-long={line.key === 'esop' || undefined}
          >
            <span className={own.name}>
              <i
                className={own.key}
                data-part={total && line.yearly ? line.key : undefined}
                aria-hidden="true"
              />
              {line.label}
              {side === 'candidate' ? (
                <Popover isIconOnly label={`About ${line.label.toLowerCase()}`}>
                  {line.meaning}
                </Popover>
              ) : null}
              <Badge tone={CERTAINTY[line.certainty].tone}>{CERTAINTY[line.certainty].text}</Badge>
            </span>
            <span className={own.figure}>
              {line.text}
              {line.monthly !== null && line.yearly !== null ? (
                <small>About {fullAmount(line.monthly, offer.currency)} a month</small>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <dl className={own.facts}>
        <div>
          <dt>Kind of work</dt>
          <dd>
            {ENGAGEMENT_LABEL[offer.engagement]}
            {offer.lengthMonths ? `, ${monthsText(offer.lengthMonths)}` : ''}
          </dd>
        </div>
        <div>
          <dt>Start</dt>
          <dd>{offer.startDate ? writeDay(offer.startDate) : 'Not given'}</dd>
        </div>
        <div>
          <dt>Answer by</dt>
          <dd>
            {offer.answerBy ? (
              <>
                {writeDay(offer.answerBy)}
                <span className="visually-hidden">, end of the day, India time</span>
              </>
            ) : (
              'Not given'
            )}
          </dd>
        </div>
      </dl>
      {offer.note ? (
        <figure className={own.note}>
          <figcaption>{noteLabel}</figcaption>
          <blockquote>{offer.note}</blockquote>
        </figure>
      ) : null}
      {offer.source === 'rolish' ? (
        <p className={own.contract}>
          <Icon name="info" size="sm" />
          {NOT_A_CONTRACT}
        </p>
      ) : null}
    </div>
  );
}
