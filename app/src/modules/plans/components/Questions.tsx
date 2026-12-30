import { Icon } from '@/components/ui';
import { getConfig } from '@/lib/config';
import type { Audience } from '../plans';
import { questionsFor, type Question } from '../words';
import styles from './questions.module.css';

/** The rest are behind one press. */
const FIRST = 4;

export function Questions({ audience }: { audience: Audience }) {
  const all = questionsFor(audience, getConfig().ownAiPitchesCount);
  return (
    <section className={styles.questions} aria-labelledby="plan-questions">
      <h2 id="plan-questions">Plain answers</h2>
      <div>
        <Answers of={all.slice(0, FIRST)} />
        <details className={styles.more}>
          <summary>
            {all.length - FIRST} more answers
            <Icon name="down" size="sm" />
          </summary>
          <Answers of={all.slice(FIRST)} />
        </details>
      </div>
    </section>
  );
}

function Answers({ of }: { of: Question[] }) {
  return of.map(({ asked, answer }) => (
    <details key={asked}>
      <summary>
        {asked}
        <Icon name="down" size="sm" />
      </summary>
      <p>{answer}</p>
    </details>
  ));
}
