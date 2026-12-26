import { ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
import styles from './profile.module.css';

/**
 * Shown in place of the resume step when the AI is switched off. Says so plainly and
 * offers the one way forward that works.
 */
export function ResumeReadingOff({ hasProfile }: { hasProfile: boolean }) {
  return (
    <div className={styles.narrowCol}>
      <Card>
        <CardHeader level={1} title={hasProfile ? 'Update your profile' : 'Set up your profile'} />
        <div className={styles.section}>
          <div className={styles.notice} role="status">
            <Icon name="alert" />
            <div>
              <b>Reading a resume automatically is switched off right now.</b>
              {hasProfile
                ? 'You can still change your profile by hand.'
                : 'You can type your profile in instead. It takes a few minutes.'}
            </div>
          </div>
          <div className={styles.actionsRow}>
            <ButtonLink
              href={hasProfile ? '/profile/edit' : '/onboarding/manual'}
              variant="primary"
            >
              {hasProfile ? 'Edit my profile' : 'Fill it in myself'}
            </ButtonLink>
          </div>
        </div>
      </Card>
    </div>
  );
}
