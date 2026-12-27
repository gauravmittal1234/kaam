'use client';

import { ACCENT_LABEL, RESUME_ACCENTS, type ResumeAccent } from '../types';
import styles from './resume.module.css';

/** The four colours a resume comes in. */
export function Accents({
  accent: current,
  onChange,
}: {
  accent: ResumeAccent;
  onChange: (accent: ResumeAccent) => void;
}) {
  return (
    <fieldset className={styles.accents}>
      <legend className="visually-hidden">Colour</legend>
      {RESUME_ACCENTS.map((accent) => (
        <label key={accent} title={ACCENT_LABEL[accent]}>
          <input
            type="radio"
            name="accent"
            value={accent}
            className="visually-hidden"
            checked={current === accent}
            onChange={() => onChange(accent)}
          />
          <span className={styles[accent]} aria-hidden="true" />
          <span className="visually-hidden">{ACCENT_LABEL[accent]}</span>
        </label>
      ))}
    </fieldset>
  );
}
