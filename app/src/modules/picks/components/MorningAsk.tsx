'use client';

import { setPicksOnAction } from '@/app/actions/picks';
import { Problem, useRun } from '@/components/forms';
import { Button, Icon, useToast } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import styles from './picks.module.css';

/** Asked once, among the jobs. Either answer takes it away for good. */
export function MorningAsk() {
  const { pending, error, run } = useRun();
  const toast = useToast();
  const answer = (isOn: boolean) =>
    run(
      () => setPicksOnAction(isOn),
      ({ startsOn }) =>
        toast(
          isOn
            ? `Morning email on. The first can come on ${startsOn}.`
            : 'No email. You can turn it on in Preferences.',
        ),
    );
  return (
    <section className={styles.ask} aria-label="Morning email" data-testid="picks-ask">
      <Icon name="bell" />
      <p>
        <b>New jobs in your inbox?</b> Up to three<span className={phone.wide}> that fit you</span>,
        on weekday mornings.
        <span className={phone.wide}> No email on a day with nothing new.</span>
      </p>
      <div>
        <Button size="sm" busy={pending} onClick={() => answer(true)}>
          Email me
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => answer(false)}>
          No thanks
        </Button>
      </div>
      <Problem error={error} />
    </section>
  );
}
