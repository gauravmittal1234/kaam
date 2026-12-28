import { ButtonLink, Icon } from '@/components/ui';
import styles from './tell.module.css';

/** On a profile with little in it, or with spoken lines waiting for a decision. */
export function TellMore({ isWaiting }: { isWaiting: boolean }) {
  return (
    <div className={styles.more} data-waiting={isWaiting || undefined}>
      <Icon name="mic" />
      <p>
        {isWaiting ? (
          <>
            <b>Your answers are waiting for you.</b> They are deleted a day after you gave them.
          </>
        ) : (
          <>
            <b>Tell us more, out loud.</b> Five questions, in English, Hindi or a mix. You check
            every line before it is added.
          </>
        )}
      </p>
      <ButtonLink href="/onboarding/tell" size="sm" variant={isWaiting ? 'primary' : 'outline'}>
        {isWaiting ? 'See them' : 'Tell it'}
      </ButtonLink>
    </div>
  );
}
