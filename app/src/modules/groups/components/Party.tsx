'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import {
  askToReadAction,
  createInviteAction,
  createPartyAction,
  setCountShownAction,
  stopReadingAction,
} from '@/app/actions/groups';
import { reach } from '@/components/forms';
import {
  ActionBar,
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
import phone from '@/components/ui/phone.module.css';
import { shownName } from '@/lib/shown-name';
import { GROUP_NAME_MAX, GROUP_NAME_MIN, PARTY_MAX_MEMBERS } from '../constants';
import type { PageToRead, PageToShare, PartyMember } from '../party';
import styles from './party.module.css';

const Problem = ({ error }: { error: string | null }) => (
  <p role="alert" className={styles.error} hidden={!error}>
    {error}
  </p>
);

const NAMES = ['Friday five', 'Sunday search', 'After-work club'];
/** Made up, and said to be so. */
const FRIENDS = [
  { name: 'Friend One', sent: 3 },
  { name: 'Friend Two', sent: null },
];
const YOUR_SAMPLE = 4;

/**
 * One name, one press: the link to send is on the page it opens. Beside it is the group as it
 * will look, under the name being typed, with the one switch that matters to try.
 */
export function StartParty() {
  const router = useRouter();
  const form = useId();
  const [name, setName] = useState('');
  const canStart = name.trim().length >= GROUP_NAME_MIN;
  const [isShown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Card className={styles.begin}>
        <form
          id={form}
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
          <h2>Looking is easier with company</h2>
          <p>
            You and up to {PARTY_MAX_MEMBERS - 1} friends. They join with a link you send, and only
            the people with it get in.
          </p>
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
          <div className={styles.names} role="group" aria-label="Names to start from">
            {NAMES.map((one) => (
              <button
                key={one}
                type="button"
                aria-pressed={name === one}
                onClick={() => setName(one)}
              >
                {one}
              </button>
            ))}
          </div>
          <Problem error={error} />
          <Button
            className={phone.wide}
            type="submit"
            variant="primary"
            busy={pending}
            disabled={!canStart}
          >
            Start the group
          </Button>
        </form>
        <figure className={styles.sketch}>
          <figcaption>
            <Icon name="info" size="sm" />
            Example
          </figcaption>
          <div>
            <h3>{name.trim() || 'Your friends group'}</h3>
            <small>Pitches sent since Monday</small>
            <p>
              <Avatar name="You" size="sm" />
              <span>
                You
                {isShown ? null : <small>Only you see this</small>}
              </span>
              <b data-dim={isShown ? undefined : true}>{YOUR_SAMPLE}</b>
            </p>
            {FRIENDS.map((friend) => (
              <p key={friend.name}>
                <Avatar name={friend.name} size="sm" />
                <span>{friend.name}</span>
                {friend.sent === null ? <small>Not shown</small> : <b>{friend.sent}</b>}
              </p>
            ))}
            <label className={styles.switch}>
              <span>
                <strong>Show my number</strong>
                <small aria-live="polite">
                  {isShown
                    ? `Friends see ${YOUR_SAMPLE}. Never the companies or the jobs.`
                    : 'Off until you turn it on. Friends see “Not shown”.'}
                </small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={isShown}
                onChange={(event) => setShown(event.target.checked)}
              />
            </label>
          </div>
          <p>
            <Icon name="eye" size="sm" />
            <span>
              Ask them to read a page before it goes out. They see it only when you share it.
            </span>
          </p>
        </figure>
      </Card>
      <div className={phone.foot}>
        <ActionBar isPhoneOnly>
          <Button form={form} type="submit" variant="primary" busy={pending} disabled={!canStart}>
            Start the group
          </Button>
        </ActionBar>
      </div>
    </>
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
  const sent = members.reduce((sum, member) => sum + (member.sentThisWeek ?? 0), 0);
  const most = Math.max(1, ...members.map((member) => member.sentThisWeek ?? 0));
  return (
    <Card data-testid="party-week">
      <CardHeader
        title="This week"
        subtitle={
          sent === 0
            ? 'Pitches sent since Monday. None so far that you can see.'
            : 'Pitches sent since Monday'
        }
        actions={
          you?.sentThisWeek === 0 ? (
            <ButtonLink href="/matches" size="sm">
              Find a job to pitch
            </ButtonLink>
          ) : undefined
        }
      />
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

const OFFERED = 3;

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
  /** Nothing is shared yet: their own newest pages stand here, one press away. */
  const offered = pages.length === 0 ? own.slice(0, OFFERED) : [];
  const act = (work: () => ReturnType<typeof stopReadingAction>, done: string) =>
    startTransition(async () => {
      const result = await reach(work);
      setError(result.ok ? null : result.error);
      if (!result.ok) return;
      setOpen(false);
      toast(done);
      router.refresh();
    });
  const shareRow = (page: PageToShare) => (
    <li key={page.pitchId}>
      <span>
        <strong>{page.roleTitle}</strong>
        <small>{shownName(page.companyName)}</small>
      </span>
      <Button
        size="sm"
        busy={pending}
        onClick={() =>
          act(() => askToReadAction(groupId, page.pitchId), 'The group can read it now.')
        }
      >
        Share
        <span className="visually-hidden">
          {' '}
          {page.roleTitle} at {shownName(page.companyName)}
        </span>
      </Button>
    </li>
  );
  return (
    <Card data-testid="party-pages">
      <CardHeader
        title="Pages to read"
        subtitle="Read each other’s page before it goes out"
        actions={
          offered.length > 0 && own.length <= OFFERED ? undefined : (
            <Button size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
              Share a page
            </Button>
          )
        }
      />
      {pages.length === 0 ? (
        <>
          <p className={styles.none}>
            {offered.length > 0
              ? 'Nothing to read yet. Ask for a second pair of eyes on one of yours. The group reads the page and the company’s name, nothing else.'
              : 'Nothing to read yet. When you write a pitch, its page can be read here first.'}
          </p>
          {offered.length > 0 ? (
            <ul className={styles.pages}>{offered.map((page) => shareRow(page))}</ul>
          ) : null}
        </>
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
                  {page.roleTitle} at {shownName(page.companyName)}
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
            <ul className={styles.choose}>{own.map((page) => shareRow(page))}</ul>
          </>
        )}
        <Problem error={error} />
      </Dialog>
    </Card>
  );
}
