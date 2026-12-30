import type { ReactNode } from 'react';
import { Avatar, Badge } from '@/components/ui';
import styles from './outreach.module.css';

export interface SendTo {
  name: string;
  email: string;
  isUnverified: boolean;
}

/** One line of who an email goes to and comes from. */
export const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

export const Someone = ({ who }: { who: SendTo }) => (
  <span className={styles.someone}>
    <Avatar name={who.name} size="sm" />
    <span>
      <b>{who.name}</b>
      <span>{who.email}</span>
    </span>
    {who.isUnverified ? <Badge tone="amber">Not verified</Badge> : null}
  </span>
);
