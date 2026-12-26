'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import { disconnectMailboxAction, startConnectAction } from '@/app/actions/mailbox';
import { Button } from '@/components/ui';
import styles from './mailbox.module.css';

function Problem({ error }: { error: string | null }) {
  return (
    <p role="alert" className={styles.formError} hidden={!error}>
      {error}
    </p>
  );
}

/** Go to Google, and come back to `returnTo`. */
export function ConnectButton({ returnTo, children }: { returnTo: string; children: ReactNode }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        variant="primary"
        busy={pending}
        data-testid="connect-gmail"
        onClick={() => {
          setError(null);
          start(async () => {
            const result = await startConnectAction(returnTo);
            if (result.ok) window.location.assign(result.url);
            else setError(result.error);
          });
        }}
      >
        {children}
      </Button>
      <Problem error={error} />
    </>
  );
}

export function DisconnectButton({ address }: { address: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        size="sm"
        busy={pending}
        data-testid="disconnect-gmail"
        onClick={() => {
          const question =
            `Disconnect ${address}?\n\n` +
            'Rolish stops sending from it and deletes the text of every reply it read there. ' +
            'Your tracker keeps its stages and what you sent. The emails stay in your Gmail.';
          if (!window.confirm(question)) return;
          setError(null);
          start(async () => {
            const result = await disconnectMailboxAction();
            if (!result.ok) {
              setError(result.error);
              return;
            }
            const note = result.result === 'not_told' ? 'not_told' : 'disconnected';
            router.replace(`/preferences?gmail=${note}`);
            router.refresh();
          });
        }}
      >
        Disconnect
      </Button>
      <Problem error={error} />
    </>
  );
}
