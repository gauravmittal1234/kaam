'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  askToReadAction,
  createInviteAction,
  createPartyAction,
  setCountShownAction,
  stopReadingAction,
} from '@/app/actions/groups';
import { reach } from '@/components/forms';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  Dialog,
  Field,
  Icon,
  useToast,
} from '@/components/ui';
import { GROUP_NAME_MAX, GROUP_NAME_MIN, PARTY_MAX_MEMBERS } from '../constants';
import type { PageToRead, PageToShare, PartyMember } from '../party';
import styles from './party.module.css';

const Problem = ({ error }: { error: string | null }) => (
  <p role="alert" className={styles.error} hidden={!error}>
    {error}
  </p>
);

/** One name, one press. The link to send is on the page it opens. */
export function StartParty() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className={styles.start}
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await reach(() => createPartyAction(name));
          if (result.ok) router.push(`/groups/${result.groupId}`);
          else setError(result.error);
        });
      }}
    >
      <Field
        name="party-name"
        label="Give it a name"
        value={name}
        minLength={GROUP_NAME_MIN}
        maxLength={GROUP_NAME_MAX}
        autoComplete="off"
        required
        onChange={(event) => setName(event.target.value)}
      />
      <Problem error={error} />
      <Button
        type="submit"
        variant="primary"
        busy={pending}
        disabled={name.trim().length < GROUP_NAME_MIN}
      >
        Start the group
      </Button>
    </form>
  );
}

/** The one invitation link: made on a press, shown once, sent by the person. */
export function PartyInvite({
  groupId,
  name,
  appUrl,
  hasLink,
  isMain,
}: {
  groupId: number;
  name: string;
  appUrl: string;
  /** The one thing to do on the page: nobody has joined yet. */
  isMain?: boolean;
  /** A link made earlier still works. A new one turns it off. */
  hasLink: boolean;
}) {
  const router = useRouter();
  const [isOpen, setOpen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const make = () =>
    startTransition(async () => {
      const result = await reach(() => createInviteAction(groupId, null));
      setError(result.ok ? null : result.error);
      if (result.ok) {
        setLink(`${appUrl}${result.path}`);
        setCopied(false);
      }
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
  const close = () => {
    setOpen(false);
    setLink(null);
    router.refresh();
  };
  const message = `Join my friends group “${name}” on Rolish, so we keep each other going: ${link}`;
  return (
    <>
      <Button
        variant={isMain ? 'primary' : 'outline'}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        data-testid="party-invite"
      >
        <Icon name="plus" size="sm" />
        Invite friends
      </Button>
      <Dialog
        title="Invite friends"
        size="small"
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          link ? (
            <>
              <Button variant="primary" onClick={copy}>
                <Icon name={copied ? 'check' : 'copy'} size="sm" />
                {copied ? 'Copied' : 'Copy link'}
              </Button>
              <Button
                onClick={() =>
                  window.open(
                    `https://wa.me/?text=${encodeURIComponent(message)}`,
                    '_blank',
                    'noopener,noreferrer',
                  )
                }
              >
                Open WhatsApp
                <Icon name="external" size="sm" />
              </Button>
            </>
          ) : (
            <Button variant="primary" busy={pending} onClick={make} data-testid="make-party-link">
              {hasLink ? 'Make a new link' : 'Make the link'}
            </Button>
          )
        }
      >
        {link ? (
          <div className={styles.link}>
            <code data-testid="invite-link">{link}</code>
            <p>Send it to your friends. It works for 7 days, and is shown only this once.</p>
          </div>
        ) : (
          <p>
            One link for all your friends, up to {PARTY_MAX_MEMBERS} people with you.
            {hasLink ? ' The link you made before stops working.' : ''}
          </p>
        )}
        <Problem error={error} />
      </Dialog>
    </>
  );
}

/** Everybody in the party, with the week's number of whoever shows it, and the caller's switch. */
export function PartyWeek({ groupId, members }: { groupId: number; members: PartyMember[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const you = members.find((member) => member.isYou);
  const isShown = you?.isCountShown ?? false;
  const most = Math.max(1, ...members.map((member) => member.sentThisWeek ?? 0));
  return (
    <Card data-testid="party-week">
      <CardHeader title="This week" subtitle="Pitches sent since Monday" />
      <ul className={styles.week}>
        {members.map((member) => {
          const isHidden = member.sentThisWeek === null;
          return (
            <li key={member.memberId} data-testid="party-member">
              <Avatar name={member.displayName} />
              <div>
                <p>
                  <strong>{member.isYou ? 'You' : member.displayName}</strong>
                  {member.isYou && !member.isCountShown ? (
                    <small>
                      <Icon name="lock" size="sm" />
                      Only you see this
                    </small>
                  ) : null}
                </p>
                {isHidden ? (
                  <span className={styles.hidden}>Not shown</span>
                ) : (
                  <svg
                    className={styles.bar}
                    viewBox="0 0 100 8"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <rect width="100" height="8" />
                    <rect data-fill width={((member.sentThisWeek ?? 0) / most) * 100} height="8" />
                  </svg>
                )}
              </div>
              {isHidden ? null : (
                <b>
                  {member.sentThisWeek}
                  <span className="visually-hidden"> sent</span>
                </b>
              )}
            </li>
          );
        })}
      </ul>
      <label className={styles.switch}>
        <span>
          <strong>Show my number to this group</strong>
          <small>Only the number. Never the companies or the jobs.</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={isShown}
          disabled={pending}
          onChange={(event) => {
            const next = event.target.checked;
            startTransition(async () => {
              const result = await reach(() => setCountShownAction(groupId, next));
              setError(result.ok ? null : result.error);
              if (result.ok) router.refresh();
            });
          }}
        />
      </label>
      <Problem error={error} />
    </Card>
  );
}

/** Pages somebody asked the party to read, and the way to ask. */
export function PartyPages({
  groupId,
  pages,
  own,
}: {
  groupId: number;
  pages: PageToRead[];
  own: PageToShare[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [isOpen, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const act = (work: () => ReturnType<typeof stopReadingAction>, done: string) =>
    startTransition(async () => {
      const result = await reach(work);
      setError(result.ok ? null : result.error);
      if (!result.ok) return;
      setOpen(false);
      toast(done);
      router.refresh();
    });
  return (
    <Card data-testid="party-pages">
      <CardHeader
        title="Pages to read"
        subtitle="Read each other’s page before it goes out"
        actions={
          <Button size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
            Share a page
          </Button>
        }
      />
      {pages.length === 0 ? (
        <p className={styles.none}>No page is shared yet.</p>
      ) : (
        <ul className={styles.pages}>
          {pages.map((page) => (
            <li key={page.readId} data-testid="party-page">
              <span className={styles.sheet} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <div>
                <Link href={`/groups/${groupId}/reads/${page.readId}`}>
                  {page.roleTitle} at {page.companyName}
                </Link>
                <p>
                  {page.isYours
                    ? 'Yours. The group can read it.'
                    : `${page.ownerName} asks you to read it`}
                </p>
              </div>
              {page.isYours ? (
                <Button
                  size="sm"
                  variant="ghost"
                  busy={pending}
                  onClick={() =>
                    act(() => stopReadingAction(page.readId), 'Stopped. Nobody else can open it.')
                  }
                >
                  Stop sharing
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Problem error={isOpen ? null : error} />
      <Dialog
        title="Which page should they read?"
        isOpen={isOpen}
        isLocked={pending}
        onClose={() => setOpen(false)}
      >
        {own.length === 0 ? (
          <div className={styles.noPages}>
            <p>
              You have no other page to share. Write a pitch for a job, and its page appears here.
            </p>
            <ButtonLink href="/matches" variant="primary">
              See your jobs
            </ButtonLink>
          </div>
        ) : (
          <>
            <p className={styles.note}>
              The group reads the page only, with the company’s name. Not your email, your Resume or
              your pay. You can stop at any time.
            </p>
            <ul className={styles.choose}>
              {own.map((page) => (
                <li key={page.pitchId}>
                  <span>
                    <strong>{page.roleTitle}</strong>
                    <small>{page.companyName}</small>
                  </span>
                  <Button
                    size="sm"
                    busy={pending}
                    onClick={() =>
                      act(
                        () => askToReadAction(groupId, page.pitchId),
                        'The group can read it now.',
                      )
                    }
                  >
                    Share
                    <span className="visually-hidden">
                      {' '}
                      {page.roleTitle} at {page.companyName}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Problem error={error} />
      </Dialog>
    </Card>
  );
}
