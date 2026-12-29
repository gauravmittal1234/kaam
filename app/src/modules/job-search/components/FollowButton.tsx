'use client';

import { useOptimistic, useTransition } from 'react';
import { followCompanyAction } from '@/app/actions/jobs';
import { reach } from '@/components/forms';
import { Button, Icon, useToast } from '@/components/ui';

/** Hear about a company's new jobs, or stop. The company is never told. */
export function FollowButton({
  companyId,
  name,
  isFollowed,
  size = 'md',
}: {
  companyId: number;
  name: string;
  isFollowed: boolean;
  size?: 'sm' | 'md';
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [isOn, show] = useOptimistic(isFollowed);
  return (
    <Button
      size={size}
      aria-pressed={isOn}
      busy={pending}
      onClick={() =>
        start(async () => {
          show(!isOn);
          const result = await reach(() => followCompanyAction(companyId, !isOn));
          if (!result.ok) return void toast(result.error);
          toast(
            isOn
              ? `You no longer follow ${name}.`
              : `You follow ${name}. Its new jobs show on Home. They are not told.`,
          );
        })
      }
    >
      <Icon name={isOn ? 'check' : 'bell'} size="sm" />
      {isOn ? 'Following' : 'Follow'}
      <span className="visually-hidden"> {name}</span>
    </Button>
  );
}
