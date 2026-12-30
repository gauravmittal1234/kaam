import Link from 'next/link';
import { Card, CompanyMark } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import phone from '@/components/ui/phone.module.css';
import type { Places } from '../known';
import type { CompanyLink } from '../links';
import { AddPerson } from './AddPerson';
import styles from './word.module.css';

export interface OpenSeat {
  companyName: string;
  logo: string | null;
  roleId: number;
  title: string;
  /** What ties the candidate to it by their own profile. */
  link: CompanyLink | null;
}

const PLACES_SHOWN = 4;

/**
 * Companies with an open job that fits and nobody known there yet. Each asks one question,
 * and the candidate's own employers and colleges help them think of an answer.
 */
export function WordBoard({
  seats,
  places,
  isSmall,
}: {
  seats: OpenSeat[];
  places: Places;
  /** Beside a list of people who are there already. */
  isSmall?: boolean;
}) {
  const companies = seats.map((seat) => seat.companyName);
  const own = [...places.work, ...places.college].slice(0, PLACES_SHOWN);
  return (
    <Card
      className={styles.board}
      data-edge
      data-small={isSmall || undefined}
      data-alone={seats.length === 0 || undefined}
      data-testid="word-board"
    >
      <div className={styles.ask}>
        <h2>{isSmall ? 'Know someone here?' : 'Who can put in a word for you?'}</h2>
        <p className={phone.wide}>
          {seats.length > 0
            ? 'Add one person you know where a job fits you. The job then has a note ready for them to pass on.'
            : 'Add people you know and where they work. When a job there fits you, a note for them to pass on is ready.'}
        </p>
        {/* Beside people who are there already, the head of the page has this press. */}
        {isSmall ? null : (
          <AddPerson places={places} companies={companies} variant="primary" size="md" />
        )}
        {own.length > 0 ? (
          <div className={`${styles.from} ${phone.wide}`}>
            <p>Think of someone from</p>
            <ul>
              {own.map((place) => (
                <li key={place}>
                  <AddPerson label={place} at={place} places={places} companies={companies} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {seats.length > 0 ? (
        <div className={styles.side}>
          <h3 className={phone.wide}>Jobs that fit you</h3>
          <ul className={styles.seats} aria-label="Companies with a job that fits you">
            {seats.map((seat) => (
              <li key={seat.roleId} data-testid="word-seat">
                <CompanyMark name={seat.companyName} logo={seat.logo} />
                <div>
                  <strong>{shownName(seat.companyName)}</strong>
                  <Link href={`/matches/${seat.roleId}`}>{seat.title}</Link>
                  {seat.link ? (
                    <span className={styles.tie}>
                      {seat.link.kind === 'worked' ? 'You worked here' : 'You studied here'}
                    </span>
                  ) : null}
                </div>
                <AddPerson
                  label="I know someone"
                  about={`at ${seat.companyName}`}
                  company={seat.companyName}
                  at={seat.link?.place}
                  places={places}
                  companies={companies}
                  isIconOnPhone
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
