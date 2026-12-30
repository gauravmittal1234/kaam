import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { ExampleRoom } from './ExampleRoom';
import styles from './room.module.css';

/** A room with one person in it: what to do on the left, what it becomes on the right. */
export function OnlyYou({
  title,
  action,
  children,
}: {
  title: string;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.pair} data-testid="only-you">
      <div>
        <h2>{title}</h2>
        <p className={phone.wide}>{children}</p>
        <div className={styles.act}>{action}</div>
      </div>
      <div className={`${styles.exampleIn} ${phone.wide}`}>
        <ExampleRoom />
      </div>
    </section>
  );
}

/** One person as the others in a group read them. */
export function AsOthersSee({ name, line }: { name: string; line: string }) {
  return (
    <div className={styles.as}>
      <Avatar name={name} />
      <p>
        <b>{name}</b>
        {line}
      </p>
    </div>
  );
}
