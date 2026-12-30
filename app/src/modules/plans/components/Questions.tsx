import { Icon } from '@/components/ui';
import { getConfig } from '@/lib/config';
import type { Audience } from '../plans';
import { questionsFor } from '../words';
import styles from './questions.module.css';

export function Questions({ audience }: { audience: Audience }) {
  return (
    <section className={styles.questions} aria-labelledby="plan-questions">
      <h2 id="plan-questions">Plain answers</h2>
      <div>
        {questionsFor(audience, getConfig().ownAiPitchesCount).map(({ asked, answer }, index) => (
          <details key={asked} open={index === 0}>
            <summary>
              {asked}
              <Icon name="down" size="sm" />
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
