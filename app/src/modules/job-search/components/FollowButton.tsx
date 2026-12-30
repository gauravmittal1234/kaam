'use client';

import { useOptimistic, useTransition } from 'react';
import { followCompanyAction } from '@/app/actions/jobs';
import { reach } from '@/components/forms';
import { Button, Icon, Short, useToast, Wide } from '@/components/ui';
import { shownName } from '@/lib/shown-name';

/** Hear about a company's new jobs, or stop. The company is never told. */
export function FollowButton({
  companyId,
  name,
  isFollowed,
  size = 'md',
  isMark = false,
}: {
  companyId: number;
  name: string;
  isFollowed: boolean;
  size?: 'sm' | 'md';
  /** In a list on a phone it is a bell alone, and full when they follow. */
  isMark?: boolean;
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
              ? `You no longer follow ${shownName(name)}.`
              : `You follow ${shownName(name)}. Its new jobs show on Home. They are not told.`,
          );
        })
      }
    >
      {isOn && isMark ? (
        <>
          <Wide>
            <Icon name="check" size="sm" />
          </Wide>
          <Short>
            <Icon name="bell" size="sm" />
          </Short>
        </>
      ) : (
        <Icon name={isOn ? 'check' : 'bell'} size="sm" />
      )}
      {isOn ? 'Following' : 'Follow'}
      <span className="visually-hidden"> {shownName(name)}</span>
    </Button>
  );
}
