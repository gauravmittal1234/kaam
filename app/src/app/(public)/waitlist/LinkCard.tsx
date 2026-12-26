'use client';

import { useActionState, type ReactNode } from 'react';
import { Button, Card, CardBody, CardHeader } from '@/components/ui';
import type { LinkState } from './actions';
import styles from './waitlist.module.css';

interface Said {
  title: string;
  body: ReactNode;
}

/** One question with one button. Works without JavaScript: it is a plain form. */
export function LinkCard({
  action,
  token,
  isDead,
  ask,
  details,
  button,
  done,
  dead,
}: {
  action: (previous: LinkState, formData: FormData) => Promise<LinkState>;
  token: string;
  /** Nothing goes with the link now. What a press has just done is said all the same. */
  isDead: boolean;
  ask: Said;
  /** Shown between the question and the button. */
  details?: ReactNode;
  button: string;
  done: Said;
  dead: Said;
}) {
  const [state, send, isBusy] = useActionState<LinkState, FormData>(action, {});
  const isOver = isDead || state.result !== undefined;
  const shown = state.result === 'done' ? done : isOver ? dead : ask;
  return (
    <Card>
      <CardHeader level={1} title={shown.title} />
      <CardBody>
        <div className={styles.stack} role={state.result ? 'status' : undefined}>
          <p>{shown.body}</p>
          {isOver ? null : details}
          {isOver ? null : (
            <form action={send}>
              <input type="hidden" name="token" value={token} />
              <Button type="submit" variant="primary" busy={isBusy}>
                {button}
              </Button>
            </form>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
