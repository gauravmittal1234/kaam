import { Card, CardHeader } from '@/components/ui';
import styles from './reach.module.css';

/** What happens, in order, beside a form that starts it. */
export function HowItGoes({ title, steps }: { title: string; steps: string[] }) {
  return (
    <Card>
      <CardHeader title={title} />
      <ol className={styles.how}>
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </Card>
  );
}
