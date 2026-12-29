import { ButtonLink } from '@/components/ui';
import { PARTY_MAX_MEMBERS } from '../constants';
import styles from './party.module.css';

/** The way in, from the groups page. */
export function PartyCard({
  isQuiet,
}: {
  /** Something else is the main step on the page. */ isQuiet?: boolean;
}) {
  return (
    <section className={styles.card} data-testid="party-card">
      <div>
        <h2>Search together with friends</h2>
        <p>
          A private group of 2 to {PARTY_MAX_MEMBERS}. You see how many pitches each of you sent
          this week, and read each other’s pages.
        </p>
      </div>
      <ButtonLink href="/groups/party" variant={isQuiet ? 'outline' : 'primary'}>
        Start a friends group
      </ButtonLink>
    </section>
  );
}
