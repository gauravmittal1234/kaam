'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { removeJobAction } from '@/app/actions/reach';
import { reach } from '@/components/forms';
import { Button, useToast } from '@/components/ui';

/** Takes a job the candidate added off their list. */
export function RemoveJobButton({ roleId, title }: { roleId: number; title: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      busy={pending}
      onClick={() =>
        start(async () => {
          const result = await reach(() => removeJobAction(roleId));
          if (!result.ok) {
            toast(result.error);
            return;
          }
          toast('Removed. Add it again to bring it back.');
          router.push('/matches');
        })
      }
    >
      Remove this job<span className="visually-hidden">: {title}</span>
    </Button>
  );
}
