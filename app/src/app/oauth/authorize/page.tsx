import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SignInForm } from '@/app/(public)/sign-in/SignInForm';
import { Terms } from '@/app/(public)/sign-in/Terms';
import { MessagePage } from '@/components/forms/MessagePage';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { ButtonLink, Card, CardBody, Frame, PageHeader } from '@/components/ui';
import { getCurrentUser, homePathFor } from '@/lib/auth';
import { connectReturnTo } from '@/lib/auth/return-to';
import { getConfig } from '@/lib/config';
import { readRequest, SWITCHED_OFF } from '@/modules/assistant';
import { ConsentCard } from '@/modules/assistant/components';
import styles from './authorize.module.css';

export const metadata: Metadata = { title: 'Connect an app', robots: { index: false } };
export const dynamic = 'force-dynamic';

type Query = Record<string, string | string[] | undefined>;

/** The query as the app sent it, including a name given twice, which is refused later. */
function queryText(query: Query): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    for (const one of [value ?? []].flat()) params.append(name, one);
  }
  return params.toString();
}

/**
 * Where an app sends someone to connect it. Signing in happens here too, so the app's
 * request is not lost. Nothing is stored until the person presses Approve.
 */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Query> }) {
  const config = getConfig();
  const query = queryText(await searchParams);
  return (
    <>
      <TopBar appName={config.appName} homeHref="/" />
      <Shell>{await content(query)}</Shell>
    </>
  );
}

async function content(query: string): Promise<ReactNode> {
  const config = getConfig();
  if (!config.mcp.isEnabled)
    return (
      <MessagePage title="Switched off for now" icon="plug">
        {SWITCHED_OFF}
      </MessagePage>
    );
  const user = await getCurrentUser();
  if (!user) {
    const returnTo = connectReturnTo(`/oauth/authorize?${query}`);
    if (!returnTo) {
      return (
        <MessagePage title="Nothing to connect" icon="plug">
          Start from your assistant: it sends you here with its request.
        </MessagePage>
      );
    }
    return (
      <Frame kind="single">
        <PageHeader
          title="Sign in to connect your assistant"
          subtitle="We email you a one-time code. You see what the app asks for before anything is connected."
        />
        <Card>
          <CardBody className={styles.signIn}>
            <SignInForm
              showDevMailboxLink={config.devToolsEnabled}
              returnTo={returnTo}
              terms={<Terms />}
            />
          </CardBody>
        </Card>
      </Frame>
    );
  }
  if (user.kind !== 'candidate') {
    return (
      <MessagePage
        title="Only candidate accounts can connect an assistant"
        icon="lock"
        action={<ButtonLink href={homePathFor(user.kind)}>Go to your account</ButtonLink>}
      >
        You are signed in as {user.email}, a hiring account. Sign out, sign in with a candidate
        account, and connect again from your assistant.
      </MessagePage>
    );
  }
  const request = await readRequest(user.id, query);
  if (request.kind === 'refuse') {
    return (
      <MessagePage title="This app cannot be connected" icon="plug">
        {request.message}
      </MessagePage>
    );
  }
  if (request.kind === 'return') {
    return (
      <MessagePage
        title="This app cannot be connected"
        icon="plug"
        action={
          <a className={styles.back} href={request.redirectTo} rel="noreferrer">
            Go back to the app
          </a>
        }
      >
        It asked for something Rolish does not offer. Nothing was connected.
      </MessagePage>
    );
  }
  const { appName, isChecked, appSite, returnsTo, wantsDrafts } = request;
  return (
    <Frame kind="single">
      <ConsentCard
        query={query}
        appName={appName}
        isChecked={isChecked}
        appSite={appSite}
        returnsTo={returnsTo}
        wantsDrafts={wantsDrafts}
        person={user.displayName ? `${user.displayName} (${user.email})` : user.email}
      />
    </Frame>
  );
}
