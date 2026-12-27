'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import { disconnectMailboxAction, startConnectAction } from '@/app/actions/mailbox';
import { reach } from '@/components/forms';
import { Button, Dialog } from '@/components/ui';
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
            const result = await reach(() => startConnectAction(returnTo));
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

/** Asks first, in a dialog that says what is lost. */
export function DisconnectButton({ address }: { address: string }) {
  const router = useRouter();
  const [isAsking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setAsking(false);
    setError(null);
  };
  const disconnect = () => {
    setError(null);
    start(async () => {
      const result = await reach(disconnectMailboxAction);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAsking(false);
      const note = result.result === 'not_told' ? 'not_told' : 'disconnected';
      router.replace(`/preferences?gmail=${note}`);
      router.refresh();
    });
  };
  return (
    <>
      <Button
        size="sm"
        aria-haspopup="dialog"
        data-testid="disconnect-gmail"
        onClick={() => setAsking(true)}
      >
        Disconnect
      </Button>
      <Dialog
        isAlert
        size="small"
        title={`Disconnect ${address}?`}
        isOpen={isAsking}
        isLocked={pending}
        onClose={close}
        actions={
          <>
            <Button variant="danger" busy={pending} onClick={disconnect}>
              Disconnect Gmail
            </Button>
            <Button variant="quiet" data-autofocus disabled={pending} onClick={close}>
              Keep it
            </Button>
          </>
        }
      >
        <p>
          Rolish stops sending from it and deletes the text of every reply it read there. Your
          tracker keeps its stages and what you sent. The emails stay in your Gmail.
        </p>
        <Problem error={error} />
      </Dialog>
    </>
  );
}
