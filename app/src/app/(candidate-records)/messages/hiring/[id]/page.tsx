import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { getOwnThread, listOwnApplications } from '@/modules/hiring';
import { OwnThreadAbout, OwnThreadView } from '@/modules/hiring/components';
import { listConversations } from '@/modules/outreach';
import { MessagesFrame } from '@/modules/outreach/components';

export const metadata: Metadata = { title: 'Messages' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string): number | null => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? id : null;
};

export default async function HiringThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ messagesBefore?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const applicationId = idOf((await params).id);
  const messagesBefore = idOf(String((await searchParams).messagesBefore)) ?? undefined;
  // Only the caller's own application is ever loaded. Anyone else's is the same as none.
  const thread = applicationId
    ? await getOwnThread(user.id, applicationId, { messagesBefore })
    : null;
  if (!thread) notFound();
  const [conversations, applications] = await Promise.all([
    listConversations(user.id),
    listOwnApplications(user.id),
  ]);
  const threads = applications.filter(
    // The one that is open is in the list too, before anyone has written.
    (item) => item.messageCount > 0 || item.applicationId === thread.applicationId,
  );
  const logos = await getCompanyLogos([...conversations, ...threads].map((item) => item.companyId));
  const own = applications.find((item) => item.applicationId === thread.applicationId);
  const logo = own ? logos.get(own.companyId) : undefined;
  return (
    <MessagesFrame
      conversations={conversations}
      threads={threads}
      current={`/messages/hiring/${thread.applicationId}`}
      logos={logos}
      aside={<OwnThreadAbout thread={thread} stage={own?.stage ?? null} logo={logo} />}
    >
      <OwnThreadView thread={thread} logo={logo} needsAnswer={own?.needsAnswer ?? false} />
    </MessagesFrame>
  );
}
