import { Avatar, ButtonLink, Icon } from '@/components/ui';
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
        <h2>Search with a few friends</h2>
        <p>
          A search party is a private group of 2 to {PARTY_MAX_MEMBERS}. See how many pitches each
          of you sent this week, and read each other’s pages.
        </p>
      </div>
      <ButtonLink href="/groups/party" variant={isQuiet ? 'outline' : 'primary'}>
        Start a search party
      </ButtonLink>
    </section>
  );
}

/** What a party looks like once friends are in it. The people are made up; the words say so. */
export function PartySketch() {
  return (
    <figure className={styles.sketch}>
      <div aria-hidden="true">
        {[
          { name: 'You', sent: 4 },
          { name: 'Friend One', sent: 3 },
          { name: 'Friend Two', sent: null },
        ].map(({ name, sent }) => (
          <p key={name}>
            <Avatar name={name} size="sm" />
            <span>{name}</span>
            {sent === null ? <small>Not shown</small> : <b>{sent}</b>}
          </p>
        ))}
        <p>
          <Icon name="eye" size="sm" />
          <span>Friend One asks you to read a page</span>
        </p>
      </div>
      <figcaption>An example, with made-up people</figcaption>
    </figure>
  );
}
