'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import type { ResumeDocument } from '../types';
import {
  DESIGN,
  designsFor,
  lookOf,
  roleFrom,
  type WebDesign,
  type WebLook,
} from '../web-resume/designs';
import { PageScreen } from './PageScreen';
import styles from './web-editor.module.css';

/**
 * Every design with the person's own resume in it. Pointing at one plays it from top to end; one
 * press puts it on.
 */
export function DesignGallery({
  documents,
  look,
  onChange,
}: {
  /** The page in a design. They differ: only one of them tells stories. */
  documents: (design: WebDesign) => ResumeDocument;
  look: WebLook;
  /** `isPressed`: chosen with a finger or a mouse, so the screen may go to where it is shown. */
  onChange: (look: WebLook, isPressed: boolean) => void;
}) {
  const own = roleFrom(documents(look.design).headline);
  const [isOpen, setIsOpen] = useState(false);
  // The colour a person picked for a design is still there when they come back to it.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const shown = useDeferredValue(documents);
  // Those that suit the person's kind of work come first.
  const designs = useMemo(() => designsFor(own), [own]);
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
        <h2 id="designs-title">
          <span className={phone.wide}>Try another design</span>
          <span className={phone.phone}>Designs</span>
        </h2>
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
            document={shown(design)}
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
  // A page is drawn when its card comes near, and is read through while it is pointed at.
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
          <PageScreen document={document} look={look} on="card" isPlaying={isPlaying} />
        ) : (
          <span className={styles.screen} data-on="card" />
        )}
      </span>
      <span className={styles.name}>
        <b>{info.label}</b>
        {isOn ? (
          <em>
            <Icon name="check" size="sm" />
            <span className={phone.wide}>On your page</span>
          </em>
        ) : null}
        <small id={`design-${design}`} className={phone.wide}>
          {info.note}
        </small>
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
