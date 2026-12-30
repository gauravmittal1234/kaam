'use client';

import { useOptimistic, useTransition } from 'react';
import { followCompanyAction } from '@/app/actions/jobs';
import { reach } from '@/components/forms';
import { Button, Icon, useToast } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import styles from './follow.module.css';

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
      className={styles.follow}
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
      <Icon name="bell" size="sm" isSolid={isOn} />
      {isOn ? 'Following' : 'Follow'}
      <span className="visually-hidden"> {shownName(name)}</span>
    </Button>
  );
}
