import { ButtonLink } from '@/components/ui';
import { getConfig } from '@/lib/config';
import styles from './check.module.css';

/** For those who want to go on with the job: what the app does, and whether one can join today. */
export function AddStep() {
  const { appName, invitedEmails, isInviteRequestOn, waitlist } = getConfig();
  const isOpen = invitedEmails === null;
  const canJoinList = !isOpen && waitlist.isOpen && waitlist.siteOrigin !== null;
  const canAsk = !isOpen && !canJoinList && isInviteRequestOn;
  return (
    <section className={styles.add} aria-labelledby="add-title" data-testid="check-add">
      <div>
        <h2 id="add-title">Want to go for this job?</h2>
        <p>
          Add it to your jobs on {appName} to see how it fits you and write to the company. Paste it
          once more there, because we kept nothing here.
          {isOpen ? '' : ' Only invited people can sign in today.'}
        </p>
      </div>
      <div className={styles.addLinks}>
        {canJoinList ? (
          <ButtonLink href={waitlist.siteOrigin as string} variant="primary">
            Join the waitlist
          </ButtonLink>
        ) : canAsk ? (
          <ButtonLink href="/invite" variant="primary">
            Ask for an invite
          </ButtonLink>
        ) : null}
        <ButtonLink href="/matches/add" variant={canJoinList || canAsk ? 'outline' : 'primary'}>
          {isOpen ? 'Add it to my jobs' : 'I have an invite: add it'}
        </ButtonLink>
      </div>
    </section>
  );
}
