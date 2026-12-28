'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, SelectField } from '@/components/ui';
import type { ResumeDocument } from '../types';
import {
  DESIGN,
  designsFor,
  lookOf,
  ROLE_LABEL,
  roleFrom,
  WEB_ROLES,
  type WebLook,
  type WebRole,
} from '../web-resume/designs';
import { PageScreen } from './PageScreen';
import styles from './web-editor.module.css';

/** Every design with the person's own resume in it. One press puts it on. */
export function DesignGallery({
  document,
  look,
  onChange,
}: {
  document: ResumeDocument;
  look: WebLook;
  onChange: (look: WebLook) => void;
}) {
  const own = roleFrom(document.headline);
  const [role, setRole] = useState<WebRole | 'all'>('all');
  // The colour a person picked for a design is still there when they come back to it.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const shown = useDeferredValue(document);
  // All eight stay in reach: those made for the chosen work come first and the rest step back.
  const designs = useMemo(() => designsFor(role === 'all' ? own : role), [role, own]);
  const looks = useMemo(
    () => new Map(designs.map((design) => [design, lookOf(design, picked[design])])),
    [designs, picked],
  );
  const list = useRef<HTMLDivElement>(null);

  // On a phone the cards stand in a row: the one in use is seen, or those just asked for.
  useEffect(() => {
    const row = list.current;
    const card = row?.querySelector<HTMLElement>('label:has(input:checked)');
    if (!row || !card || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft =
      role === 'all' ? card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2 : 0;
  }, [role]);

  return (
    <section className={styles.gallery} aria-labelledby="designs-title">
      <div className={styles.galleryHead}>
        <h2 id="designs-title">Pick a design</h2>
        <SelectField
          label="Made for"
          hideLabel
          name="role"
          value={role}
          onChange={(event) =>
            setRole(WEB_ROLES.find((each) => each === event.target.value) ?? 'all')
          }
        >
          <option value="all">For any work</option>
          {WEB_ROLES.map((each) => (
            <option key={each} value={each}>
              {ROLE_LABEL[each]}
            </option>
          ))}
        </SelectField>
      </div>
      <div ref={list} className={styles.cards} role="radiogroup" aria-label="Design">
        {designs.map((design) => {
          const info = DESIGN[design];
          const isOn = look.design === design;
          return (
            <label
              key={design}
              className={styles.card}
              title={info.note}
              data-rest={(role !== 'all' && !info.roles.includes(role)) || undefined}
            >
              <input
                type="radio"
                name="design"
                value={design}
                className="visually-hidden"
                checked={isOn}
                aria-label={info.label}
                onChange={() => {
                  setPicked((now) => ({ ...now, [look.design]: look.palette }));
                  onChange(looks.get(design) ?? lookOf(design));
                }}
              />
              <span className={styles.mini} aria-hidden="true" inert>
                <PageScreen
                  document={shown}
                  look={isOn ? look : (looks.get(design) ?? lookOf(design))}
                  on="card"
                />
              </span>
              <span className={styles.name}>
                <b>{info.label}</b>
                <small>{info.roles.map((each) => ROLE_LABEL[each]).join(', ')}</small>
              </span>
              <span className={styles.tick} aria-hidden="true">
                <Icon name="check" size="sm" />
              </span>
            </label>
          );
        })}
      </div>
    </section>
  );
}

/** The colours of the design in use. */
export function Palettes({ look, onChange }: { look: WebLook; onChange: (look: WebLook) => void }) {
  return (
    <fieldset className={styles.palettes}>
      <legend className="visually-hidden">Colours</legend>
      {DESIGN[look.design].palettes.map((palette) => (
        <label key={palette.id} title={palette.label}>
          <input
            type="radio"
            name="palette"
            value={palette.id}
            className="visually-hidden"
            checked={look.palette === palette.id}
            onChange={() => onChange({ ...look, palette: palette.id })}
          />
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path fill={palette.swatch[0]} d="M12 0a12 12 0 0 1 0 24z" />
            <path fill={palette.swatch[1]} d="M12 0a12 12 0 0 0-12 12h12z" />
            <path fill={palette.swatch[2]} d="M0 12a12 12 0 0 0 12 12v-12z" />
          </svg>
          <span className="visually-hidden">{palette.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
