'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { closeUpgradeBarAction } from '@/app/actions/plans';
import { ButtonLink, Icon } from '@/components/ui';
import styles from './UpgradeBar.module.css';

/** The pages about plans say all of this themselves. */
const isAboutPlans = (pathname: string) => /^(\/hiring)?\/plans(\/|$)/.test(pathname);

/**
 * One quiet line when a free plan runs out, and not before. Closed, it stays away two weeks. It stands over the
 * top bar; on a phone, where the title of the page is in that bar, right under it. So it is put
 * on the page twice, and one of the two is shown.
 */
export function UpgradeBar({
  href,
  adds,
  news,
  place,
}: {
  href: string;
  adds: string;
  news: string;
  place: 'over' | 'under';
}) {
  const pathname = usePathname();
  const [isClosed, setClosed] = useState(false);
  if (isClosed || isAboutPlans(pathname)) return null;
  return (
    <aside className={styles.bar} data-upgrade-bar={place} aria-label="Your plan">
      <div className={styles.in}>
        <p>
          <b>{news}</b> <span className={styles.adds}>A pass adds {adds}.</span>
        </p>
        <ButtonLink href={href} size="sm" className={styles.see}>
          See plans
        </ButtonLink>
      </div>
      <form
        action={closeUpgradeBarAction}
        // Gone at the press; the server is told behind it.
        onSubmit={() => setTimeout(() => setClosed(true))}
      >
        <button type="submit" className={styles.close} aria-label="Close this for two weeks">
          <Icon name="x" size="sm" />
        </button>
      </form>
    </aside>
  );
}

/** Beside the person's menu, on every screen but the one it leads to. */
export function UpgradeButton({ href }: { href: string }) {
  if (usePathname() === href) return null;
  return (
    <Link href={href} className={styles.upgrade} data-testid="upgrade">
      <Icon name="spark" size="sm" />
      Upgrade
    </Link>
  );
}
