import { Icon } from '@/components/ui';
import styles from './meet.module.css';

export interface Step {
  when: string;
  what: string;
  state: 'done' | 'now' | 'ahead';
}

/** What happens when, down a line: behind you, now, and still to come. */
export function Steps({ title, steps }: { title: string; steps: Step[] }) {
  return (
    <section className={styles.steps} aria-labelledby="steps">
      <h2 id="steps">{title}</h2>
      <ol>
        {steps.map((step) => (
          <li key={step.what} data-state={step.state}>
            <span aria-hidden="true">
              {step.state === 'done' ? <Icon name="check" size="sm" /> : null}
            </span>
            <div>
              <p>{step.when}</p>
              <p>{step.what}</p>
              {step.state === 'done' ? <span className="visually-hidden">Done</span> : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
