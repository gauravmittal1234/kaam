import type { ReactNode } from 'react';
import { Art, Badge, Card, Icon, type IconName } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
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
          {/* A phone shows what an app shows on an empty screen: a picture, a few words, one button. */}
          <div className={phone.phone}>
            <Art name="hiring" />
          </div>
          <h2>{title}</h2>
          <p className={phone.wide}>{text}</p>
          {action}
        </div>
        <ul className={phone.wide}>
          {points.map((point) => (
            <li key={point.text}>
              <Icon name={point.icon} size="sm" />
              {point.text}
            </li>
          ))}
        </ul>
      </div>
      <section className={`${styles.example} ${phone.wide}`} aria-label={exampleLabel}>
        <p>
          <Badge tone="indigo">Example</Badge>
        </p>
        <div inert>{example}</div>
      </section>
    </Card>
  );
}
