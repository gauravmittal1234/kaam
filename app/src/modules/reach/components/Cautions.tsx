import { Icon } from '@/components/ui';
import { CAUTION_TEXT, type Caution } from '../caution-text';
import styles from './reach.module.css';

/** What in a posting is common in fake jobs, with the posting's own words. It stops nothing. */
export function Cautions({ cautions }: { cautions: Caution[] }) {
  if (cautions.length === 0) return null;
  return (
    <section className={styles.cautions} aria-label="Take care" data-testid="cautions">
      <h3>
        <Icon name="alert" size="sm" />
        Take care with this post
      </h3>
      <ul>
        {cautions.map((caution) => (
          <li key={`${caution.kind} ${caution.quote}`}>
            <b>{CAUTION_TEXT[caution.kind].title}</b>
            <q>{caution.quote}</q>
            <span>{CAUTION_TEXT[caution.kind].text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
