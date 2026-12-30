'use client';

import { useEffect, useState } from 'react';
import { ButtonLink } from '@/components/ui';
import styles from './SharedJob.module.css';

/** On a phone, the way to the form while it is out of sight. With the form there it is gone. */
export function ApplyBar({ form }: { form: string }) {
  const [isThere, setIsThere] = useState(false);
  useEffect(() => {
    const place = document.getElementById(form);
    if (!place || typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver(
      ([entry]) => setIsThere(entry?.isIntersecting ?? false),
      // As high as the bar itself: what is under it is not in sight yet.
      { rootMargin: '0px 0px -72px 0px' },
    );
    watch.observe(place);
    return () => watch.disconnect();
  }, [form]);
  return (
    <div className={styles.bar} hidden={isThere} data-testid="apply-bar">
      <ButtonLink href={`#${form}`} variant="primary" block>
        Apply
      </ButtonLink>
    </div>
  );
}
