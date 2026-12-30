'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** While an application is on its way the screen looks again by itself, as long as it is seen. */
export function Live({ every }: { every: number | null }) {
  const router = useRouter();
  useEffect(() => {
    if (every === null) return;
    const look = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    const timer = setInterval(look, every);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [every, router]);
  return null;
}
