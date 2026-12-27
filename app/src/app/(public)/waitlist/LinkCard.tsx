'use client';

import { useActionState, type ReactNode } from 'react';
import { Button, StatusPage, type ArtName } from '@/components/ui';
import type { LinkState } from './actions';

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
  doneArt,
  dead,
  next,
  home,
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
  doneArt?: ArtName;
  dead: Said;
  /** What to do about a link that no longer works. */
  next?: ReactNode;
  /** The way on once there is nothing left to do here. */
  home: ReactNode;
}) {
  const [state, send, isBusy] = useActionState<LinkState, FormData>(action, {});
  if (isDead || state.result !== undefined) {
    const isDone = state.result === 'done';
    const said = isDone ? done : dead;
    return (
      <div role={state.result ? 'status' : undefined}>
        <StatusPage
          title={said.title}
          art={isDone && doneArt ? doneArt : 'nothing'}
          tone={isDone ? 'good' : 'plain'}
          action={isDone ? home : (next ?? home)}
        >
          {said.body}
        </StatusPage>
      </div>
    );
  }
  return (
    <form action={send}>
      <input type="hidden" name="token" value={token} />
      <StatusPage
        title={ask.title}
        art="welcome"
        action={
          <Button type="submit" variant="primary" busy={isBusy}>
            {button}
          </Button>
        }
      >
        {ask.body}
        {details}
      </StatusPage>
    </form>
  );
}
