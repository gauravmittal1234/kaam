'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import {
  hidePathAction,
  showPathAction,
  showTipsAgainAction,
  skipTeamAction,
} from '@/app/actions/guide';
import type { ActionResult } from '@/app/actions/as-candidate';
import { reach } from '@/components/forms';
import { Button, Icon, useToast } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import styles from './path.module.css';
import { forgetClosedTips } from './TipHost';

function useGuideAction() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = (action: () => Promise<ActionResult>, done?: () => void) =>
    start(async () => {
      const result = await reach(action);
      if (!result.ok) toast(result.error);
      else done?.();
    });
  return { pending, run, toast };
}

/** Put the path away. It says where to find it again. */
export function HidePath() {
  const { pending, run, toast } = useGuideAction();
  return (
    <button
      type="button"
      className={styles.hide}
      disabled={pending}
      onClick={() =>
        run(hidePathAction, () =>
          toast('Put away. To bring it back, press your picture, then Help.', { duration: 6000 }),
        )
      }
    >
      <span className={phone.said}>Hide</span>
      <span className="visually-hidden"> Get started</span>
      <Icon name="x" size="sm" />
    </button>
  );
}

/** Not everybody has a team. The step then stops waiting, and is not ticked. */
export function SkipTeamButton() {
  const { pending, run } = useGuideAction();
  return (
    <Button variant="ghost" busy={pending} onClick={() => run(skipTeamAction)}>
      I hire alone
    </Button>
  );
}

export function ShowTipsAgain() {
  const { pending, run, toast } = useGuideAction();
  return (
    <Button
      busy={pending}
      onClick={() =>
        run(showTipsAgainAction, () => {
          forgetClosedTips();
          toast('Tips will show again as you open each page.');
        })
      }
    >
      Show tips again
    </Button>
  );
}

export function ShowPathAgain({ home }: { home: string }) {
  const { pending, run } = useGuideAction();
  const router = useRouter();
  return (
    <Button busy={pending} onClick={() => run(showPathAction, () => router.push(home))}>
      Bring back Get started
    </Button>
  );
}
