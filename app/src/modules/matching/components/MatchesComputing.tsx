'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const EVERY_MS = 3000;
const GIVE_UP_AFTER = 40;

/** While matches are being worked out, look again every few seconds. Shows nothing. */
export function MatchesComputing() {
  const router = useRouter();
  useEffect(() => {
    let checks = 0;
    const timer = setInterval(() => {
      checks += 1;
      if (checks > GIVE_UP_AFTER) clearInterval(timer);
      else router.refresh();
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
