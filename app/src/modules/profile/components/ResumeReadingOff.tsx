import { MessagePage } from '@/components/forms/MessagePage';
import { ButtonLink } from '@/components/ui';
import styles from './intake.module.css';

/**
 * Shown in place of the resume step when the AI is switched off. Says so plainly and
 * offers the one way forward that works.
 */
export function ResumeReadingOff({ hasProfile }: { hasProfile: boolean }) {
  return (
    <MessagePage
      title={hasProfile ? 'Update your profile' : 'Set up your profile'}
      icon="edit"
      action={
        <ButtonLink href={hasProfile ? '/profile/edit' : '/onboarding/manual'} variant="primary">
          {hasProfile ? 'Edit my profile' : 'Fill it in myself'}
        </ButtonLink>
      }
    >
      <div role="status">
        <b className={styles.why}>Reading a resume automatically is switched off right now.</b>{' '}
        {hasProfile
          ? 'You can still change your profile by hand.'
          : 'You can type your profile in instead. It takes a few minutes.'}
      </div>
    </MessagePage>
  );
}
