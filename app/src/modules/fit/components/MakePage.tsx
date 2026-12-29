'use client';

import { useRouter } from 'next/navigation';
import { makeFitPageAction } from '@/app/actions/fit';
import { Problem, useRun } from '@/components/forms';
import {
  Button,
  ButtonLink,
  Icon,
  useToast,
  type ButtonSize,
  type ButtonVariant,
} from '@/components/ui';
import styles from './fit-editor.module.css';

/** One press: the posting is read beside their work, and the page is there to look over. */
export function MakePageButton({
  roleId,
  pageId,
  variant = 'ghost',
  size = 'md',
}: {
  roleId: number;
  /** They made one before: the button goes to it. */
  pageId: number | null;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const words = 'Your page for this job';
  if (pageId !== null) {
    return (
      <ButtonLink href={`/job-pages/${pageId}`} variant={variant} size={size}>
        {words}
      </ButtonLink>
    );
  }
  return (
    <span className={styles.make}>
      <Button
        variant={variant}
        size={size}
        busy={pending}
        onClick={() =>
          run(
            () => makeFitPageAction(roleId),
            ({ pageId: made }) => router.push(`/job-pages/${made}`),
          )
        }
      >
        {pending ? 'Reading the posting beside your work' : words}
      </Button>
      <Problem error={error} />
    </span>
  );
}

/** Beside a message that is about to be sent: a link that can go with it. */
export function PageForJobLine({
  roleId,
  id,
  url,
}: {
  roleId: number;
  id: number | null;
  url: string | null;
}) {
  const toast = useToast();
  return (
    <div className={styles.notice} data-testid="fit-line">
      <span>
        {url
          ? 'Your page for this job is up. Add its link to any of these.'
          : 'A page that answers their posting line by line can go with any of these.'}
      </span>
      {url ? (
        <Button
          size="sm"
          onClick={() =>
            void navigator.clipboard.writeText(url).then(
              () => toast('Link copied.'),
              () => toast('Your browser did not allow it. Open the page and copy the link there.'),
            )
          }
        >
          <Icon name="copy" size="sm" />
          Copy its link
        </Button>
      ) : (
        <MakePageButton roleId={roleId} pageId={id} variant="outline" size="sm" />
      )}
    </div>
  );
}
