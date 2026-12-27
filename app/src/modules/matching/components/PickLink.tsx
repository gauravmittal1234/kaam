'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

/** From this width the job opens beside the list. The same number is in jobs.module.css. */
export const PANE_FROM = '(min-width: 1100px)';

/**
 * The title of a job in the list. It leads to the page of the job; where there is room, a
 * plain click opens the job beside the list instead. Back returns to the
 * job before it. A new tab always gets the page.
 */
export function PickLink({
  href,
  paneHref,
  isPicked,
  children,
}: {
  href: string;
  paneHref: string;
  isPicked: boolean;
  children: string;
}) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  return (
    <Link
      href={href}
      data-pick
      aria-current={isPicked ? 'true' : undefined}
      aria-busy={isPending || undefined}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (!window.matchMedia(PANE_FROM).matches) return;
        event.preventDefault();
        start(() => router.push(paneHref, { scroll: false }));
      }}
    >
      {children}
    </Link>
  );
}
