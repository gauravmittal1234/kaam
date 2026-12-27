'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { blocksOf } from '../sent-text';
import styles from './company.module.css';

export interface SentDocument {
  key: string;
  label: string;
  /** The subject or title the candidate gave it. */
  title: string | null;
  /** The page says the title elsewhere: here it is for a screen reader only. */
  isTitleSaid?: boolean;
  body: string;
  kind: 'letter' | 'report' | 'resume';
}

/** Text a person wrote, laid out for reading. Rendered as text, never as markup. */
function Paper({ title, isTitleSaid, body, kind }: Omit<SentDocument, 'key' | 'label'>) {
  return (
    <div className={styles.paper}>
      {title ? (
        <h3 className={isTitleSaid ? 'visually-hidden' : styles.paperTitle}>{title}</h3>
      ) : null}
      {blocksOf(body, kind).map((block, index) =>
        block.kind === 'heading' ? (
          <h4 key={index}>{block.text}</h4>
        ) : block.kind === 'list' ? (
          <ul key={index}>
            {block.items.map((item, at) => (
              <li key={at}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={index}>{block.text}</p>
        ),
      )}
    </div>
  );
}

/** What the candidate sent, one document at a time. All of them are on the page. */
export function Documents({ documents }: { documents: SentDocument[] }) {
  const id = useId();
  const [open, setOpen] = useState(documents[0]?.key);
  const list = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const at = documents.findIndex((item) => item.key === open);
    const next = {
      ArrowRight: (at + 1) % documents.length,
      ArrowLeft: (at + documents.length - 1) % documents.length,
      Home: 0,
      End: documents.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setOpen(documents[next]?.key);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };
  return (
    <>
      <div
        ref={list}
        className={styles.tabs}
        role="tablist"
        aria-label="Documents"
        onKeyDown={onKeyDown}
      >
        {documents.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`${id}-tab-${item.key}`}
            aria-controls={`${id}-${item.key}`}
            aria-selected={item.key === open}
            tabIndex={item.key === open ? 0 : -1}
            onClick={() => setOpen(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {documents.map(({ key, label: _label, ...paper }) => (
        <div
          key={key}
          role="tabpanel"
          id={`${id}-${key}`}
          aria-labelledby={`${id}-tab-${key}`}
          hidden={key !== open}
        >
          <Paper {...paper} />
        </div>
      ))}
    </>
  );
}
