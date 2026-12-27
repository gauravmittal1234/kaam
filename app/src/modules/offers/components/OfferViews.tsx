import Link from 'next/link';
import { panelStyles as styles } from '@/components/forms';
import { JobCard } from '@/components/job-card';
import { Badge, Card, CardHeader, Icon, type BadgeTone } from '@/components/ui';
import { ENGAGEMENT_LABEL, monthsText, type Engagement } from '@/lib/engagement';
import { writeDay } from '@/lib/india-time';
import { formatRupees, shortRupees } from '@/lib/rupees';
import type { CompanyLogos } from '@/modules/companies';
import {
  breakdownOf,
  NOT_A_CONTRACT,
  type BreakdownLine,
  type Offer,
  type OwnOffer,
  type TeamOffer,
} from '../types';
import { OfferForm, WithdrawOffer } from './OfferForms';
import own from './offers.module.css';

const CERTAINTY: Record<BreakdownLine['certainty'], { text: string; tone: BadgeTone }> = {
  fixed: { text: 'Fixed', tone: 'green' },
  not_guaranteed: { text: 'Not guaranteed', tone: 'amber' },
  once: { text: 'Paid once', tone: 'neutral' },
  not_cash: { text: 'Not cash', tone: 'neutral' },
  while_working: { text: 'For work done', tone: 'neutral' },
};

function stateOf(offer: Offer, side: 'hiring' | 'candidate'): { text: string; tone: BadgeTone } {
  if (offer.source === 'outside') return { text: 'Added by you', tone: 'neutral' };
  if (offer.isPastDue) return { text: 'Answer-by date passed', tone: 'neutral' };
  switch (offer.status) {
    case 'open':
      return side === 'candidate'
        ? { text: 'Waiting for your answer', tone: 'amber' }
        : { text: 'Waiting for the candidate', tone: 'indigo' };
    case 'accepted':
      return { text: 'Accepted', tone: 'green' };
    case 'declined':
      return { text: 'Declined', tone: 'neutral' };
    case 'withdrawn':
      return { text: 'Withdrawn', tone: 'neutral' };
    case 'replaced':
      return { text: 'Replaced by newer terms', tone: 'neutral' };
  }
}

/** The main figure in a line: "₹48 lakh fixed a year", "₹2,50,000 a month for 3 months". */
export function offerLine(offer: Offer): string {
  if (offer.engagement === 'full_time') {
    return `${shortRupees(offer.fixedYearly ?? 0)} fixed a year`;
  }
  const rate = breakdownOf(offer).lines[0]?.text ?? '';
  return offer.lengthMonths ? `${rate}, ${monthsText(offer.lengthMonths)}` : rate;
}

function Facts({ offer, noteLabel }: { offer: Offer; noteLabel: string }) {
  return (
    <dl className={styles.facts}>
      <dt>Kind of work</dt>
      <dd>
        {ENGAGEMENT_LABEL[offer.engagement]}
        {offer.lengthMonths ? `, ${monthsText(offer.lengthMonths)}` : ''}
      </dd>
      <dt>Start date</dt>
      <dd>{offer.startDate ? writeDay(offer.startDate) : 'Not given'}</dd>
      <dt>Answer by</dt>
      <dd>{offer.answerBy ? `End of ${writeDay(offer.answerBy)}, India time` : 'Not given'}</dd>
      {offer.note ? (
        <>
          <dt>{noteLabel}</dt>
          <dd>{offer.note}</dd>
        </>
      ) : null}
    </dl>
  );
}

/** The parts of the first year on one bar, in the proportions they have. */
function Shares({ lines, total }: { lines: BreakdownLine[]; total: number }) {
  const parts = lines.filter((line) => line.yearly !== null && line.yearly > 0);
  if (parts.length < 2 || total <= 0) return null;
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

/** The whole offer, split into what is fixed and what is not. */
export function OfferSheet({ offer, side }: { offer: Offer; side: 'hiring' | 'candidate' }) {
  const { lines, total } = breakdownOf(offer);
  const hasBar = total !== null && lines.filter((line) => line.yearly).length > 1;
  return (
    <div data-testid="offer-sheet">
      {total ? (
        <div className={own.hero}>
          <p className={styles.small}>{total.label}, before tax</p>
          <p className={own.amount} data-testid="offer-total">
            {shortRupees(total.amount)}
          </p>
          <Shares lines={lines} total={total.amount} />
        </div>
      ) : null}
      <ul className={own.lines}>
        {lines.map((line) => (
          <li key={line.key} data-testid={`offer-${line.key}`}>
            <span className={own.name}>
              {hasBar ? (
                <i
                  className={own.key}
                  data-part={line.yearly ? line.key : undefined}
                  aria-hidden="true"
                />
              ) : null}
              {line.label}
              <Badge tone={CERTAINTY[line.certainty].tone}>{CERTAINTY[line.certainty].text}</Badge>
            </span>
            <span className={own.figure}>
              {line.text}
              {line.monthly !== null && line.yearly !== null ? (
                <small>About {formatRupees(line.monthly)} a month</small>
              ) : null}
            </span>
            {side === 'candidate' ? <span className={own.meaning}>{line.meaning}</span> : null}
          </li>
        ))}
      </ul>
      <div className={styles.section}>
        <Facts
          offer={offer}
          noteLabel={
            offer.source === 'outside'
              ? 'Your notes'
              : side === 'hiring'
                ? 'Your note'
                : 'From the hiring team'
          }
        />
        {offer.source === 'rolish' ? <p className={styles.small}>{NOT_A_CONTRACT}</p> : null}
      </div>
    </div>
  );
}

/** What the candidate should know about where the offer stands, when it is not simply open. */
export function OfferStateNotice({ offer, newerId }: { offer: OwnOffer; newerId: number | null }) {
  const unheard =
    offer.isTeamTold || offer.source === 'outside'
      ? ''
      : ' The hiring team may not know: our notice did not reach anyone there. Write to them yourself as well.';
  const text =
    offer.status === 'accepted'
      ? `You accepted this offer.${unheard} Nothing is signed yet: wait for the company’s letter or contract, and read it before you resign from anything.`
      : offer.status === 'declined'
        ? `You declined this offer.${unheard}`
        : offer.status === 'withdrawn'
          ? 'The hiring team withdrew this offer.'
          : offer.status === 'replaced'
            ? 'The hiring team replaced these terms with a newer offer.'
            : offer.isOnHold && offer.status === 'open'
              ? 'This offer is on hold while Rolish checks the company’s details. You can’t accept it for now. You can still decline it.'
              : offer.isPastDue && offer.source === 'rolish'
                ? 'The answer-by date has passed. Ask the hiring team to renew the offer if you still want it.'
                : null;
  if (!text) return null;
  return (
    <p className={styles.notice} role="status" data-testid="offer-state">
      <span>
        {text}
        {offer.status === 'replaced' && newerId ? (
          <>
            {' '}
            <Link href={`/offers/${newerId}`}>Read the newer offer</Link>
          </>
        ) : null}
      </span>
    </p>
  );
}

/** Offers as the candidate lists them. Each opens on its own page. */
export function OwnOfferList({
  offers,
  withTitle,
  logos,
}: {
  offers: OwnOffer[];
  withTitle: boolean;
  logos?: CompanyLogos;
}) {
  return offers.map((offer) => {
    const state =
      offer.isOnHold && offer.status === 'open'
        ? ({ text: 'On hold', tone: 'neutral' } as const)
        : stateOf(offer, 'candidate');
    const rest = `${ENGAGEMENT_LABEL[offer.engagement]}${
      offer.answerBy && offer.status === 'open' ? ` · Answer by ${writeDay(offer.answerBy)}` : ''
    }`;
    if (withTitle) {
      return (
        <JobCard
          key={offer.id}
          as="section"
          look="row"
          level={3}
          data-testid="own-offer"
          data-status={offer.status}
          company={offer.companyName}
          logo={logos?.get(offer.companyId ?? 0)}
          title={<Link href={`/offers/${offer.id}`}>{offer.roleTitle}</Link>}
          detail={`${offerLine(offer)} · ${rest}`}
          hasLongDetail
          status={<Badge tone={state.tone}>{state.text}</Badge>}
        />
      );
    }
    return (
      <section
        key={offer.id}
        className={own.row}
        data-testid="own-offer"
        data-status={offer.status}
      >
        <div className={own.rowWords}>
          <h3>
            <Link href={`/offers/${offer.id}`}>{offerLine(offer)}</Link>
          </h3>
          <p className={styles.small}>{rest}</p>
        </div>
        <Badge tone={state.tone}>{state.text}</Badge>
        <Icon name="next" size="sm" />
      </section>
    );
  });
}

/** Offers of one application, on its page. */
export function TeamOffersCard({
  applicationId,
  offers,
  isClosed,
  startWith,
}: {
  applicationId: number;
  offers: TeamOffer[];
  isClosed: boolean;
  startWith?: Engagement;
}) {
  const live = offers.find((offer) => offer.status === 'open' || offer.status === 'accepted');
  const earlier = offers.filter((offer) => offer !== live);
  return (
    <Card data-testid="offers-card">
      <CardHeader
        title="Offer"
        subtitle="What you will offer, in figures. The candidate can ask, accept or decline."
      />
      {live ? (
        <>
          <div className={styles.section}>
            <div className={styles.between}>
              <Badge tone={stateOf(live, 'hiring').tone}>{stateOf(live, 'hiring').text}</Badge>
              {live.madeBy ? <span className={styles.small}>Made by {live.madeBy}</span> : null}
            </div>
            {live.status === 'accepted' ? (
              <p className={styles.typed}>Nothing is signed yet. Send your letter or contract.</p>
            ) : null}
          </div>
          <OfferSheet offer={live} side="hiring" />
        </>
      ) : null}
      {live?.status === 'accepted' || isClosed ? null : (
        <div className={styles.section}>
          <div className={styles.row}>
            <OfferForm
              applicationId={applicationId}
              current={live}
              startWith={startWith}
              key={live?.id ?? 0}
            />
            {live ? <WithdrawOffer offerId={live.id} /> : null}
          </div>
        </div>
      )}
      {earlier.length > 0 ? (
        <div className={styles.section}>
          <h3>Earlier offers</h3>
          {earlier.map((offer) => (
            <p key={offer.id} className={styles.small}>
              {offerLine(offer)} · {stateOf(offer, 'hiring').text}
            </p>
          ))}
        </div>
      ) : null}
    </Card>
  );
}
