import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { listAssistantDrafts } from '@/modules/assistant';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnApplications } from '@/modules/hiring';
import { getConversation, listConversations, mailState } from '@/modules/outreach';
import { ConversationAbout, ConversationView, MessagesFrame } from '@/modules/outreach/components';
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
  const [mail, assistantDrafts, conversations, applications] = await Promise.all([
    mailState(user.id),
    listAssistantDrafts(user.id, draft ? [draft] : []),
    listConversations(user.id),
    listOwnApplications(user.id),
  ]);
  const threads = applications.filter((item) => item.messageCount > 0);
  const logos = await getCompanyLogos([...conversations, ...threads].map((item) => item.companyId));
  return (
    <MessagesFrame
      conversations={conversations}
      threads={threads}
      current={`/messages/${conversation.pitchId}`}
      logos={logos}
      aside={
        <ConversationAbout conversation={conversation} logo={logos.get(conversation.companyId)} />
      }
    >
      <ConversationView
        conversation={conversation}
        logo={logos.get(conversation.companyId)}
        mail={mail}
        canUseAi={isPitchDraftingOn()}
        assistantDrafts={assistantDrafts}
      />
    </MessagesFrame>
  );
}
