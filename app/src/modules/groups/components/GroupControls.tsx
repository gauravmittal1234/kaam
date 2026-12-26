'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  blockMemberAction,
  createInviteAction,
  joinOpenGroupAction,
  joinWithInviteAction,
  leaveGroupAction,
  removeMemberAction,
  resolveReportAction,
  revokeInviteAction,
  setGroupProfileAction,
  setMemberRoleAction,
  transferOwnershipAction,
} from '@/app/actions/groups';
import { Badge, Button, Field, SelectField } from '@/components/ui';
import { DISPLAY_NAME_MAX, INVITE_EXPIRY_DAYS, type MemberRole } from '../constants';
import { formatDay } from '../format';
import { ReportForm } from './ReportForm';
import styles from './groups.module.css';

type Result = { ok: boolean; error?: string };

function useAct() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const act = (work: () => Promise<Result>, after?: () => void) =>
    startTransition(async () => {
      const result = await work();
      if (!result.ok) {
        setError(result.error ?? 'That did not work. Try again.');
        return;
      }
      setError(null);
      after?.();
      router.refresh();
    });
  return { act, error, pending, router };
}

const Problem = ({ error }: { error: string | null }) => (
  <p role="alert" className={styles.formError} hidden={!error}>
    {error}
  </p>
);

/** Join an open group, or the group an invite link leads to. */
export function JoinButton({ groupId, token }: { groupId: number; token?: string }) {
  const { act, error, pending, router } = useAct();
  return (
    <>
      <Button
        variant="primary"
        busy={pending}
        data-testid="join-group"
        onClick={() =>
          act(
            () => (token ? joinWithInviteAction(token) : joinOpenGroupAction(groupId)),
            () => router.push(`/groups/${groupId}`),
          )
        }
      >
        Join group
      </Button>
      <Problem error={error} />
    </>
  );
}

export function LeaveButton({ groupId, isOwner }: { groupId: number; isOwner: boolean }) {
  const { act, error, pending, router } = useAct();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button size="sm" variant="ghost" className={styles.danger} onClick={() => setAsking(true)}>
        Leave group
      </Button>
    );
  }
  return (
    <div className={styles.panel}>
      <span className={styles.small}>
        {isOwner
          ? 'Leave this group? It passes to the longest-standing moderator, or member. If you are the only member, the group is closed.'
          : 'Leave this group? Your posts stay unless you delete them first.'}
      </span>
      <div className={styles.row}>
        <Button
          size="sm"
          className={styles.danger}
          busy={pending}
          onClick={() =>
            act(
              () => leaveGroupAction(groupId),
              () => router.push('/groups'),
            )
          }
        >
          Yes, leave
        </Button>
        <Button size="sm" variant="quiet" onClick={() => setAsking(false)}>
          Stay
        </Button>
      </div>
      <Problem error={error} />
    </div>
  );
}

/** The name a candidate is shown by in groups, and whether they get the activity email. */
export function ProfileForm({
  displayName,
  isDigestOn,
}: {
  displayName: string;
  isDigestOn: boolean;
}) {
  const { act, error, pending } = useAct();
  const [name, setName] = useState(displayName);
  const [saved, setSaved] = useState(false);
  return (
    <div className={styles.form}>
      <Field
        name="displayName"
        label="Your display name in groups"
        maxLength={DISPLAY_NAME_MAX}
        value={name}
        autoComplete="off"
        onChange={(event) => {
          setName(event.target.value);
          setSaved(false);
        }}
        hint="This is all other members see of you, with the date you joined. Your employer, pay and email are never shown."
      />
      <div className={styles.row}>
        <Button
          size="sm"
          busy={pending}
          disabled={!name.trim() || name.trim() === displayName}
          onClick={() =>
            act(
              () => setGroupProfileAction({ displayName: name }),
              () => setSaved(true),
            )
          }
        >
          Save name
        </Button>
        <span role="status" className={styles.small}>
          {saved ? 'Saved.' : ''}
        </span>
      </div>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={isDigestOn}
          disabled={pending}
          onChange={(event) =>
            act(() => setGroupProfileAction({ isDigestOn: event.target.checked }))
          }
        />
        <span className={styles.small}>
          Email me when there is new activity in my groups (at most once a day; it quotes nothing
          and names nobody).
        </span>
      </label>
      <Problem error={error} />
    </div>
  );
}

export interface MemberItem {
  memberId: number;
  displayName: string;
  role: MemberRole;
  joinedAt: Date;
  isYou: boolean;
  isBlockedByYou: boolean;
}

const ROLE_LABEL: Record<MemberRole, string> = {
  owner: 'Owner',
  moderator: 'Moderator',
  member: 'Member',
};

/** One member: display name and join date only, with what the viewer may do about them. */
export function MemberRow({
  groupId,
  member,
  viewerRole,
}: {
  groupId: number;
  member: MemberItem;
  viewerRole: MemberRole;
}) {
  const { act, error, pending } = useAct();
  const [panel, setPanel] = useState<'report' | 'remove' | 'transfer' | null>(null);
  const isOwner = viewerRole === 'owner';
  const canRemove =
    !member.isYou &&
    member.role !== 'owner' &&
    (isOwner || (viewerRole === 'moderator' && member.role === 'member'));
  return (
    <>
      <div className={styles.member} data-testid="group-member">
        <div>
          <span className={styles.groupName}>
            {member.displayName}
            {member.isYou ? ' (you)' : ''}
          </span>
          <span className={styles.small}>Joined {formatDay(member.joinedAt)}</span>
          <div className={styles.badges}>
            {member.role !== 'member' ? (
              <Badge tone="indigo">{ROLE_LABEL[member.role]}</Badge>
            ) : null}
            {member.isBlockedByYou ? <Badge>Blocked by you</Badge> : null}
          </div>
        </div>
        {member.isYou ? null : (
          <div className={styles.actions}>
            {isOwner && member.role !== 'owner' ? (
              <Button
                size="sm"
                variant="quiet"
                busy={pending}
                onClick={() =>
                  act(() =>
                    setMemberRoleAction(
                      groupId,
                      member.memberId,
                      member.role === 'moderator' ? 'member' : 'moderator',
                    ),
                  )
                }
              >
                {member.role === 'moderator' ? 'Remove as moderator' : 'Make moderator'}
              </Button>
            ) : null}
            {isOwner ? (
              <Button size="sm" variant="ghost" onClick={() => setPanel('transfer')}>
                Make owner
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              busy={pending}
              onClick={() =>
                act(() => blockMemberAction(groupId, member.memberId, !member.isBlockedByYou))
              }
            >
              {member.isBlockedByYou ? 'Unblock' : 'Block'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPanel('report')}>
              Report
            </Button>
            {canRemove ? (
              <Button
                size="sm"
                variant="ghost"
                className={styles.danger}
                onClick={() => setPanel('remove')}
              >
                Remove
              </Button>
            ) : null}
          </div>
        )}
      </div>
      {panel === 'report' ? (
        <ReportForm kind="member" id={member.memberId} onClose={() => setPanel(null)} />
      ) : null}
      {panel === 'remove' || panel === 'transfer' ? (
        <div className={styles.panel}>
          <span className={styles.small}>
            {panel === 'remove'
              ? `Remove ${member.displayName} from the group? They will not be able to rejoin.`
              : `Make ${member.displayName} the owner? You become a moderator.`}
          </span>
          <div className={styles.row}>
            <Button
              size="sm"
              className={panel === 'remove' ? styles.danger : undefined}
              busy={pending}
              onClick={() =>
                act(
                  () =>
                    panel === 'remove'
                      ? removeMemberAction(groupId, member.memberId)
                      : transferOwnershipAction(groupId, member.memberId),
                  () => setPanel(null),
                )
              }
            >
              {panel === 'remove' ? 'Yes, remove' : 'Yes, hand over'}
            </Button>
            <Button size="sm" variant="quiet" onClick={() => setPanel(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      <Problem error={error} />
    </>
  );
}

export interface InviteItem {
  inviteId: number;
  createdAt: Date;
  expiresAt: Date | null;
  isLive: boolean;
}

/** Make and turn off invite links. A new link is shown once: Rolish keeps only a fingerprint of it. */
export function InviteLinks({
  groupId,
  invites,
  appUrl,
}: {
  groupId: number;
  invites: InviteItem[];
  appUrl: string;
}) {
  const { act, error, pending } = useAct();
  const [days, setDays] = useState('7');
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [working, startTransition] = useTransition();
  const make = () =>
    startTransition(async () => {
      const result = await createInviteAction(groupId, days === '' ? null : Number(days));
      if (!result.ok) {
        act(async () => result);
        return;
      }
      setCopied(false);
      setLink(`${appUrl}${result.path}`);
      act(async () => ({ ok: true }));
    });
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const live = invites.filter((invite) => invite.isLive);
  return (
    <div className={styles.stack}>
      <div className={styles.row}>
        <SelectField
          name="invite-expiry"
          label="The link works for"
          value={days}
          onChange={(event) => setDays(event.target.value)}
        >
          {INVITE_EXPIRY_DAYS.map((value) => (
            <option key={value} value={value}>
              {value} {value === 1 ? 'day' : 'days'}
            </option>
          ))}
          <option value="">Until you turn it off</option>
        </SelectField>
      </div>
      <div className={styles.row}>
        <Button variant="primary" busy={working} onClick={make} data-testid="make-invite">
          Make an invite link
        </Button>
      </div>
      {link ? (
        <div className={styles.panel}>
          <span className={styles.small}>
            Copy this link now and send it yourself. It is shown only this once. Anyone with the
            link who is a candidate on Rolish can join, so share it with care.
          </span>
          <code className={styles.link} data-testid="invite-link">
            {link}
          </code>
          <div className={styles.row}>
            <Button size="sm" onClick={copy}>
              Copy link
            </Button>
            <span role="status" className={styles.small}>
              {copied ? 'Copied.' : ''}
            </span>
          </div>
        </div>
      ) : null}
      {live.length > 0 ? (
        <ul className={styles.list} aria-label="Working invite links">
          {live.map((invite) => (
            <li key={invite.inviteId}>
              <div className={styles.member}>
                <div>
                  <span className={styles.small}>
                    Made {formatDay(invite.createdAt)} ·{' '}
                    {invite.expiresAt
                      ? `works until ${formatDay(invite.expiresAt)}`
                      : 'no end date'}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className={styles.danger}
                  busy={pending}
                  onClick={() => act(() => revokeInviteAction(groupId, invite.inviteId))}
                >
                  Turn off
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.small}>No invite links are working right now.</p>
      )}
      <Problem error={error} />
    </div>
  );
}

export interface ReportItem {
  reportId: number;
  targetKind: 'post' | 'comment' | 'member';
  postId: number | null;
  categoryLabel: string;
  details: string | null;
  createdAt: Date;
  excerpt: string;
  authorName: string;
  canDismiss: boolean;
  isAboutYou: boolean;
}

/** One open report, for the group's owner and moderators. Who reported is never shown. */
export function ReportRow({ groupId, report }: { groupId: number; report: ReportItem }) {
  const { act, error, pending } = useAct();
  const what =
    report.targetKind === 'member'
      ? `Member: ${report.authorName}`
      : `${report.targetKind === 'post' ? 'Post' : 'Comment'} by ${report.authorName}`;
  return (
    <div className={styles.post} data-testid="group-report">
      <div className={styles.byline}>
        <strong>{report.categoryLabel}</strong>
        <span>reported {formatDay(report.createdAt)}</span>
      </div>
      <span className={styles.small}>{what}</span>
      {/* Members' words: shown as text only. */}
      {report.excerpt ? <p className={styles.text}>{report.excerpt}</p> : null}
      {report.details ? (
        <p className={styles.small}>The person reporting wrote: {report.details}</p>
      ) : null}
      {report.isAboutYou ? (
        <p className={styles.small}>
          This report is about you, so another moderator or the owner decides it.
        </p>
      ) : (
        <div className={styles.actions}>
          <Button
            size="sm"
            className={styles.danger}
            busy={pending}
            onClick={() => act(() => resolveReportAction(report.reportId, 'remove'))}
          >
            {report.targetKind === 'member' ? 'Remove member' : 'Remove it'}
          </Button>
          {report.canDismiss ? (
            <Button
              size="sm"
              variant="quiet"
              busy={pending}
              onClick={() => act(() => resolveReportAction(report.reportId, 'dismiss'))}
            >
              Dismiss report
            </Button>
          ) : (
            <span className={styles.small}>
              This kind of report cannot be dismissed here. Rolish reviews it too.
            </span>
          )}
          {report.postId ? (
            <Link className={styles.small} href={`/groups/${groupId}/posts/${report.postId}`}>
              Open the post
            </Link>
          ) : null}
        </div>
      )}
      <Problem error={error} />
    </div>
  );
}
