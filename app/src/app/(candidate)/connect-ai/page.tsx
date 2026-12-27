import type { Metadata } from 'next';
import { Frame, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import {
  isOnThisComputer,
  listActivity,
  listConnections,
  mcpResource,
  SWITCHED_OFF,
} from '@/modules/assistant';
import {
  ActivityCard,
  ConnectedApps,
  LevelsCard,
  RulesCard,
  SetupCard,
  TryCard,
} from '@/modules/assistant/components';

export const metadata: Metadata = { title: 'Connect your AI' };
export const dynamic = 'force-dynamic';

/** Connect an AI assistant to Rolish, see what it did, and disconnect it. */
export default async function ConnectAiPage() {
  const user = await requirePageUser('candidate');
  const [connections, activity] = await Promise.all([
    listConnections(user.id),
    listActivity(user.id),
  ]);
  const setup = (
    <SetupCard
      address={mcpResource()}
      isLocal={isOnThisComputer()}
      offMessage={getConfig().mcp.isEnabled ? null : SWITCHED_OFF}
      isConnected={connections.length > 0}
    />
  );
  const apps = <ConnectedApps connections={connections} />;
  return (
    <Stack>
      <PageHeader
        title="Connect your AI"
        subtitle="Ask your own assistant about your job hunt. It reads and drafts for you; it never sends."
      />
      <Frame
        kind="rail"
        right={
          <>
            <LevelsCard />
            <TryCard />
            <RulesCard />
          </>
        }
      >
        {/* Someone who has connected an app comes back for it; someone who has not needs the steps. */}
        {connections.length > 0 ? apps : setup}
        {connections.length > 0 ? setup : apps}
        {connections.length > 0 || activity.length > 0 ? (
          <ActivityCard activity={activity} />
        ) : null}
      </Frame>
    </Stack>
  );
}
