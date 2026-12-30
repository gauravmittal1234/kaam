import styles from './pitch-door.module.css';

/**
 * After the case study, for the person at the company it was sent to. It says what they get by
 * signing in and shows this one pitch in its place. It never says whether there are others: the
 * page is open to anybody who has the link.
 */
export function PitchDoor({
  token,
  companyName,
  candidateName,
  title,
  appName,
  isPrivate,
  isSignedIn,
}: {
  token: string;
  companyName: string;
  candidateName: string;
  /** The title of the case study they have just read. */
  title: string;
  appName: string;
  /** Only invited addresses can sign in for now. */
  isPrivate: boolean;
  /** Signed in on the hiring side already. */
  isSignedIn: boolean;
}) {
  return (
    <section className={styles.door} aria-labelledby="door-title" data-testid="pitch-door">
      <div className={styles.say}>
        <h2 id="door-title">Hiring at {companyName}?</h2>
        <p>
          Get the pitches sent to your team in one place, with this one on top. The ones that arrive
          from then on you can answer, shortlist or pass right there.
        </p>
        {/* A route that remembers this page, so a plain link: it must not run ahead of a press. */}
        <a className={styles.go} href={`/p/${token}/hiring`} rel="nofollow">
          {isSignedIn ? 'Open it with my team' : 'See pitches sent to my team'}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </a>
        <ol>
          <li>Sign in with your work email at {companyName}. A code is the check.</li>
          <li>This pitch is at the top. {appName} checks each new company once.</li>
          <li>To answer this one, reply to the message its link came in.</li>
        </ol>
        {isPrivate ? (
          <p className={styles.private}>
            {appName} is private for now, so codes go only to invited addresses.
          </p>
        ) : null}
      </div>
      <div className={styles.window} aria-hidden="true">
        <p className={styles.bar}>
          <b>{companyName}</b>
          <span>Applicants</span>
        </p>
        <div className={styles.first}>
          <span>{candidateName}</span>
          <strong>{title}</strong>
        </div>
        <div className={styles.next}>
          The next one lands here
          <span>
            <i>Shortlist</i>
            <i>Reply</i>
          </span>
        </div>
      </div>
    </section>
  );
}
