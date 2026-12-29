'use client';

import { useState, type PointerEvent } from 'react';
import { Icon, TextAreaField, useReorder } from '@/components/ui';
import { MAX_NOTE, PAGE_PART_LABEL, type PagePart, type ResumeSettings } from '../types';
import styles from './web-editor.module.css';

type Choices = ResumeSettings['page'];

/** What the page says beyond the resume, and which parts of the resume stand on it, in what order. */
export function PageParts({
  parts,
  page,
  onChange,
}: {
  /** The parts the resume has, in the order they stand in now, hidden ones too. */
  parts: PagePart[];
  page: Choices;
  onChange: (page: Choices) => void;
}) {
  const list = useReorder<HTMLOListElement>(parts.join());
  const [held, setHeld] = useState<PagePart | null>(null);
  const [said, setSaid] = useState('');

  const move = (part: PagePart, to: number) => {
    const rest = parts.filter((each) => each !== part);
    const at = Math.min(rest.length, Math.max(0, to));
    if (parts.indexOf(part) === at) return;
    onChange({ ...page, order: [...rest.slice(0, at), part, ...rest.slice(at)] });
    setSaid(`${PAGE_PART_LABEL[part]} is number ${at + 1} of ${parts.length}.`);
  };
  const toggle = (part: PagePart) =>
    onChange({
      ...page,
      hidden: page.hidden.includes(part)
        ? page.hidden.filter((each) => each !== part)
        : [...page.hidden, part],
    });
  /** Held by its grip, a part goes to the place the finger is over. */
  const drag = (event: PointerEvent, part: PagePart) => {
    const box = list.current?.getBoundingClientRect();
    if (held !== part || !box) return;
    move(part, Math.floor(((event.clientY - box.top) / box.height) * parts.length));
  };

  return (
    <div className={styles.words}>
      <TextAreaField
        label="Looking for"
        name="note"
        rows={2}
        maxLength={MAX_NOTE}
        value={page.note}
        placeholder="Product roles in Pune, from March"
        hint="Shown near your name. Leave it empty to say nothing."
        onChange={(event) =>
          onChange({ ...page, note: event.target.value.replace(/\s*\n\s*/g, ' ') })
        }
      />
      <div>
        <h3>Parts of the page</h3>
        <ol ref={list} className={styles.parts}>
          {parts.map((part, at) => {
            const label = PAGE_PART_LABEL[part];
            const isHidden = page.hidden.includes(part);
            return (
              <li
                key={part}
                data-move-key={part}
                data-off={isHidden || undefined}
                data-held={held === part || undefined}
              >
                <span
                  className={styles.grip}
                  aria-hidden="true"
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setHeld(part);
                  }}
                  onPointerMove={(event) => drag(event, part)}
                  onPointerUp={() => setHeld(null)}
                  onPointerCancel={() => setHeld(null)}
                >
                  <svg viewBox="0 0 10 16">
                    <path d="M2 3h.01M8 3h.01M2 8h.01M8 8h.01M2 13h.01M8 13h.01" />
                  </svg>
                </span>
                <b>{label}</b>
                <button
                  type="button"
                  aria-label={`Move ${label} up`}
                  disabled={at === 0}
                  onClick={() => move(part, at - 1)}
                >
                  <Icon name="down" size="sm" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${label} down`}
                  disabled={at === parts.length - 1}
                  onClick={() => move(part, at + 1)}
                >
                  <Icon name="down" size="sm" />
                </button>
                <label>
                  <input
                    type="checkbox"
                    className="visually-hidden"
                    checked={!isHidden}
                    aria-label={`Show ${label}`}
                    onChange={() => toggle(part)}
                  />
                  <i aria-hidden="true" />
                </label>
              </li>
            );
          })}
        </ol>
        <p className={styles.small}>For the page only. Your PDF keeps every part.</p>
        <p className="visually-hidden" role="status">
          {said}
        </p>
      </div>
    </div>
  );
}
