import type { Metadata } from 'next';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { Card, CardBody, CardHeader } from '@/components/ui';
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
      <Shell narrow>
        <Card>
          <CardHeader level={1} title="Your account is deleted" />
          <CardBody>
            <p>
              You are signed out everywhere, and your data is being erased now. We have sent you an
              email that says what is kept and for how long.
            </p>
          </CardBody>
        </Card>
      </Shell>
    </>
  );
}
