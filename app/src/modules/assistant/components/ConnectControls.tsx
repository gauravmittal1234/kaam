'use client';

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { removeConnectionAction } from '@/app/actions/assistant';
import { ConfirmButton } from '@/components/forms';
import { Button, ButtonLink, Icon, Popover, useToast } from '@/components/ui';
import { TOOL_LABELS } from '../constants';
import styles from './assistant.module.css';
import { EXAMPLES, SETUPS, stepsMail, type Setup } from './setup';

function useCopy() {
  const toast = useToast();
  return async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
      return true;
    } catch {
      toast('Your browser did not allow copying. Select the text and copy it yourself.');
      return false;
    }
  };
}

/** The one thing to copy: the server address, or the command that holds it. */
function CopyLine({
  value,
  what,
  look,
}: {
  value: string;
  what: string;
  look: 'address' | 'command';
}) {
  const copy = useCopy();
  const [isCopied, setCopied] = useState(false);
  return (
    <div className={styles.copy} data-look={look}>
      <code data-testid={`copy-${look}`}>{value}</code>
      <Button
        variant="primary"
        aria-label={`Copy the ${what.toLowerCase()}`}
        onClick={async () => setCopied(await copy(value, what))}
      >
        <Icon name={isCopied ? 'check' : 'copy'} size="sm" />
        {isCopied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}

/**
 * On a phone, before the steps: they are done on a computer. The button opens the person's own
 * mail app with the steps in a message to themselves. Rolish sends nothing.
 */
export function OnComputer({ address, email }: { address: string; email: string }) {
  return (
    <div className={styles.onComputer}>
      <p>
        <b>Set this up on a computer</b>
        Your assistant’s settings are there. Mail yourself the steps and open them on it.
      </p>
      <ButtonLink href={stepsMail(address, email)} variant="primary">
        <Icon name="send" size="sm" />
        Send me the steps
      </ButtonLink>
    </div>
  );
}

/** The two most people have, and the two that are used from a terminal. */
const inTerminal = (setup: Setup) => setup.command !== undefined;

/** Pick the assistant by its tile and see only its own steps. */
export function SetupSteps({ address, isLocal }: { address: string; isLocal: boolean }) {
  const id = useId();
  const [key, setKey] = useState<Setup['key']>('claude');
  const setup = SETUPS.find((one) => one.key === key) ?? SETUPS[0]!;
  const isTerminal = inTerminal(setup);
  const shown = SETUPS.filter((one) => inTerminal(one) === isTerminal);
  const others = SETUPS.filter((one) => inTerminal(one) !== isTerminal);
  // Left and right move between tabs, as in any tab list.
  const move = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = shown.findIndex((one) => one.key === key);
    const next = shown[(at + step + shown.length) % shown.length]!;
    setKey(next.key);
    document.getElementById(`${id}-${next.key}`)?.focus();
  };
  const line = setup.command ? (
    <CopyLine key={key} value={setup.command(address)} what="Command" look="command" />
  ) : (
    <CopyLine key={key} value={address} what="Server address" look="address" />
  );
  const steps: ReactNode[] = setup.command
    ? [
        <div key="command">
          {setup.steps[0]}
          {line}
        </div>,
        ...(setup.then ?? []),
      ]
    : [
        <div key="address">
          Copy the address of Rolish:
          {line}
        </div>,
        ...setup.steps,
      ];
  return (
    <>
      <div className={styles.tiles} role="tablist" aria-label="Your assistant" onKeyDown={move}>
        {shown.map((one) => (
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
            <Glyph of={one.key} />
            {one.name}
          </button>
        ))}
      </div>
      <div
        key={key}
        className={styles.setup}
        role="tabpanel"
        id={`${id}-steps`}
        aria-labelledby={`${id}-${key}`}
      >
        <div className={styles.needs}>
          <span>{setup.needs}</span>

          <Popover isIconOnly label={`About ${setup.name}`}>
            <p>{setup.plan}</p>
            <p>
              Steps read in {setup.name}’s public documentation in December 2026; its menus may have
              changed since.
            </p>
          </Popover>
        </div>
        <ol className={styles.steps} data-testid="setup-steps">
          {steps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
        {isLocal && setup.needsPublicAddress ? (
          <p className={styles.warn} role="status">
            <Icon name="alert" size="sm" />
            <span>
              {setup.name} runs on its maker’s servers, so it cannot reach the address above, which
              is on this computer. These steps work once Rolish is on a public https address.
            </span>
          </p>
        ) : null}
      </div>
      <button type="button" className={styles.elsewhere} onClick={() => setKey(others[0]!.key)}>
        Use {others.map((one) => one.name).join(' or ')} instead
        <Icon name="next" size="sm" />
      </button>
    </>
  );
}

/** Our own signs for the kinds of assistant. Not their makers' logos. */
export function Glyph({ of }: { of: Setup['key'] | 'app' }) {
  return (
    <svg className={styles.glyph} data-of={of} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="10" />
      {of === 'claude' ? (
        <path d="M20 10v20M10 20h20M13 13l14 14M27 13L13 27" />
      ) : of === 'claude-code' ? (
        <path d="M12 14l6 6-6 6M21 27h8" />
      ) : of === 'codex' ? (
        <path d="M16 13l-6 7 6 7M24 13l6 7-6 7" />
      ) : of === 'chatgpt' ? (
        <path d="M12 12h16a2 2 0 012 2v10a2 2 0 01-2 2h-8l-5 5v-5h-3a2 2 0 01-2-2V14a2 2 0 012-2zM16 19h8" />
      ) : (
        <path d="M16 9v6M24 9v6M12 15h16v4a8 8 0 01-16 0v-4zM20 27v5" />
      )}
    </svg>
  );
}

/** What it is like: a question, what the assistant looked at, and the answer. Made up, and says so. */
export function ExampleChat() {
  const copy = useCopy();
  const [at, setAt] = useState(0);
  const example = EXAMPLES[at]!;
  return (
    <div className={styles.example}>
      <div className={styles.chat} key={at}>
        <p className={styles.tag}>Example</p>
        <p className={styles.asked}>{example.question}</p>
        <p className={styles.looked}>
          <Icon name="check" size="sm" />
          {TOOL_LABELS[example.tool]}
        </p>
        <p className={styles.answered}>{example.answer}</p>
      </div>
      <div className={styles.examples}>
        <div role="group" aria-label="Examples">
          {EXAMPLES.map((one, index) => (
            <button
              key={one.short}
              type="button"
              aria-pressed={index === at}
              onClick={() => setAt(index)}
            >
              {one.short}
            </button>
          ))}
        </div>
        <Button size="sm" variant="quiet" onClick={() => copy(example.question, 'Question')}>
          <Icon name="copy" size="sm" />
          Copy this question
        </Button>
      </div>
    </div>
  );
}

export function RemoveConnection({ connectionId, name }: { connectionId: number; name: string }) {
  const toast = useToast();
  return (
    <ConfirmButton
      label={
        <>
          Disconnect<span className="visually-hidden"> {name}</span>
        </>
      }
      title={`Disconnect ${name}?`}
      question="It stops working at once. Drafts it saved stay in Rolish. To use it again you connect again."
      confirmLabel="Disconnect now"
      keepLabel="Keep"
      variant="outline"
      isDestructive
      action={async () => {
        const result = await removeConnectionAction(connectionId);
        if (result.ok) toast(`${name} disconnected. Its drafts stay in Rolish.`);
        return result;
      }}
    />
  );
}
