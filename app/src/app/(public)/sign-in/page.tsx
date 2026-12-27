import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { Card, CardBody, CardHeader } from '@/components/ui';
import { getCurrentUser, homePathFor } from '@/lib/auth';
import { getCurrentStaff } from '@/lib/auth/staff-request';
import { getConfig } from '@/lib/config';
import { SignInForm } from './SignInForm';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage() {
  const user = await getCurrentUser();
  if (user) redirect(homePathFor(user.kind));
  if (await getCurrentStaff()) redirect('/staff');
  const config = getConfig();
  return (
    <>
      <TopBar appName={config.appName} homeHref="/sign-in" />
      <Shell narrow>
        <Card>
          <CardHeader
            level={1}
            title="Sign in"
            subtitle={
              config.invitedEmails
                ? `${config.appName} is private for now. Codes go only to invited email addresses.`
                : 'We email you a one-time code. There is no password.'
            }
          />
          <CardBody>
            <SignInForm showDevMailboxLink={config.devToolsEnabled} />
          </CardBody>
        </Card>
      </Shell>
    </>
  );
}
