import type { ReactNode } from 'react';
import { Card, CardBody, Frame, Icon, PageHeader, type IconName } from '@/components/ui';
import styles from './message.module.css';

/** A page that says one thing: what happened, and what to do now if there is anything. */
export function MessagePage({
  title,
  icon = 'info',
  tone = 'plain',
  action,
  children,
}: {
  title: string;
  icon?: IconName;
  /** `good` when something the person asked for is done. */
  tone?: 'plain' | 'good';
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Frame kind="single">
      <PageHeader title={title} />
      <Card>
        <CardBody className={styles.said}>
          <span className={styles.icon} data-tone={tone}>
            <Icon name={icon} />
          </span>
          <div className={styles.words}>
            <div>{children}</div>
            {action ? <div>{action}</div> : null}
          </div>
        </CardBody>
      </Card>
    </Frame>
  );
}
