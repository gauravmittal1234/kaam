import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, PageHeader, TabRow, type IconName } from '@/components/ui';
import styles from './settings.module.css';

const PAGES: { href: string; label: string; icon: IconName }[] = [
  { href: '/preferences', label: 'Preferences', icon: 'sliders' },
  { href: '/connect-ai', label: 'Connect your AI', icon: 'plug' },
  { href: '/account', label: 'Account', icon: 'user' },
];

export interface SettingsSection {
  /** "#pay" */
  href: string;
  label: string;
}

/** A candidate's settings: every page of them at the side, and the one they are on. */
export function SettingsFrame({
  current,
  title,
  subtitle,
  sections = [],
  aside,
  children,
}: {
  current: '/preferences' | '/connect-ai' | '/account';
  title: string;
  subtitle?: string;
  /** The parts of the current page, to jump to. */
  sections?: SettingsSection[];
  /** Under the list of pages: what the settings add up to. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.settings}>
      <PageHeader title={title} subtitle={subtitle} />
      <div className={styles.frame}>
        <div className={styles.side}>
          <TabRow label="Settings" current={current} className={styles.pages}>
            {PAGES.map((page) => {
              const isCurrent = page.href === current;
              return (
                <div key={page.href} className={styles.page}>
                  <Link href={page.href} aria-current={isCurrent ? 'page' : undefined}>
                    <Icon name={page.icon} size="sm" />
                    {page.label}
                  </Link>
                  {isCurrent && sections.length > 0 ? (
                    <ul>
                      {sections.map((section) => (
                        <li key={section.href}>
                          <a href={section.href}>{section.label}</a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </TabRow>
          {aside}
        </div>
        <div className={styles.main}>{children}</div>
      </div>
    </div>
  );
}
