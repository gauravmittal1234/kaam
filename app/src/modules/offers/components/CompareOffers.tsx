import Link from 'next/link';
import { ButtonLink, Card, CardHeader, CompanyMark } from '@/components/ui';
import { writeNearDay } from '@/lib/india-time';
import { formatRupees, shortRupees } from '@/lib/rupees';
import { shownName } from '@/lib/shown-name';
import type { CompanyLogos } from '@/modules/companies';
import { breakdownOf, type OwnOffer } from '../types';
import styles from './compare.module.css';

/** Which of them can stand side by side: open, and for a year of work. */
export const comparable = (offers: OwnOffer[]) =>
  offers.filter(
    (offer) => offer.status === 'open' && offer.engagement === 'full_time' && offer.fixedYearly,
  );

/** Open offers for a year of work, side by side. Two or more: with one there is nothing to compare. */
export function CompareOffers({
  offers,
  logos,
  title = 'Side by side',
}: {
  offers: OwnOffer[];
  logos?: CompanyLogos;
  title?: string;
}) {
  const open = comparable(offers);
  if (open.length < 2) return null;
  const totals = open.map((offer) => breakdownOf(offer).total?.amount ?? 0);
  const most = Math.max(...totals);
  const text = (amount: number | null) => (amount ? shortRupees(amount) : 'None');
  const rows: { name: string; cell: (offer: OwnOffer) => string }[] = [
    { name: 'Role', cell: (offer) => offer.roleTitle },
    { name: 'Fixed, a year', cell: (offer) => text(offer.fixedYearly) },
    { name: 'Fixed, a month', cell: (offer) => formatRupees((offer.fixedYearly ?? 0) / 12) },
    { name: 'Variable, not guaranteed', cell: (offer) => text(offer.variableYearly) },
    { name: 'Joining, once', cell: (offer) => text(offer.joiningBonus) },
    { name: 'ESOP', cell: (offer) => (offer.esopText ? 'Yes, not valued' : 'None') },
    {
      name: 'Start',
      cell: (offer) => (offer.startDate ? writeNearDay(offer.startDate) : 'Not given'),
    },
    {
      name: 'Answer by',
      cell: (offer) => (offer.answerBy ? writeNearDay(offer.answerBy) : 'Not given'),
    },
  ];
  return (
    <Card data-testid="compare-offers">
      <CardHeader title={title} />
      {/* A part that scrolls has to be reachable by keyboard. */}
      <div className={styles.wrap} role="region" aria-label="Your offers side by side" tabIndex={0}>
        <table className={styles.table}>
          <thead>
            <tr>
              <td />
              {open.map((offer, index) => (
                <th key={offer.id} scope="col">
                  <CompanyMark
                    name={offer.companyName}
                    size="sm"
                    logo={logos?.get(offer.companyId ?? 0)}
                  />
                  <Link href={`/offers/${offer.id}`}>{shownName(offer.companyName)}</Link>
                  <b>{shortRupees(totals[index] ?? 0)}</b>
                  <svg aria-hidden="true" width="100%" height="8">
                    <rect width="100%" height="8" rx="4" className={styles.track} />
                    <rect
                      width={`${Math.round(((totals[index] ?? 0) / most) * 100)}%`}
                      height="8"
                      rx="4"
                      className={styles.fill}
                    />
                  </svg>
                  <small>First year on paper</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <th scope="row">{row.name}</th>
                {open.map((offer) => (
                  <td key={offer.id}>{row.cell(offer)}</td>
                ))}
              </tr>
            ))}
            <tr>
              <td />
              {open.map((offer) => (
                <td key={offer.id}>
                  <ButtonLink href={`/offers/${offer.id}`} size="sm">
                    See it<span className="visually-hidden">: {shownName(offer.companyName)}</span>
                  </ButtonLink>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}
