'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { Icon, type IconName } from '@/components/ui';
import { Overlay } from '@/components/ui/Overlay';
import { findPlaces, type Place } from './find-places';
import styles from './QuickSearch.module.css';

/** One box to go anywhere: a page by its name or, for a candidate, jobs by any word. */
export function QuickSearch({
  places,
  wordsHref,
  wordsLabel,
}: {
  places: Place[];
  /** Where a search for the typed words leads; the words are added to it. */
  wordsHref?: string;
  /** What is searched there: "jobs". */
  wordsLabel?: string;
}) {
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [at, setAt] = useState(0);
  const words = typed.trim();

  const results: { href: string; label: string; icon: IconName; hint?: string }[] = [
    ...(words && wordsHref
      ? [
          {
            href: `${wordsHref}${encodeURIComponent(words)}`,
            label: `Search ${wordsLabel} for “${words}”`,
            icon: 'search' as const,
          },
        ]
      : []),
    ...findPlaces(places, words).filter((place) => words || place.href !== pathname),
  ];

  const open = () => {
    setTyped('');
    setAt(0);
    setOpen(true);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
      // Another question is on the screen: it is answered first.
      if (document.querySelector('dialog:modal')) return;
      event.preventDefault();
      setTyped('');
      setAt(0);
      setOpen(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <button
        type="button"
        className={styles.open}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K"
        onClick={open}
      >
        <Icon name="search" />
        <span>{wordsLabel ? `Search ${wordsLabel} or pages` : 'Go to a page'}</span>
      </button>
      <Overlay
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        label={wordsLabel ? `Search ${wordsLabel} or pages` : 'Go to a page'}
        className={styles.box}
      >
        <div className={styles.field}>
          <Icon name="search" />
          <input
            type="text"
            role="combobox"
            aria-label={wordsLabel ? `Search ${wordsLabel} or pages` : 'Page'}
            aria-expanded={results.length > 0}
            aria-controls={`${id}list`}
            aria-activedescendant={results[at] ? `${id}${at}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder={wordsLabel ? `Search ${wordsLabel} or pages` : 'Go to a page'}
            maxLength={100}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setAt(0);
            }}
            onKeyDown={(event) => {
              const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
              if (step && results.length > 0) {
                event.preventDefault();
                setAt((at + step + results.length) % results.length);
              }
              const chosen = results[at];
              if (event.key === 'Enter' && chosen) {
                event.preventDefault();
                go(chosen.href);
              }
            }}
          />
          <button type="button" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
        <ul id={`${id}list`} role="listbox" aria-label="Results" className={styles.results}>
          {results.map((result, index) => (
            <li
              key={result.href}
              id={`${id}${index}`}
              role="option"
              aria-selected={index === at}
              onPointerMove={() => setAt(index)}
              onClick={() => go(result.href)}
            >
              <Icon name={result.icon} />
              <span>{result.label}</span>
            </li>
          ))}
        </ul>
        {results.length === 0 ? (
          <p className={styles.none} role="status">
            No page has that name.
          </p>
        ) : null}
      </Overlay>
    </>
  );
}
