'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon, Segmented, type IconName } from '@/components/ui';
import styles from './account.module.css';

export type Reader = 'you' | 'sent' | 'company' | 'members' | 'anyone';

/** One kind of thing Rolish holds about a person. */
export interface Held {
  icon: IconName;
  title: string;
  /** "3 sent, 1 draft". Null: nothing yet. Empty: not counted here. */
  count: string | null;
  reads: Reader;
  href: string;
}

const READERS: Record<Reader, string> = {
  you: 'Only you',
  sent: 'Companies you send it to',
  company: 'You and that company',
  members: 'Members of that group',
  anyone: 'Anyone with your page’s link',
};

/** What Rolish holds, by who else can read it. Each row opens the place to change it. */
export function Holds({ held }: { held: Held[] }) {
  const [lens, setLens] = useState<'all' | 'you' | 'others'>('all');
  const shown = held.filter((one) => lens === 'all' || (lens === 'you') === (one.reads === 'you'));
  const none = shown.filter((one) => one.count === null);
  return (
    <>
      <Segmented
        label="Who can read it"
        options={[
          { value: 'all', label: 'Everything' },
          { value: 'you', label: 'Only you see' },
          { value: 'others', label: 'Others can see' },
        ]}
        current={lens}
        onChange={setLens}
      />
      <ul className={styles.holds} data-testid="holds">
        {shown
          .filter((one) => one.count !== null)
          .map((one) => (
            <li key={one.title}>
              <Icon name={one.icon} />
              <Link href={one.href}>{one.title}</Link>
              <span className={styles.count}>{one.count}</span>
              <span className={styles.reads} data-you={one.reads === 'you' || undefined}>
                {one.reads === 'you' ? (
                  <Icon name="lock" size="sm" />
                ) : (
                  <Icon name="eye" size="sm" />
                )}
                {READERS[one.reads]}
              </span>
              <Icon name="next" size="sm" />
            </li>
          ))}
        {none.length > 0 ? (
          <li className={styles.none}>
            <span>Nothing yet</span>
            <p>
              {none.map((one) => (
                <Link key={one.title} href={one.href}>
                  {one.title}
                </Link>
              ))}
            </p>
          </li>
        ) : null}
      </ul>
    </>
  );
}
