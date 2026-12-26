import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { listAssistantDrafts } from '@/modules/assistant';
import { getConversation, mailState } from '@/modules/outreach';
import { ConversationView } from '@/modules/outreach/components';
import { isPitchDraftingOn } from '@/modules/pitch';

export const metadata: Metadata = { title: 'Messages' };
export const dynamic = 'force-dynamic';

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ pitchId: string }>;
}) {
  const user = await requirePageUser('candidate');
  const { pitchId: rawId } = await params;
  const pitchId = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  // Only the caller's own conversation is ever loaded. Anyone else's is the same as none.
  const conversation =
    pitchId && pitchId <= 2_147_483_647 ? await getConversation(user.id, pitchId) : null;
  if (!conversation) notFound();
  const { draft } = conversation;
  return (
    <ConversationView
      conversation={conversation}
      mail={await mailState(user.id)}
      canUseAi={isPitchDraftingOn()}
      assistantDrafts={await listAssistantDrafts(user.id, draft ? [draft] : [])}
    />
  );
}
