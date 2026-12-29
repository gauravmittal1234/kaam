'use client';

import { useRouter } from 'next/navigation';
import { decideVouchAction } from '@/app/actions/growth';
import { ConfirmButton, Problem, useRun } from '@/components/forms';
import { Button, useToast } from '@/components/ui';
import type { Saw } from '../vouch-rules';
import { VouchNote } from './VouchNote';
import styles from './vouch.module.css';

export interface OwnVouchItem {
  id: number;
  companyName: string;
  kind: string;
  line: string;
  saw: Saw[];
  mayNameCompany: boolean;
  status: 'waiting' | 'shown' | 'hidden';
}

/** What a team wrote about you, and whether other teams see it. Nothing shows until you say so. */
export function OwnVouches({
  items,
  isFindable,
}: {
  items: OwnVouchItem[];
  /** Whether they can be found at all: a shown one is seen in Find people only then. */
  isFindable: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <section className={styles.own} aria-labelledby="own-vouches" data-testid="own-vouches">
      <header>
        <h2 id="own-vouches">
          {items.length === 1 ? 'A hiring team vouched for you' : 'Hiring teams vouched for you'}
        </h2>
        <p>
          They did not move forward with you, and they want the next team to know what they saw. You
          decide whether it shows.
        </p>
      </header>
      <ul>
        {items.map((item) => (
          <Item key={item.id} item={item} isFindable={isFindable} />
        ))}
      </ul>
    </section>
  );
}

function Item({ item, isFindable }: { item: OwnVouchItem; isFindable: boolean }) {
  const { run, isPending, problem } = useRun();
  const toast = useToast();
  const router = useRouter();
  const decide = (decision: 'show' | 'hide') =>
    void run(
      () => decideVouchAction(item.id, decision),
      () => {
        toast(decision === 'show' ? 'Other hiring teams can see it' : 'Nobody else sees it');
        router.refresh();
      },
    );
  const isShown = item.status === 'shown';
  return (
    <li>
      <VouchNote
        kind={item.kind}
        companyName={item.mayNameCompany ? item.companyName : null}
        line={item.line}
        saw={item.saw}
      />
      <div>
        <p>
          <b>From {item.companyName}.</b>{' '}
          {item.mayNameCompany
            ? 'They said that their name may be shown.'
            : 'Other teams see only the kind of company.'}{' '}
          {isShown
            ? isFindable
              ? 'It shows on your entry in Find people and with pitches that reach a team on Rolish.'
              : 'It shows with pitches that reach a team on Rolish.'
            : 'Nobody else sees it now.'}
        </p>
        <Problem>{problem}</Problem>
        <div className={styles.do}>
          <Button
            variant={isShown ? 'outline' : 'primary'}
            busy={isPending}
            onClick={() => decide(isShown ? 'hide' : 'show')}
          >
            {isShown ? 'Stop showing it' : 'Show it to other teams'}
          </Button>
          {item.status === 'waiting' ? (
            <Button variant="ghost" disabled={isPending} onClick={() => decide('hide')}>
              Keep it to myself
            </Button>
          ) : null}
          <ConfirmButton
            label="Remove"
            title="Remove this vouch?"
            confirmLabel="Remove it"
            onConfirm={() => decideVouchAction(item.id, 'remove')}
          >
            The words are deleted for good. The team can see that you removed it.
          </ConfirmButton>
        </div>
      </div>
    </li>
  );
}
