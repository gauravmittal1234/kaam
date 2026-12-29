'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/ui';
import type { ResumeDocument } from '../types';
import {
  DESIGN,
  designsFor,
  lookOf,
  ROLE_LABEL,
  roleFrom,
  WEB_ROLES,
  type WebDesign,
  type WebLook,
  type WebRole,
} from '../web-resume/designs';
import { PageScreen } from './PageScreen';
import styles from './web-editor.module.css';

/**
 * Every design with the person's own resume in it. Pointing at one plays it from top to end; one
 * press puts it on.
 */
export function DesignGallery({
  document,
  look,
  onChange,
}: {
  document: ResumeDocument;
  look: WebLook;
  /** `isPressed`: chosen with a finger or a mouse, so the screen may go to where it is shown. */
  onChange: (look: WebLook, isPressed: boolean) => void;
}) {
  const own = roleFrom(document.headline);
  const [role, setRole] = useState<WebRole | 'all'>('all');
  const [isOpen, setIsOpen] = useState(false);
  // The colour a person picked for a design is still there when they come back to it.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const shown = useDeferredValue(document);
  const designs = useMemo(
    () =>
      designsFor(role === 'all' ? own : role).filter(
        (design) => role === 'all' || DESIGN[design].roles.includes(role),
      ),
    [role, own],
  );
  const row = useRef<HTMLDivElement>(null);
  const wasPressed = useRef(false);

  // The one in use is in sight when the screen opens.
  useEffect(() => {
    const list = row.current;
    const card = list?.querySelector<HTMLElement>('label:has(input:checked)');
    if (!list || !card || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft = card.offsetLeft - (list.clientWidth - card.offsetWidth) / 2;
  }, []);
  const turn = (way: 1 | -1) =>
    row.current?.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: 'smooth' });

  return (
    <section
      className={styles.gallery}
      aria-labelledby="designs-title"
      data-open={isOpen || undefined}
    >
      <div className={styles.galleryHead}>
        <h2 id="designs-title">Try another design</h2>
        <div className={styles.roles} role="group" aria-label="Made for">
          {(['all', ...WEB_ROLES] as const).map((each) => (
            <button
              key={each}
              type="button"
              aria-pressed={role === each}
              onClick={() => {
                setRole(each);
                row.current?.scrollTo({ left: 0 });
              }}
            >
              {each === 'all' ? 'All' : ROLE_LABEL[each]}
            </button>
          ))}
        </div>
        <div className={styles.turns}>
          {isOpen ? null : (
            <>
              <button type="button" aria-label="Earlier designs" onClick={() => turn(-1)}>
                <Icon name="back" size="sm" />
              </button>
              <button type="button" aria-label="More designs" onClick={() => turn(1)}>
                <Icon name="next" size="sm" />
              </button>
            </>
          )}
          <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
            {isOpen ? 'Show in a row' : 'See all'}
          </button>
        </div>
      </div>
      <div
        ref={row}
        className={styles.cards}
        role="radiogroup"
        aria-label="Design"
        onPointerDown={() => (wasPressed.current = true)}
        onKeyDown={() => (wasPressed.current = false)}
      >
        {designs.map((design) => (
          <DesignCard
            key={design}
            design={design}
            document={shown}
            look={look.design === design ? look : lookOf(design, picked[design])}
            isOn={look.design === design}
            onChoose={(next) => {
              setPicked((now) => ({ ...now, [look.design]: look.palette }));
              onChange(next, wasPressed.current);
            }}
          />
        ))}
      </div>
    </section>
  );
}

function DesignCard({
  design,
  document,
  look,
  isOn,
  onChoose,
}: {
  design: WebDesign;
  document: ResumeDocument;
  look: WebLook;
  isOn: boolean;
  onChoose: (look: WebLook) => void;
}) {
  const info = DESIGN[design];
  const card = useRef<HTMLLabelElement>(null);
  // A page is drawn when its card comes near, and moves only while it is pointed at.
  const [isNear, setIsNear] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setIsNear(true);
        watch.disconnect();
      },
      { rootMargin: '300px' },
    );
    if (card.current) watch.observe(card.current);
    return () => watch.disconnect();
  }, []);
  return (
    <label
      ref={card}
      className={styles.card}
      onPointerEnter={(event) => event.pointerType === 'mouse' && setIsPlaying(true)}
      onPointerLeave={() => setIsPlaying(false)}
    >
      <input
        type="radio"
        name="design"
        value={design}
        className="visually-hidden"
        checked={isOn}
        aria-label={info.label}
        aria-describedby={`design-${design}`}
        onFocus={(event) => event.target.matches(':focus-visible') && setIsPlaying(true)}
        onBlur={() => setIsPlaying(false)}
        onChange={() => onChoose(look)}
      />
      <span className={styles.mini} aria-hidden="true" inert>
        {isNear ? (
          <PageScreen
            document={document}
            look={look}
            on="card"
            isMoving={isPlaying}
            isPlaying={isPlaying}
          />
        ) : (
          <span className={styles.screen} data-on="card" />
        )}
      </span>
      <span className={styles.name}>
        <b>{info.label}</b>
        {isOn ? (
          <em>
            <Icon name="check" size="sm" />
            On your page
          </em>
        ) : null}
        <small id={`design-${design}`}>{info.note}</small>
      </span>
    </label>
  );
}

/** The colours of the design in use, each with its name. */
export function Palettes({ look, onChange }: { look: WebLook; onChange: (look: WebLook) => void }) {
  return (
    <fieldset className={styles.palettes}>
      <legend>Colours</legend>
      {DESIGN[look.design].palettes.map((palette) => (
        <label key={palette.id}>
          <input
            type="radio"
            name="palette"
            value={palette.id}
            className="visually-hidden"
            checked={look.palette === palette.id}
            onChange={() => onChange({ ...look, palette: palette.id })}
          />
          <svg viewBox="0 0 60 36" preserveAspectRatio="none" aria-hidden="true">
            <path fill={palette.swatch[0]} d="M0 0h60v36H0z" />
            <path fill={palette.swatch[1]} d="M30 0h30v36H30z" />
            <path fill={palette.swatch[2]} d="M45 0h15v36H45z" />
          </svg>
          <span>{palette.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
