import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { listAssistantDrafts } from '@/modules/assistant';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnApplications, threadsOf } from '@/modules/hiring';
import { listOwnInterviews } from '@/modules/interviews';
import { getConversation, listConversations, mailState } from '@/modules/outreach';
import { listOwnInvitations } from '@/modules/people';
import { ConversationView, MessagesFrame } from '@/modules/outreach/components';
import { isPitchDraftingOn } from '@/modules/pitch';
import { proposedTimes } from '../../proposed-times';

export const dynamic = 'force-dynamic';

/** Only the caller's own is ever loaded. Anyone else's is the same as none. */
const loadOwn = cache(async (rawId: string) => {
  const user = await requirePageUser('candidate');
  const id = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  return id && id <= 2_147_483_647 ? getConversation(user.id, id) : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ pitchId: string }>;
}): Promise<Metadata> {
  const own = await loadOwn((await params).pitchId);
  return { title: own ? 'Messages' : 'Conversation not found' };
}

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ pitchId: string }>;
}) {
  const user = await requirePageUser('candidate');
  const conversation = await loadOwn((await params).pitchId);
  if (!conversation) notFound();
  const { draft, pitchId } = conversation;
  const [mail, assistantDrafts, conversations, applications, invitations, interviews] =
    await Promise.all([
      mailState(user.id),
      listAssistantDrafts(user.id, draft ? [draft] : []),
      listConversations(user.id),
      listOwnApplications(user.id),
      listOwnInvitations(user.id),
      listOwnInterviews(user.id, { pitchId }),
    ]);
  const now = new Date();
  const proposals = Object.fromEntries(
    proposedTimes(conversation, interviews, now).map(({ replyId, line }) => [replyId, line]),
  );
  const threads = threadsOf(applications);
  const logos = await getCompanyLogos(
    [...conversations, ...threads, ...invitations].map((item) => item.companyId),
  );
  return (
    <MessagesFrame
      conversations={conversations}
      threads={threads}
      invitations={invitations}
      current={`/messages/${conversation.pitchId}`}
      logos={logos}
    >
      <ConversationView
        conversation={conversation}
        logo={logos.get(conversation.companyId)}
        mail={mail}
        isDevMailbox={getConfig().adapters.mail === 'dev'}
        proposals={proposals}
        canUseAi={isPitchDraftingOn()}
        assistantDrafts={assistantDrafts}
      />
    </MessagesFrame>
  );
}
