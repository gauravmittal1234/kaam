import type { Metadata } from 'next';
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
  assistantStyles as styles,
  ConnectedApps,
  LevelsCard,
  RulesCard,
  SetupCard,
} from '@/modules/assistant/components';

export const metadata: Metadata = { title: 'Connect your AI' };
export const dynamic = 'force-dynamic';

/** Connect an AI assistant to Rolish, see what it did, and remove it. */
export default async function ConnectAiPage() {
  const user = await requirePageUser('candidate');
  const [connections, activity] = await Promise.all([
    listConnections(user.id),
    listActivity(user.id),
  ]);
  return (
    <div className={styles.page}>
      <div className={styles.column}>
        <SetupCard
          address={mcpResource()}
          isLocal={isOnThisComputer()}
          offMessage={getConfig().mcp.isEnabled ? null : SWITCHED_OFF}
          isConnected={connections.length > 0}
        />
        <ConnectedApps connections={connections} />
        <ActivityCard activity={activity} />
        <LevelsCard />
      </div>
      <div className={styles.column}>
        <RulesCard />
      </div>
    </div>
  );
}
