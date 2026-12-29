'use client';

import { useActionState, useState } from 'react';
import { reach } from '@/components/forms';
import { Button, Field, Icon, StatusPage, type IconName } from '@/components/ui';
import { askForInviteAction, removeAddressAction, type AskState } from './actions';
import styles from './invite.module.css';

const SIDES: { value: string; name: string; text: string; icon: IconName }[] = [
  { value: 'candidate', name: 'Looking for work', text: 'Find jobs and pitch', icon: 'briefcase' },
  { value: 'hiring', name: 'Hiring', text: 'Post roles, meet people', icon: 'people' },
];

/** Sends a form and keeps what was typed. A problem goes away once the person changes something. */
function useAsk(action: typeof askForInviteAction, as: string) {
  const [state, send, isBusy] = useActionState(
    async (previous: AskState, form: FormData): Promise<AskState> => {
      const result = await reach(() => action(previous, form));
      return 'isUnreached' in result
        ? {
            sentTo: null,
            error: result.error,
            typed: { email: String(form.get('email')), as: String(form.get('as')) },
          }
        : result;
    },
    { sentTo: null, error: null, typed: { email: '', as } },
  );
  const [changed, setChanged] = useState<AskState | null>(null);
  return {
    state,
    send,
    isBusy,
    error: changed === state ? null : state.error,
    onInput: () => setChanged(state),
  };
}

/** A field people do not see. A program that fills in every field gives itself away. */
const Trap = () => (
  <div className={styles.trap} aria-hidden="true">
    <label>
      Leave this empty
      <input name="website" tabIndex={-1} autoComplete="off" />
    </label>
  </div>
);

const isAboutBox = (error: string | null) => Boolean(error?.startsWith('Tick'));

export function InviteForm({
  startAs,
  notice,
}: {
  startAs: 'candidate' | 'hiring';
  notice: { version: string; agree: string };
}) {
  const { state, send, isBusy, error, onInput } = useAsk(askForInviteAction, startAs);
  if (state.sentTo) {
    return (
      <div role="status">
        <StatusPage
          title="Check your email"
          art="messages"
          other="Nothing after a few minutes? Look in spam."
        >
          Open the link we sent to <b>{state.sentTo}</b> and press the button there. Until you do,
          we count it as no request, and delete it after 2 days.
        </StatusPage>
      </div>
    );
  }
  return (
    <form action={send} onInput={onInput} className={styles.form} noValidate>
      <fieldset className={styles.sides}>
        <legend>You are</legend>
        <div>
          {SIDES.map((side) => (
            <label key={side.value}>
              <input
                type="radio"
                name="as"
                value={side.value}
                defaultChecked={state.typed.as === side.value}
              />
              <Icon name={side.icon} />
              <b>{side.name}</b>
              <span>{side.text}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={state.typed.email}
        error={isAboutBox(error) ? null : error}
        required
      />
      <Trap />
      <input type="hidden" name="notice" value={notice.version} />
      <div>
        <label className={styles.tick}>
          <input
            type="checkbox"
            name="agree"
            value="yes"
            required
            aria-invalid={isAboutBox(error) || undefined}
            aria-describedby={isAboutBox(error) ? 'agree-error' : undefined}
          />
          <span>{notice.agree}</span>
        </label>
        {isAboutBox(error) ? (
          <p id="agree-error" role="alert" className={styles.problem}>
            {error}
          </p>
        ) : null}
      </div>
      <Button type="submit" variant="primary" block busy={isBusy}>
        Ask for an invite
      </Button>
    </form>
  );
}

export function RemoveForm() {
  const { state, send, isBusy, error, onInput } = useAsk(removeAddressAction, '');
  if (state.sentTo) {
    return (
      <div role="status">
        <StatusPage title="Check your email" art="messages">
          If we hold <b>{state.sentTo}</b>, a link is on its way to it. Open it and press the button
          there, and the address is deleted.
        </StatusPage>
      </div>
    );
  }
  return (
    <form action={send} onInput={onInput} className={styles.form} noValidate>
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={state.typed.email}
        error={error}
        required
      />
      <Trap />
      <Button type="submit" variant="primary" block busy={isBusy}>
        Send me the link
      </Button>
    </form>
  );
}
