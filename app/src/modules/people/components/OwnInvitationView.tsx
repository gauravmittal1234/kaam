import Link from 'next/link';
import { Badge, CompanyMark, Icon, InboxReply, InboxThread } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { InvitationMessage, OwnInvitation } from '../invitations';
import { AnswerInvitation, ReportInvitation } from './AnswerInvitation';
import { InvitationReply, InvitationSeen } from './InviteControls';
import { InvitationTalk } from './InvitationTalk';
import styles from './be-found.module.css';

const BADGE = {
  waiting: { tone: 'amber', label: 'To answer' },
  accepted: { tone: 'green', label: 'You said yes' },
  declined: { tone: 'neutral', label: 'You said no' },
  withdrawn: { tone: 'neutral', label: 'Taken back' },
} as const;

/** Why there is nothing to press, in the candidate's words. */
function closedBecause(item: OwnInvitation): string {
  if (item.isReported) return 'You reported this. A person at Rolish reads it.';
  if (item.isOnHold)
    return `Rolish is checking ${shownName(item.companyName)}. Nothing can be answered until then.`;
  if (item.status === 'declined')
    return `${shownName(item.companyName)} knows only that the answer was no.`;
  if (item.status === 'withdrawn')
    return `${shownName(item.companyName)} took this back before you answered.`;
  return 'This role is closed now, so there is nothing to answer.';
}

/** An invitation to talk, on Messages: who asks, for which role, their note, and yes or no. */
export function OwnInvitationView({
  invitation,
  logo,
}: {
  invitation: OwnInvitation & { messages: InvitationMessage[] };
  logo?: string | null;
}) {
  const { invitationId, companyName, roleId, roleTitle, invitedBy, status } = invitation;
  const isOpen = !invitation.isReported && !invitation.isOnHold;
  return (
    <InboxThread
      data-testid="own-invitation"
      backHref="/messages"
      mark={<CompanyMark name={companyName} logo={logo} />}
      title={companyName}
      about={[invitedBy.name, invitedBy.jobTitle].filter(Boolean).join(', ')}
      badge={
        status === 'waiting' && !(isOpen && invitation.isRoleOpen) ? undefined : (
          <Badge tone={BADGE[status].tone}>{BADGE[status].label}</Badge>
        )
      }
      startAtEnd={invitation.messages.length > 0}
      reply={
        <InboxReply>
          {isOpen && status === 'waiting' && invitation.isRoleOpen ? (
            <AnswerInvitation invitationId={invitationId} companyName={companyName} />
          ) : isOpen && status === 'accepted' ? (
            <InvitationReply invitationId={invitationId} side="candidate" otherName={companyName} />
          ) : (
            <p className={styles.closed}>
              <Icon name="info" size="sm" />
              {closedBecause(invitation)}
            </p>
          )}
        </InboxReply>
      }
    >
      {invitation.unread > 0 ? (
        <InvitationSeen invitationId={invitationId} side="candidate" />
      ) : null}
      <div className={styles.role}>
        <Icon name="briefcase" />
        <div>
          <span>
            {status === 'accepted' ? 'You are talking about' : 'They invite you to talk about'}
          </span>
          <b>{roleTitle}</b>
        </div>
        {invitation.isRoleOpen ? (
          <Link href={`/matches/${roleId}`}>Read the role</Link>
        ) : (
          <span>Closed</span>
        )}
      </div>
      <InvitationTalk
        side="candidate"
        note={{ by: invitedBy.name, text: invitation.note, at: invitation.sentAt }}
        answer={
          status === 'accepted' && invitation.answeredAt
            ? { text: 'You said yes. They can see your name.', at: invitation.answeredAt }
            : null
        }
        messages={invitation.messages}
        otherName={companyName}
      />
      {isOpen && status === 'accepted' ? (
        <div className={styles.after}>
          <ReportInvitation invitationId={invitationId} companyName={companyName} />
        </div>
      ) : null}
    </InboxThread>
  );
}
