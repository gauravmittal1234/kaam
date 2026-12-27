'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { reach } from '@/components/forms';
import { Button, Icon, useToast } from '@/components/ui';

/** Adds one place or kind of work to what they asked for, and has the matches worked out again. */
export function WidenButton({
  label,
  done,
  widen,
}: {
  label: string;
  /** Said once it is saved. */
  done: string;
  widen: () => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <Button
      size="sm"
      busy={pending}
      onClick={() =>
        start(async () => {
          const result = await reach(widen);
          toast(result.ok ? done : result.error);
          if (result.ok) router.refresh();
        })
      }
    >
      <Icon name="plus" size="sm" />
      {label}
    </Button>
  );
}
