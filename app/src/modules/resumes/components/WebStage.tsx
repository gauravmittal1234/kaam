'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ButtonLink, Icon, Segmented } from '@/components/ui';
import type { ResumeDocument } from '../types';
import { DESIGN, WEB_DESIGNS, type WebLook } from '../web-resume/designs';
import { Palettes } from './DesignGallery';
import { PageScreen } from './PageScreen';
import styles from './web-editor.module.css';

/** The page as people will see it, on a table in its own colour, and beside it what changes it. */
export function WebStage({
  document,
  look,
  seenOn,
  onSeenOn,
  onChange,
  fullHref,
  onLeave,
  words,
}: {
  document: ResumeDocument;
  look: WebLook;
  seenOn: 'laptop' | 'phone';
  onSeenOn: (on: 'laptop' | 'phone') => void;
  onChange: (look: WebLook) => void;
  fullHref: string;
  /** Before the whole-screen preview is opened: what was changed is saved, as it reads that. */
  onLeave: () => void;
  /** The note, and the parts in their order. */
  words: ReactNode;
}) {
  const table = useRef<HTMLElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [side, setSide] = useState<'look' | 'words'>('look');
  const info = DESIGN[look.design];
  const colour = info.palettes.find((palette) => palette.id === look.palette)?.swatch;
  // Colours of the person's own page, so they are no tokens. Set here: the page allows no `style`.
  useEffect(() => {
    if (!colour) return;
    table.current?.style.setProperty('--page-a', colour[0]);
    table.current?.style.setProperty('--page-b', colour[1]);
    table.current?.style.setProperty('--page-c', colour[2]);
  }, [colour]);
  return (
    <section
      ref={table}
      id="stage"
      className={styles.stage}
      aria-label={`Your page in ${info.label}`}
    >
      <div className={styles.table} data-on={seenOn}>
        <div className={styles.device} data-on={seenOn}>
          <PageScreen
            document={document}
            look={look}
            on={seenOn}
            isPlaying={isPlaying}
            onPlayed={() => setIsPlaying(false)}
            role="region"
            aria-label="Preview of your page"
            tabIndex={0}
            data-testid="web-preview"
          />
        </div>
        <div className={styles.tools}>
          <Segmented
            label="See it on"
            options={[
              { value: 'laptop', label: 'Laptop' },
              { value: 'phone', label: 'Phone' },
            ]}
            current={seenOn}
            onChange={onSeenOn}
          />
          <button
            type="button"
            className={styles.play}
            aria-pressed={isPlaying}
            onClick={() => setIsPlaying(!isPlaying)}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d={isPlaying ? 'M4 3h3v10H4zM9 3h3v10H9z' : 'M4 2.5l9 5.5-9 5.5z'} />
            </svg>
            {isPlaying ? 'Stop' : 'Play it'}
          </button>
          <ButtonLink
            href={fullHref}
            target="_blank"
            size="sm"
            onPointerEnter={onLeave}
            onFocus={onLeave}
          >
            <Icon name="external" size="sm" />
            Open full preview
          </ButtonLink>
        </div>
      </div>
      <div className={styles.side}>
        <Segmented
          label="Change"
          isBlock
          options={[
            { value: 'look', label: 'Look' },
            { value: 'words', label: 'Words' },
          ]}
          current={side}
          onChange={setSide}
        />
        {side === 'words' ? (
          words
        ) : (
          <div className={styles.about}>
            <p className={styles.small}>
              Design {WEB_DESIGNS.indexOf(look.design) + 1} of {WEB_DESIGNS.length}
            </p>
            <h2>{info.label}</h2>
            <p>{info.note}</p>
            <Palettes look={look} onChange={onChange} />
          </div>
        )}
      </div>
    </section>
  );
}
