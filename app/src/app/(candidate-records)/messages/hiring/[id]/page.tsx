import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { formerlyText, getOwnThread, listOwnApplications, threadsOf } from '@/modules/hiring';
import { OwnThreadView } from '@/modules/hiring/components';
import { listConversations } from '@/modules/outreach';
import { MessagesFrame } from '@/modules/outreach/components';
import { listOwnInvitations } from '@/modules/people';

export const dynamic = 'force-dynamic';

const idOf = (raw: string): number | null => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? id : null;
};

/** Only the caller's own application is ever loaded. Anyone else's is the same as none. */
const loadOwn = cache(async (rawId: string, rawBefore: string) => {
  const user = await requirePageUser('candidate');
  const applicationId = idOf(rawId);
  return applicationId
    ? getOwnThread(user.id, applicationId, { messagesBefore: idOf(rawBefore) ?? undefined })
    : null;
});

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ messagesBefore?: string | string[] }>;
}

const loadFrom = async ({ params, searchParams }: Props) =>
  loadOwn((await params).id, String((await searchParams).messagesBefore));

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await loadFrom(props)) ? 'Messages' : 'Conversation not found' };
}

export default async function HiringThreadPage(props: Props) {
  const user = await requirePageUser('candidate');
  const thread = await loadFrom(props);
  if (!thread) notFound();
  const [conversations, applications, invitations] = await Promise.all([
    listConversations(user.id),
    listOwnApplications(user.id),
    listOwnInvitations(user.id),
  ]);
  const threads = threadsOf(applications, thread.applicationId);
  const logos = await getCompanyLogos(
    [...conversations, ...threads, ...invitations].map((item) => item.companyId),
  );
  const own = applications.find((item) => item.applicationId === thread.applicationId);
  const logo = own ? logos.get(own.companyId) : undefined;
  const formerly = own ? await formerlyText(own.companyId) : '';
  return (
    <MessagesFrame
      conversations={conversations}
      threads={threads}
      invitations={invitations}
      current={`/messages/hiring/${thread.applicationId}`}
      logos={logos}
    >
      <OwnThreadView thread={thread} application={own} logo={logo} formerly={formerly} />
    </MessagesFrame>
  );
}
