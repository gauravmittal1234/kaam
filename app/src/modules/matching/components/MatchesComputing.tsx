'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import styles from './JobsUpdating.module.css';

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
    // Most lists are ready within a second or two.
    const soon = setTimeout(() => router.refresh(), 1000);
    return () => {
      clearInterval(timer);
      clearTimeout(soon);
    };
  }, [router]);
  return null;
}

/**
 * Above jobs that are about to change, as after a new city: until then they are still the ones
 * for the old wishes, and must not pass for the answer to the new ones.
 */
export function JobsUpdating() {
  return (
    <p role="status" className={styles.updating} data-testid="jobs-updating">
      <MatchesComputing />
      <i aria-hidden="true" />
      Updating your jobs. This takes a few seconds.
    </p>
  );
}
