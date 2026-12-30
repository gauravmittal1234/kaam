import Link from 'next/link';
import { ButtonLink, Icon } from '@/components/ui';
import { Dial } from './Dial';
import phone from '@/components/ui/phone.module.css';
import styles from './first.module.css';

const LEVELS = [
  2, 4, 3, 6, 5, 8, 6, 4, 7, 9, 5, 3, 6, 8, 7, 4, 5, 9, 6, 3, 4, 7, 8, 5, 6, 9, 7, 4, 3, 6, 8, 5, 7,
  9, 8, 6, 7,
].map((level) => level / 10);

/** With no interview coming: practise anyway, or prepare for one that is not on Rolish. */
export function PractiseFirst({ canPrepare }: { canPrepare: boolean }) {
  return (
    <section className={styles.first} data-testid="practise-first">
      <div>
        <h2>Practise before they call</h2>
        <p className={phone.wide}>
          An interviewer asks, you answer out loud. Then you see what worked, the one thing to
          change, and a stronger answer made from your own facts.
        </p>
        <div>
          <ButtonLink href="/prep/practice" variant="primary">
            Practice interview
          </ButtonLink>
          {canPrepare ? <Link href="/prep/new">Prepare for an interview</Link> : null}
        </div>
      </div>
      <div className={styles.dial}>
        <Dial mood="listening" seconds={82} levels={LEVELS} range={{ from: 45, to: 120 }}>
          <Icon name="mic" />
        </Dial>
      </div>
    </section>
  );
}
