'use client';

import { useEffect, useState } from 'react';
import { Button, SuccessMark } from '@/components/ui';
import { reach } from '@/components/forms';
import { finishPathAction } from '@/app/actions/guide';
import styles from './path.module.css';

const SPARKS = 10;

/** Shown once, when the last step is done. Seeing it is what ends the path for good. */
export function PathFinished({ children }: { children: string }) {
  const [isClosed, setClosed] = useState(false);
  useEffect(() => {
    void reach(finishPathAction);
  }, []);
  if (isClosed) return null;
  return (
    <section
      className={styles.finished}
      data-edge
      data-testid="path-finished"
      aria-label="Get started"
    >
      <span className={styles.burst}>
        <SuccessMark />
        {Array.from({ length: SPARKS }, (_, index) => (
          <i key={index} aria-hidden="true" />
        ))}
      </span>
      <div>
        <h2>You know your way around</h2>
        <p>{children}</p>
      </div>
      <Button variant="ghost" onClick={() => setClosed(true)}>
        Close
      </Button>
    </section>
  );
}
