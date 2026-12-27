import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/shell/TopBar';
import { getCurrentUser, homePathFor } from '@/lib/auth';
import { getCurrentStaff } from '@/lib/auth/staff-request';
import { getConfig } from '@/lib/config';
import { LivePitch } from './LivePitch';
import { SignInForm } from './SignInForm';
import styles from './SignIn.module.css';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage() {
  const user = await getCurrentUser();
  if (user) redirect(homePathFor(user.kind));
  if (await getCurrentStaff()) redirect('/staff');
  const config = getConfig();
  return (
    <div id="sign-in" className={styles.split}>
      <header className={styles.brand}>
        <Brand appName={config.appName} href="/sign-in" />
      </header>
      <main id="main" tabIndex={-1} className={styles.main}>
        <SignInForm
          heading={{
            title: 'Sign in or join',
            text: config.invitedEmails
              ? `${config.appName} is private for now. Codes go only to invited email addresses.`
              : 'We email you a one-time code. There is no password.',
          }}
          showDevMailboxLink={config.devToolsEnabled}
        />
      </main>
      <aside className={styles.panel} aria-label={`About ${config.appName}`}>
        <div className={styles.say}>
          <p className={styles.line}>Send one pitch, written for the job.</p>
          <p className={styles.under}>
            Find open roles that fit you, and write to each with facts from your own profile.
            Nothing goes out until you approve it.
          </p>
        </div>
        <LivePitch />
      </aside>
    </div>
  );
}
