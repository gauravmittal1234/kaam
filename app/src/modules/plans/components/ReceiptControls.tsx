'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { ActionResult } from '@/app/actions/as-candidate';
import { Problem, useRun } from '@/components/forms';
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
  const { pending, error, run } = useRun();
  return (
    <>
      <Button size="sm" busy={pending} onClick={() => run(() => ask(passId))}>
        Ask for a refund
      </Button>
      <Problem error={error} />
    </>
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
