import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { Brand } from '@/components/shell/TopBar';
import { Icon, initialsFor } from '@/components/ui';
import { getCurrentUser, homePathFor } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { countInviteVisit, giftTerms, readInvite } from '@/modules/growth';
import { GiftTicket } from '@/modules/growth/components';
import { readOpenJobs } from '../../sign-in/open-jobs';
import { CandidateScene } from '../../sign-in/Scene';
import { TypedProvider } from '../../sign-in/Typed';
import styles from './invite.module.css';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ code: string }> };

/** What WhatsApp and LinkedIn show with the link. First name only, and never found by searching. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const invite = await readInvite((await params).code);
  if (!invite) return { title: 'Invite not found' };
  const { appName, appUrl } = getConfig();
  const title = `${invite.inviterName ?? 'A friend'} invited you to ${appName}`;
  const description =
    'Pick a job, and answer it with a short case study of how you would do it, from your own work.';
  const images = [{ url: `${appUrl}/invite-picture`, width: 1200, height: 630, alt: title }];
  return {
    title,
    description,
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
    openGraph: { type: 'website', siteName: appName, title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

const STEPS = [
  ['Add your resume', 'We read it into a profile. You check every line.'],
  ['Pick a job that fits', 'Each one says why it fits you, and what is missing.'],
  ['Read your case study', 'Written from your own work. Change any word of it.'],
  ['Send it', 'To the people who hire, from you. Nothing goes without your yes.'],
];

/** A friend's invite: who asked, what they get, what the friend will see, and one way in. */
export default async function FriendInvitePage({ params }: Props) {
  const { code } = await params;
  const invite = await readInvite(code);
  if (!invite) notFound();
  const viewer = await getCurrentUser();
  if (!viewer) {
    await countInviteVisit(code, { userAgent: (await headers()).get('user-agent') });
  }
  const { appName, invitedEmails, isInviteRequestOn } = getConfig();
  const openJobs = await readOpenJobs();
  const { pitches } = giftTerms();
  const name = invite.inviterName ?? 'Your friend';
  const isOwn = viewer?.id === invite.inviterId;
  return (
    <TypedProvider>
      <div className={styles.page}>
        <header className={styles.brand}>
          <Brand appName={appName} href="/sign-in" />
        </header>
        <main id="main" tabIndex={-1} className={styles.main}>
          <div className={styles.say}>
            <p className={styles.pair} aria-hidden="true">
              <span>{invite.inviterName ? initialsFor(name) : <Icon name="user" />}</span>
              <i />
              <span>You</span>
            </p>
            <h1>
              {invite.inviterName ?? 'A friend'} invited you to {appName}
            </h1>
            <p className={styles.lead}>
              Answer a job with an idea. We write a case study of how you would do it, from your own
              work, and you send it to the people who hire.
            </p>
          </div>
          <div className={styles.ticket}>
            <GiftTicket pitches={pitches} friend={invite.inviterName} side="friend" />
          </div>
          {viewer ? (
            <p className={styles.have}>
              {isOwn
                ? 'This is what a friend sees when they open your link.'
                : 'You have an account already. An invite is for somebody new.'}
              <Link href={isOwn ? '/invite-friends' : homePathFor(viewer.kind)}>
                {isOwn ? 'Back to your link' : `Go to ${appName}`}
              </Link>
            </p>
          ) : (
            <>
              {/* A route that remembers the invite, so a plain link: never run ahead of a press. */}
              <a href={`/i/${code}/join`} rel="nofollow" className={styles.go}>
                {invite.inviterName ? `Join with ${invite.inviterName}’s invite` : 'Join'}
                <Icon name="next" />
              </a>
              {/* On a phone, instead of the ticket. */}
              {pitches === null ? null : (
                <p className={styles.gift}>
                  Send a first pitch, and you both get {pitches} more, to use at any time.
                </p>
              )}
              {invitedEmails ? (
                <p className={styles.fine}>
                  {appName} is private for now, so codes go only to invited addresses.{' '}
                  {isInviteRequestOn ? <Link href="/invite">Ask for a place</Link> : null}
                </p>
              ) : null}
            </>
          )}
          <p className={styles.sees}>
            <Icon name="eye" size="sm" />
            <span>
              <b>{name} will see</b> your first name, that you joined, and when you send a first
              pitch. Not the job, not the company, nothing you write.{' '}
              {viewer ? null : <Link href="/sign-in">Join without the invite</Link>}
            </span>
          </p>
        </main>
        <aside className={styles.panel} aria-label="What you make on Rolish">
          <CandidateScene job={openJobs?.one ?? null} />
        </aside>
        <section className={styles.steps} aria-labelledby="steps">
          <h2 id="steps">From resume to the first pitch</h2>
          <ol>
            {STEPS.map(([title, text]) => (
              <li key={title}>
                <b>{title}</b>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </TypedProvider>
  );
}
