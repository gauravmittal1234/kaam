'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Where the list and a conversation show side by side. The same width as in the styles. */
const SIDE_BY_SIDE = '(min-width: 961px)';

/** Opens the newest conversation beside the list. On a phone the list is the page, so it stays. */
export function OpenNewest({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    if (window.matchMedia(SIDE_BY_SIDE).matches) router.replace(href);
  }, [href, router]);
  return null;
}
