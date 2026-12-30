import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { SettingsFrame } from '@/modules/accounts/components';
import {
  isOnThisComputer,
  listActivity,
  listConnections,
  mcpResource,
  SWITCHED_OFF,
} from '@/modules/assistant';
import { ActivityCard, ConnectedApps, LevelsCard, SetupCard } from '@/modules/assistant/components';
import { Card, CardBody } from '@/components/ui';
import { getWriterChoice, isPitchDraftingOn, ownAiNote } from '@/modules/pitch';
import { WriterSetting } from '@/modules/pitch/components';
import { getAllowance } from '@/modules/plans';

export const metadata: Metadata = { title: 'Connect your AI' };
export const dynamic = 'force-dynamic';

/** Connect an AI assistant to Rolish, see what it did, and disconnect it. */
export default async function ConnectAiPage() {
  const user = await requirePageUser('candidate');
  const [connections, activity, writer, allowance] = await Promise.all([
    listConnections(user.id),
    listActivity(user.id),
    getWriterChoice(user.id),
    getAllowance({ userId: user.id }, 'pitch'),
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
  const hasApps = connections.length > 0;
  return (
    <SettingsFrame
      current="/connect-ai"
      title="Connect your AI"
      subtitle="Ask your own assistant about your job hunt. It reads and drafts; it never sends."
    >
      {apps}
      <Card>
        <CardBody>
          <WriterSetting
            chosen={writer}
            rolishOff={isPitchDraftingOn() ? null : 'Switched off right now.'}
            ownNote={ownAiNote(allowance)}
          />
        </CardBody>
      </Card>
      {/* Someone who has connected an app comes back to see what it did. */}
      {hasApps || activity.length > 0 ? <ActivityCard activity={activity} /> : null}
      {setup}
      <LevelsCard />
    </SettingsFrame>
  );
}
