'use client';

import { useState } from 'react';
import { CANDIDATE_VISIBLE_STAGES, STAGE_LABEL, STAGE_NOTICE } from '../types';
import styles from './how.module.css';

type Told = keyof typeof STAGE_NOTICE;

/** Choose a stage and read what the candidate reads: the same words the real page sends. */
export function ToldPicker() {
  const [stage, setStage] = useState<Told>('shortlisted');
  return (
    <div className={styles.told}>
      <div role="group" aria-label="Move somebody to">
        {(CANDIDATE_VISIBLE_STAGES as Told[]).map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={each === stage}
            onClick={() => setStage(each)}
          >
            {STAGE_LABEL[each]}
          </button>
        ))}
      </div>
      <div className={styles.letter} aria-live="polite">
        <small>The candidate reads</small>
        <p key={stage}>{STAGE_NOTICE[stage]}</p>
      </div>
    </div>
  );
}
