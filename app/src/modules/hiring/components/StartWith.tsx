import type { ReactNode } from 'react';
import { Badge, Card, Icon, type IconName } from '@/components/ui';
import styles from './start.module.css';

/**
 * A page with nothing on it yet: what it is for, the one thing to do, and beside it what it
 * looks like with something on it. The example is made up and says so.
 */
export function StartWith({
  title,
  text,
  action,
  points,
  exampleLabel,
  example,
  isWide,
  ...rest
}: {
  title: string;
  text: string;
  action: ReactNode;
  points: { icon: IconName; text: string }[];
  exampleLabel: string;
  /** Nothing in it can be pressed or reached with the keyboard. */
  example: ReactNode;
  /** The example needs the whole width and stands under the words. */
  isWide?: boolean;
  'data-testid'?: string;
}) {
  return (
    <Card {...rest} className={styles.start} data-wide={isWide || undefined}>
      <div className={styles.say}>
        <div>
          <h2>{title}</h2>
          <p>{text}</p>
          {action}
        </div>
        <ul>
          {points.map((point) => (
            <li key={point.text}>
              <Icon name={point.icon} size="sm" />
              {point.text}
            </li>
          ))}
        </ul>
      </div>
      <section className={styles.example} aria-label={exampleLabel}>
        <p>
          <Badge tone="indigo">Sample</Badge> {exampleLabel}
        </p>
        <div inert>{example}</div>
      </section>
    </Card>
  );
}
