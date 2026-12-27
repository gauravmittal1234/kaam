'use client';

import { useActionState, type ReactNode } from 'react';
import { MessagePage } from '@/components/forms/MessagePage';
import { Button, Card, CardBody, Frame, PageHeader } from '@/components/ui';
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
  if (isDead || state.result !== undefined) {
    const isDone = state.result === 'done';
    const said = isDone ? done : dead;
    return (
      <div role={state.result ? 'status' : undefined}>
        <MessagePage
          title={said.title}
          icon={isDone ? 'check' : 'link'}
          tone={isDone ? 'good' : 'plain'}
        >
          {said.body}
        </MessagePage>
      </div>
    );
  }
  return (
    <Frame kind="single">
      <PageHeader title={ask.title} />
      <Card>
        <CardBody className={styles.ask}>
          <p>{ask.body}</p>
          {details}
          <form action={send}>
            <input type="hidden" name="token" value={token} />
            <Button type="submit" variant="primary" busy={isBusy}>
              {button}
            </Button>
          </form>
        </CardBody>
      </Card>
    </Frame>
  );
}
