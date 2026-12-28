import { ButtonLink } from '@/components/ui';
import { getConfig } from '@/lib/config';
import styles from './preview.module.css';

/** The last step: what an account adds, and whether one can be had today. */
export function SignUpStep() {
  const { appName, invitedEmails, waitlist } = getConfig();
  const isOpen = invitedEmails === null;
  const canJoinList = waitlist.isOpen && waitlist.siteOrigin !== null;
  return (
    <section className={styles.next} aria-labelledby="next-title" data-testid="preview-next">
      <div>
        <h2 id="next-title">
          {isOpen ? `Go further with ${appName}` : `${appName} is not open to everyone yet`}
        </h2>
        <p>
          {isOpen
            ? 'With an account we compare jobs with your resume, and write a pitch for the ones you pick. Nothing is sent until you press Send.'
            : canJoinList
              ? 'Only invited people can sign in today. Join the waitlist and we write to you when your group opens.'
              : 'Only invited people can sign in today, so there is nothing to join from here.'}
        </p>
      </div>
      {isOpen ? (
        <ButtonLink href="/sign-in" variant="primary">
          Create an account
        </ButtonLink>
      ) : canJoinList ? (
        <ButtonLink href={waitlist.siteOrigin as string} variant="primary">
          Join the waitlist
        </ButtonLink>
      ) : (
        <ButtonLink href="/sign-in" variant="outline">
          I have an invite
        </ButtonLink>
      )}
    </section>
  );
}
