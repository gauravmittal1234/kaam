import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { fromIndiaClock } from '@/lib/india-time';
import { listAssistantDrafts } from '@/modules/assistant';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnApplications, threadsOf } from '@/modules/hiring';
import { listOwnInterviews } from '@/modules/interviews';
import { ProposedTime } from '@/modules/interviews/components';
import { proposedTime } from '@/modules/interviews/proposal';
import { getConversation, isEnded, listConversations, mailState } from '@/modules/outreach';
import { ConversationView, MessagesFrame } from '@/modules/outreach/components';
import { isPitchDraftingOn } from '@/modules/pitch';

export const dynamic = 'force-dynamic';

/** What nobody proposes a time to meet in. */
const NO_TIME_IN: string[] = ['rejected', 'not_now', 'auto_reply', 'bounce'];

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
  const [mail, assistantDrafts, conversations, applications, interviews] = await Promise.all([
    mailState(user.id),
    listAssistantDrafts(user.id, draft ? [draft] : []),
    listConversations(user.id),
    listOwnApplications(user.id),
    listOwnInterviews(user.id, { pitchId }),
  ]);
  const now = new Date();
  const proposals = Object.fromEntries(
    conversation.entries.flatMap((entry) => {
      if (entry.type !== 'reply' || isEnded(conversation.stage)) return [];
      const { reply } = entry;
      if (reply.isDeleted || NO_TIME_IN.includes(reply.category)) return [];
      const facts = proposedTime(reply.body, { receivedAt: reply.receivedAt, now });
      if (!facts) return [];
      const at = fromIndiaClock(facts.startsAt)?.getTime();
      const isKept = interviews.some((item) => item.startsAt?.getTime() === at);
      return [
        [reply.id, <ProposedTime key={reply.id} pitchId={pitchId} facts={facts} isKept={isKept} />],
      ];
    }),
  );
  const threads = threadsOf(applications);
  const logos = await getCompanyLogos([...conversations, ...threads].map((item) => item.companyId));
  return (
    <MessagesFrame
      conversations={conversations}
      threads={threads}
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
