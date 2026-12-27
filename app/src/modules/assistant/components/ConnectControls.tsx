'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type KeyboardEvent } from 'react';
import { removeConnectionAction } from '@/app/actions/assistant';
import { Button, Icon, useToast } from '@/components/ui';
import styles from './assistant.module.css';
import { SETUPS } from './setup';

function useCopy() {
  const toast = useToast();
  return async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      toast('Your browser did not allow copying. Select the text and copy it yourself.');
    }
  };
}

/** A value to copy: the server address on white, a command on ink. */
export function CopyLine({
  value,
  what,
  look = 'address',
}: {
  value: string;
  what: string;
  look?: 'address' | 'command';
}) {
  const copy = useCopy();
  return (
    <div className={look === 'command' ? styles.command : styles.address}>
      <code data-testid={`copy-${look}`}>{value}</code>
      <Button
        size="sm"
        aria-label={`Copy the ${what.toLowerCase()}`}
        onClick={() => copy(value, what)}
      >
        <Icon name="copy" size="sm" />
        Copy
      </Button>
    </div>
  );
}

export function Prompt({ text }: { text: string }) {
  const copy = useCopy();
  return (
    <button type="button" className={styles.prompt} onClick={() => copy(text, 'Question')}>
      <span>{text}</span>
      <Icon name="copy" size="sm" />
      <span className="visually-hidden">Copy this question</span>
    </button>
  );
}

/** Pick an assistant and see its own steps. */
export function SetupSteps({ address, isLocal }: { address: string; isLocal: boolean }) {
  const id = useId();
  const [key, setKey] = useState(isLocal ? 'claude-code' : 'claude');
  const setup = SETUPS.find((one) => one.key === key) ?? SETUPS[0]!;
  const steps = (list: string[], start = 1) => (
    <ol className={styles.steps} start={start}>
      {list.map((step, index) => (
        <li key={step}>
          <span className={styles.number} aria-hidden="true">
            {start + index}
          </span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
  // Left and right move between tabs, as in any tab list.
  const move = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = SETUPS.findIndex((one) => one.key === key);
    const next = SETUPS[(at + step + SETUPS.length) % SETUPS.length]!;
    setKey(next.key);
    document.getElementById(`${id}-${next.key}`)?.focus();
  };
  return (
    <>
      <div className={styles.tabs} role="tablist" aria-label="Your assistant" onKeyDown={move}>
        {SETUPS.map((one) => (
          <button
            key={one.key}
            type="button"
            role="tab"
            id={`${id}-${one.key}`}
            aria-selected={one.key === key}
            aria-controls={`${id}-steps`}
            tabIndex={one.key === key ? 0 : -1}
            onClick={() => setKey(one.key)}
          >
            {one.name}
          </button>
        ))}
      </div>
      <div
        className={styles.setup}
        role="tabpanel"
        id={`${id}-steps`}
        aria-labelledby={`${id}-${key}`}
      >
        {isLocal && setup.needsPublicAddress ? (
          <p className={styles.warn} role="status">
            <Icon name="alert" size="sm" />
            <span>
              {setup.name} runs on its maker’s servers, so it cannot reach the address above, which
              is on this computer. These steps work once Rolish is on a public https address.
            </span>
          </p>
        ) : null}
        <div className={styles.field} data-testid="setup-steps">
          {steps(setup.steps)}
          {setup.command ? (
            <CopyLine value={setup.command(address)} what="Command" look="command" />
          ) : null}
          {setup.then ? steps(setup.then, setup.steps.length + 1) : null}
        </div>
        <p className={styles.small}>
          {setup.plan} Steps read in {setup.name}’s public documentation in December 2026; its menus
          may have changed since.
        </p>
      </div>
    </>
  );
}

export function RemoveConnection({ connectionId, name }: { connectionId: number; name: string }) {
  const router = useRouter();
  const toast = useToast();
  const [isAsking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!isAsking) {
    return (
      <Button size="sm" aria-label={`Disconnect ${name}`} onClick={() => setAsking(true)}>
        Disconnect
      </Button>
    );
  }
  const remove = () =>
    start(async () => {
      setError(null);
      const result = await removeConnectionAction(connectionId).catch(() => ({
        ok: false as const,
        error: 'That did not reach Rolish. Check your connection and try again.',
      }));
      if (!result.ok) return setError(result.error);
      toast(`${name} disconnected. Its drafts stay in Rolish.`);
      router.refresh();
    });
  return (
    <div className={styles.confirm} role="group" aria-label={`Disconnect ${name}?`}>
      <p className={styles.small}>
        It stops working at once. Drafts it saved stay. To use it again you connect again.
      </p>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.buttons}>
        <Button size="sm" disabled={pending} onClick={() => setAsking(false)}>
          Keep
        </Button>
        <Button size="sm" variant="danger" busy={pending} onClick={remove} autoFocus>
          Disconnect now
        </Button>
      </div>
    </div>
  );
}
