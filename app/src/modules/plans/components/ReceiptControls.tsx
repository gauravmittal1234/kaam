'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { ActionResult } from '@/app/actions/as-candidate';
import { ConfirmButton, reach } from '@/components/forms';
import { Button } from '@/components/ui';

export function PrintButton() {
  return <Button onClick={() => window.print()}>Print or save</Button>;
}

export function AskRefund({
  passId,
  ask,
}: {
  passId: number;
  ask: (passId: unknown) => Promise<ActionResult>;
}) {
  return (
    <ConfirmButton
      label="Ask for a refund"
      title="Ask for your money back?"
      question="A person at Rolish reads it and answers by email. The pass stays on until then. You cannot take the question back here."
      confirmLabel="Ask for a refund"
      keepLabel="Not now"
      action={() => reach(() => ask(passId))}
    />
  );
}

/** Reads the page again now and then for a few minutes, while the payment is looked for. */
export function KeepLooking() {
  const router = useRouter();
  useEffect(() => {
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tries > 30) clearInterval(timer);
      else router.refresh();
    }, 6000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
