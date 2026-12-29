import type { Metadata } from 'next';
import Link from 'next/link';
import { ForgetUnsaved } from '@/components/forms/unsaved';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { StatusPage } from '@/components/ui';
import { getConfig } from '@/lib/config';

export const metadata: Metadata = {
  title: 'Account deleted',
  robots: { index: false, follow: false },
};

/** Where someone lands after deleting their account. It knows nothing about who they were. */
export default function AccountDeletedPage() {
  const { appName } = getConfig();
  return (
    <>
      <TopBar appName={appName} homeHref="/" />
      <ForgetUnsaved />
      <Shell>
        <StatusPage
          title="Your account is deleted"
          art="nothing"
          tone="good"
          other={<Link href="/sign-in">Start again with a new account</Link>}
        >
          You are signed out, and your data is being erased. Our email says what is kept and for how
          long.
        </StatusPage>
      </Shell>
    </>
  );
}
