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
import { reach } from '@/components/forms';
import {
  ActionBar,
  Avatar,
  Badge,
  Button,
  Dialog,
  Field,
  Icon,
  SelectField,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { DISPLAY_NAME_MAX, INVITE_EXPIRY_DAYS, type MemberRole } from '../constants';
import { formatDay } from '../format';
import { MoreMenu, type MenuItem } from './MoreMenu';
import { ReportForm } from './ReportForm';
import styles from './groups.module.css';

type Result = { ok: boolean; error?: string };

function useAct() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const act = (work: () => Promise<Result>, after?: () => void) =>
    startTransition(async () => {
      const result = await reach(work);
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
export function JoinButton({
  groupId,
  token,
  inList,
  atFoot,
  name,
}: {
  groupId: number;
  token?: string;
  /** The one button of a phone, in the bar at its foot. */
  atFoot?: boolean;
  /** One of many: outlined and small. */
  inList?: boolean;
  name?: string;
}) {
  const { act, error, pending, router } = useAct();
  const button = (
    <Button
      variant={inList ? 'outline' : 'primary'}
      size={inList ? 'sm' : 'md'}
      busy={pending}
      data-testid="join-group"
      onClick={() =>
        act(
          () => (token ? joinWithInviteAction(token) : joinOpenGroupAction(groupId)),
          () => router.push(`/groups/${groupId}`),
        )
      }
    >
      {inList || atFoot ? 'Join' : 'Join group'}
      {name ? <span className="visually-hidden"> {name}</span> : null}
    </Button>
  );
  if (atFoot) {
    return (
      <div className={phone.foot}>
        <ActionBar isPhoneOnly note={error ? <Problem error={error} /> : undefined}>
          {button}
        </ActionBar>
      </div>
    );
  }
  return (
    <>
      {button}
      <Problem error={error} />
    </>
  );
}

export function LeaveButton({ groupId, isOwner }: { groupId: number; isOwner: boolean }) {
  const { act, error, pending, router } = useAct();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        className={`${styles.danger} ${styles.flush}`}
        onClick={() => setAsking(true)}
      >
        Leave group
      </Button>
      <Dialog
        isAlert
        size="small"
        title="Leave this group?"
        isOpen={asking}
        isLocked={pending}
        onClose={() => setAsking(false)}
        actions={
          <>
            <Button
              variant="danger"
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
            <Button variant="quiet" onClick={() => setAsking(false)}>
              Stay
            </Button>
          </>
        }
      >
        <p>
          {isOwner
            ? 'It passes to the longest-standing moderator, or member. If you are the only member, the group is closed.'
            : 'Your posts stay unless you delete them first.'}
        </p>
        <Problem error={error} />
      </Dialog>
    </>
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
  const isModerator = member.role === 'moderator';
  const items: MenuItem[] = member.isYou
    ? []
    : [
        ...(isOwner && member.role !== 'owner'
          ? [
              {
                label: isModerator ? 'Remove as moderator' : 'Make moderator',
                onPick: () =>
                  act(() =>
                    setMemberRoleAction(
                      groupId,
                      member.memberId,
                      isModerator ? 'member' : 'moderator',
                    ),
                  ),
              },
            ]
          : []),
        ...(isOwner ? [{ label: 'Make owner', onPick: () => setPanel('transfer') }] : []),
        {
          label: member.isBlockedByYou ? 'Unblock' : 'Block',
          onPick: () =>
            act(() => blockMemberAction(groupId, member.memberId, !member.isBlockedByYou)),
        },
        { label: 'Report', onPick: () => setPanel('report') },
        ...(canRemove
          ? [
              {
                label: 'Remove from the group',
                onPick: () => setPanel('remove'),
                isDanger: true,
              },
            ]
          : []),
      ];
  return (
    <>
      <div className={styles.member} data-testid="group-member">
        <Avatar name={member.displayName} />
        <div>
          <p className={styles.memberName}>
            {member.displayName}
            {member.isYou ? ' (you)' : ''}
          </p>
          <p className={styles.small}>Joined {formatDay(member.joinedAt)}</p>
        </div>
        {member.role !== 'member' ? <Badge>{ROLE_LABEL[member.role]}</Badge> : null}
        {member.isBlockedByYou ? <Badge>Blocked by you</Badge> : null}
        <MoreMenu about={member.displayName} items={items} />
      </div>
      {panel === 'report' ? (
        <ReportForm kind="member" id={member.memberId} onClose={() => setPanel(null)} />
      ) : null}
      <Dialog
        isAlert
        size="small"
        title={
          panel === 'transfer'
            ? `Make ${member.displayName} the owner?`
            : `Remove ${member.displayName} from the group?`
        }
        isOpen={panel === 'remove' || panel === 'transfer'}
        isLocked={pending}
        onClose={() => setPanel(null)}
        actions={
          <>
            <Button
              variant={panel === 'transfer' ? 'primary' : 'danger'}
              busy={pending}
              onClick={() =>
                act(
                  () =>
                    panel === 'transfer'
                      ? transferOwnershipAction(groupId, member.memberId)
                      : removeMemberAction(groupId, member.memberId),
                  () => setPanel(null),
                )
              }
            >
              {panel === 'transfer' ? 'Yes, hand over' : 'Yes, remove'}
            </Button>
            <Button variant="quiet" onClick={() => setPanel(null)}>
              Cancel
            </Button>
          </>
        }
      >
        <p>
          {panel === 'transfer' ? 'You become a moderator.' : 'They will not be able to rejoin.'}
        </p>
      </Dialog>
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
function InviteLinks({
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
      const result = await reach(() =>
        createInviteAction(groupId, days === '' ? null : Number(days)),
      );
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
      {link ? (
        <div className={styles.made}>
          <code className={styles.code} data-testid="invite-link">
            {link}
          </code>
          <Button variant="primary" onClick={copy}>
            <Icon name={copied ? 'check' : 'copy'} size="sm" />
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          <p className={styles.small}>
            Copy it now: it is shown only this once. Any candidate on Rolish with the link can join,
            so share it with care.
          </p>
        </div>
      ) : (
        <div className={styles.inviteRow}>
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
          <Button variant="primary" busy={working} onClick={make} data-testid="make-invite">
            Make an invite link
          </Button>
        </div>
      )}
      {live.length > 0 ? (
        <section className={styles.live}>
          <h3>Working links</h3>
          <ul className={styles.invites} aria-label="Working invite links">
            {live.map((invite) => (
              <li key={invite.inviteId}>
                <span>
                  Made {formatDay(invite.createdAt)},{' '}
                  {invite.expiresAt ? `works until ${formatDay(invite.expiresAt)}` : 'no end date'}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className={styles.danger}
                  busy={pending}
                  onClick={() => act(() => revokeInviteAction(groupId, invite.inviteId))}
                >
                  Turn off
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <Problem error={error} />
    </div>
  );
}

/** The way to bring people in, from any page of the group. */
export function InviteButton({
  isMain,
  ...props
}: {
  groupId: number;
  invites: InviteItem[];
  appUrl: string;
  /** The one thing to do on the page: nobody has joined yet. */
  isMain?: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  const label = isMain ? 'Invite friends' : 'Invite people';
  return (
    <>
      <Button
        variant={isMain ? 'primary' : 'outline'}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Icon name="plus" size="sm" />
        {label}
      </Button>
      <Dialog title={label} isOpen={isOpen} onClose={() => setOpen(false)}>
        <InviteLinks {...props} />
      </Dialog>
    </>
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
        <p>
          <strong>{report.categoryLabel}</strong> · reported {formatDay(report.createdAt)}
        </p>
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
            variant="danger"
            busy={pending}
            onClick={() => act(() => resolveReportAction(report.reportId, 'remove'))}
          >
            {report.targetKind === 'member' ? 'Remove member' : 'Remove it'}
          </Button>
          {report.canDismiss ? (
            <Button
              size="sm"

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
            <Link className={styles.link} href={`/groups/${groupId}/posts/${report.postId}`}>
              Open the post
            </Link>
          ) : null}
        </div>
      )}
      <Problem error={error} />
    </div>
  );
}
