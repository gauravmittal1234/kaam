import { ButtonLink } from '@/components/ui';
import { getConfig } from '@/lib/config';
import styles from './preview.module.css';

/** The last step: what an account adds, and whether one can be had today. */
export function SignUpStep({ hasIdea = false }: { hasIdea?: boolean }) {
  const { appName, invitedEmails, isInviteRequestOn, waitlist } = getConfig();
  const isOpen = invitedEmails === null;
  const canJoinList = waitlist.isOpen && waitlist.siteOrigin !== null;
  const account = hasIdea
    ? 'We did not save this idea or your resume. With an account you add your resume once, and we write the whole page for you to check. Nothing is sent until you press Send.'
    : 'With an account we compare jobs with your resume, and write a pitch for the ones you pick. Nothing is sent until you press Send.';
  const wait = canJoinList
    ? 'Only invited people can sign in today. Join the waitlist and we write to you when your group opens.'
    : isInviteRequestOn
      ? 'Only invited people can sign in today. Ask for an invite and we write to you when there is a place.'
      : 'Only invited people can sign in today, and new people are not taken yet.';
  const title = isOpen
    ? hasIdea
      ? 'Write the rest of this page'
      : `Go further with ${appName}`
    : `${appName} is not open to everyone yet`;
  return (
    <section className={styles.next} aria-labelledby="next-title" data-testid="preview-next">
      <div>
        <h2 id="next-title">{title}</h2>
        <p>
          {isOpen
            ? account
            : hasIdea
              ? `We did not save this idea or your resume, so copy the line if you want it. ${wait}`
              : wait}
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
      ) : isInviteRequestOn ? (
        <ButtonLink href="/invite" variant="primary">
          Ask for an invite
        </ButtonLink>
      ) : (
        <ButtonLink href="/sign-in" variant="outline">
          I have an invite
        </ButtonLink>
      )}
    </section>
  );
}
