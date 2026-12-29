import type { Metadata } from 'next';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { Card } from '@/components/ui';
import { getConfig } from '@/lib/config';
import { RemoveForm } from '../InviteForm';
import styles from '../invite.module.css';

export const metadata: Metadata = {
  title: 'Remove my address',
  robots: { index: false, follow: false },
};

/** Always here, also while no requests are taken: whoever asked before can still take it back. */
export default function RemoveAddressPage() {
  return (
    <>
      <TopBar appName={getConfig().appName} homeHref="/" />
      <Shell>
        <div className={styles.one}>
          <header className={styles.head}>
            <h1>Remove my address</h1>
            <p>
              Asked for an invite and changed your mind? We send a link to the address, and pressing
              the button it opens deletes it.
            </p>
          </header>
          <Card className={styles.card}>
            <RemoveForm />
          </Card>
        </div>
      </Shell>
    </>
  );
}
