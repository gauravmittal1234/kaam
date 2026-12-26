import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SignInForm } from '@/app/(public)/sign-in/SignInForm';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { ButtonLink, Card, CardBody, CardHeader } from '@/components/ui';
import { getCurrentUser, homePathFor } from '@/lib/auth';
import { connectReturnTo } from '@/lib/auth/return-to';
import { getConfig } from '@/lib/config';
import { readRequest, SWITCHED_OFF } from '@/modules/assistant';
import { ConsentCard } from '@/modules/assistant/components';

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

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader level={1} title={title} />
      <CardBody>{children}</CardBody>
    </Card>
  );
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
      <Shell narrow>{await content(query)}</Shell>
    </>
  );
}

async function content(query: string): Promise<ReactNode> {
  const config = getConfig();
  if (!config.mcp.isEnabled) return <Message title="Switched off for now">{SWITCHED_OFF}</Message>;
  const user = await getCurrentUser();
  if (!user) {
    const returnTo = connectReturnTo(`/oauth/authorize?${query}`);
    if (!returnTo) {
      return (
        <Message title="Nothing to connect">
          Start from your assistant: it sends you here with its request.
        </Message>
      );
    }
    return (
      <Card>
        <CardHeader
          level={1}
          title="Sign in to connect your assistant"
          subtitle="We email you a one-time code. You see what the app asks for before anything is connected."
        />
        <CardBody>
          <SignInForm showDevMailboxLink={config.devToolsEnabled} returnTo={returnTo} />
        </CardBody>
      </Card>
    );
  }
  if (user.kind !== 'candidate') {
    return (
      <Message title="Only candidate accounts can connect an assistant">
        <p>
          You are signed in as {user.email}, a hiring account. Sign out, sign in with a candidate
          account, and connect again from your assistant.
        </p>
        <p>
          <ButtonLink href={homePathFor(user.kind)} variant="quiet">
            Go to your account
          </ButtonLink>
        </p>
      </Message>
    );
  }
  const request = await readRequest(user.id, query);
  if (request.kind === 'refuse') {
    return <Message title="This app cannot be connected">{request.message}</Message>;
  }
  if (request.kind === 'return') {
    return (
      <Message title="This app cannot be connected">
        <p>It asked for something Rolish does not offer. Nothing was connected.</p>
        <p>
          <a href={request.redirectTo} rel="noreferrer">
            Go back to the app
          </a>
        </p>
      </Message>
    );
  }
  const { appName, isChecked, appSite, returnsTo, wantsDrafts } = request;
  return (
    <ConsentCard
      query={query}
      appName={appName}
      isChecked={isChecked}
      appSite={appSite}
      returnsTo={returnsTo}
      wantsDrafts={wantsDrafts}
      person={user.displayName ? `${user.displayName} (${user.email})` : user.email}
    />
  );
}
