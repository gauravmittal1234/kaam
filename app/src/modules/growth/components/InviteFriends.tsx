import Link from 'next/link';
import { Icon, Stack, PageHeader, SheetRow, SheetRows } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { formatDay } from '@/modules/hiring/format';
import type { InviteOverview, InvitedFriend } from '../invites';
import { REWARDED_FRIENDS_A_YEAR } from '../limits';
import { GiftTicket } from './GiftTicket';
import { InviteMessage } from './InviteMessage';
import styles from './invite-friends.module.css';

/** One person's invites: what it gives, the message to send, and how far each friend has got. */
export function InviteFriends({
  overview,
  link,
  words,
  isPrivate,
}: {
  overview: InviteOverview;
  link: string;
  words: string;
  /** Only invited addresses can sign in for now. */
  isPrivate: boolean;
}) {
  const { terms, friends, isUnlimited } = overview;
  const pitched = friends.filter((friend) => friend.firstPitchAt !== null).length;
  /** The inviter gets some too: plans are open, and they have a monthly limit to add to. */
  const isGiven = terms.pitches !== null && !isUnlimited;
  return (
    <Stack>
      <div className={phone.phone}>
        <PageHeader title="Invite friends" />
      </div>
      <section className={styles.hero} aria-labelledby="invite-title">
        <div className={styles.say}>
          <h1 id="invite-title" className={phone.wide}>
            Bring a friend who is looking
          </h1>
          <p className={phone.wide}>
            Send your link to somebody you would like to see get the job. You see here how far they
            get.
          </p>
          {isGiven || terms.pitches === null ? (
            <GiftTicket pitches={terms.pitches} friend={null} side="inviter" />
          ) : (
            <p className={styles.kept}>
              Your friend gets {terms.pitches} more pitches when they send a first one. Yours have
              no limit already, because you joined early.
            </p>
          )}
        </div>
        <InviteMessage link={link} words={words} />
      </section>
      {isPrivate ? (
        <p className={styles.private}>
          <Icon name="lock" size="sm" />
          <span>
            <span className={phone.wide}>
              Rolish is private for now. A friend can sign in only with an invited address, so tell
              them to ask for a place first.
            </span>
            <span className={phone.phone}>Private for now. A friend needs an invited address.</span>
          </span>
        </p>
      ) : null}

      <div className={styles.below}>
        <section className={styles.friends} aria-labelledby="friends-title">
          <header>
            <h2 id="friends-title">Your friends</h2>
            {friends.length > 0 || overview.opened > 0 ? (
              <p>
                Opened {times(overview.opened)}, {friends.length} joined, {pitched} sent a first
                pitch
              </p>
            ) : null}
          </header>
          {friends.length > 0 ? (
            <ul data-testid="friends">
              {friends.map((friend) => (
                <Friend key={friend.joinId} friend={friend} />
              ))}
            </ul>
          ) : (
            <div className={styles.none}>
              <p className={phone.phone}>Nobody yet</p>
              <p className={phone.wide}>
                {overview.opened > 0
                  ? 'Your link was opened, and nobody has joined yet. When somebody does, they stand here.'
                  : 'Nobody yet. When a friend joins with your link, they stand here, and you see how far they got.'}
              </p>
              <figure className={phone.wide} aria-label="Example">
                <figcaption>Example</figcaption>
                <ul>
                  <Friend friend={EXAMPLE} isExample given={isGiven ? (terms.pitches ?? 0) : 0} />
                </ul>
              </figure>
            </div>
          )}
        </section>
        <aside className={styles.side}>
          {isGiven ? (
            <section>
              <h2>Your extra pitches</h2>
              <p className={styles.left}>
                <b>{overview.giftsLeft}</b> to use at any time
              </p>
              <svg
                viewBox={`0 0 ${REWARDED_FRIENDS_A_YEAR * 10} 8`}
                role="img"
                aria-label={`${overview.rewarded} of ${REWARDED_FRIENDS_A_YEAR} friends this year`}
              >
                {Array.from({ length: REWARDED_FRIENDS_A_YEAR }, (_, at) => (
                  <rect
                    key={at}
                    x={at * 10}
                    width="8"
                    height="8"
                    rx="2"
                    data-on={at < overview.rewarded || undefined}
                  />
                ))}
              </svg>
              <p className={phone.wide}>
                {overview.rewarded} of {REWARDED_FRIENDS_A_YEAR} friends counted this year. After
                that your friends still get theirs.
              </p>
              <Link href="/plans">See what you have</Link>
            </section>
          ) : null}
          <SheetRows>
            <SheetRow icon="lock" title="Who sees what">
              <section className={styles.see}>
                <h2 className={phone.wide}>Who sees what</h2>
                <dl>
                  <dt>You see</dt>
                  <dd>
                    Your friend’s first name, that they joined, and when they send a first pitch.
                  </dd>
                  <dt>You never see</dt>
                  <dd>Which job, which company, or a word of what they write.</dd>
                  <dt>Your friend sees</dt>
                  <dd>
                    Your first name on the page of your link. They are told what you will see.
                  </dd>
                </dl>
                <p>
                  It counts for somebody new to Rolish. We never write to your friends: you send the
                  link.
                </p>
                {overview.cameBy ? <p>You came with {overview.cameBy}’s invite.</p> : null}
              </section>
            </SheetRow>
          </SheetRows>
        </aside>
      </div>
    </Stack>
  );
}

const times = (n: number) => (n === 1 ? 'once' : `${n.toLocaleString('en-IN')} times`);

const EXAMPLE: InvitedFriend = {
  joinId: 0,
  name: 'Kabir',
  joinedAt: new Date('2027-01-04T06:00:00Z'),
  firstPitchAt: new Date('2027-01-06T06:00:00Z'),
  given: 0,
};

/** Three stops: joined, a first pitch, and what it gave. */
function Friend({
  friend,
  isExample,
  given = friend.given,
}: {
  friend: InvitedFriend;
  isExample?: boolean;
  given?: number;
}) {
  const name = friend.name ?? 'No name yet';
  const day = (at: Date) => (isExample ? null : <small>{formatDay(at)}</small>);
  return (
    <li className={styles.friend}>
      <span className={styles.face} aria-hidden="true">
        {friend.name?.[0] ?? '?'}
      </span>
      <b>{name}</b>
      <ol data-at={friend.firstPitchAt ? 'pitched' : 'joined'}>
        <li data-done="">Joined {day(friend.joinedAt)}</li>
        <li data-done={friend.firstPitchAt ? '' : undefined}>
          {friend.firstPitchAt ? <>Sent a first pitch {day(friend.firstPitchAt)}</> : 'First pitch'}
        </li>
      </ol>
      {given > 0 ? <em>+{given} pitches for you</em> : null}
    </li>
  );
}
