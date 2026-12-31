import type { Metadata } from 'next';
import { OpenNewest } from '@/components/ui';
import {
  getHiringAccount,
  getApplication,
  getHiringPageActor,
  listCompanyRoles,
  listConversations,
} from '@/modules/hiring';
import { listSentInvitations } from '@/modules/people';
import { CompanyOnHold, MessagesView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Messages' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string | string[] | undefined): number | undefined =>
  typeof raw === 'string' && /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : undefined;

export default async function HiringMessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Messages" account={await getHiringAccount(user)} />;
  if (isOnHold) return <CompanyOnHold title="Messages" isDeclined={isDeclined} />;
  const query = await searchParams;
  const applicationId = idOf(query.application);
  // Another company's application is the same as none: the list is shown with nothing open.
  const [conversations, sent, open] = await Promise.all([
    listConversations(actor),
    listSentInvitations(actor),
    applicationId
      ? getApplication(actor, applicationId, { messagesBefore: idOf(query.messagesBefore) })
      : null,
  ]);
  const hasRole = conversations.length > 0 || (await listCompanyRoles(actor)).length > 0;
  const first = open
    ? undefined
    : (conversations.find((item) => item.needsAnswer) ?? conversations[0]);
  return (
    <>
      {first ? <OpenNewest href={`/hiring/messages?application=${first.applicationId}`} /> : null}
      <MessagesView
        conversations={conversations}
        invited={sent.flatMap(({ last, candidateName, ...item }) =>
          item.status === 'accepted' && candidateName
            ? [
                {
                  ...item,
                  candidateName,
                  lastBody: last.text,
                  lastAt: last.at,
                  isLastMine: last.isMine,
                },
              ]
            : [],
        )}
        open={open}
        hasRole={hasRole}
      />
    </>
  );
}
