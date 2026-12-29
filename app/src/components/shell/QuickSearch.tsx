'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { Icon } from '@/components/ui';
import { Overlay } from '@/components/ui/Overlay';
import { reach } from '@/components/forms';
import {
  findPlaces,
  orderResults,
  type FindItems,
  type FoundItem,
  type Place,
} from './find-places';
import styles from './QuickSearch.module.css';

const PAUSE_MS = 180;
type ResultRow = Place & { hint?: string; isFirst?: boolean };

/**
 * One box to go anywhere: a page by its name and, before those, what the person searches for:
 * jobs by any word for a candidate, applicants and roles for a hiring team.
 */
export function QuickSearch({
  places,
  wordsHref,
  wordsLabel,
  find,
}: {
  places: Place[];
  /** Where a search for the typed words leads; the words are added to it. */
  wordsHref?: string;
  /** What is searched there: "jobs". */
  wordsLabel?: string;
  /** Looks among the person's own things while they type. */
  find?: FindItems;
}) {
  const label = wordsLabel ? `Search ${wordsLabel} or pages` : 'Go to a page';
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [at, setAt] = useState(0);
  const words = typed.trim();
  /** The last answer, and the words it was for. An answer to older words is not shown. */
  const [answer, setAnswer] = useState<{ words: string; found: FoundItem[] | null } | null>(null);
  const isLooking = Boolean(find && isOpen && words && answer?.words !== words);
  const own = answer?.words === words ? answer : null;
  useEffect(() => {
    if (!find || !isLooking) return;
    let isCurrent = true;
    const timer = setTimeout(async () => {
      const result = await reach(() => find(words));
      if (!isCurrent) return;
      setAnswer({ words, found: result.ok ? result.found : null });
      setAt(0);
    }, PAUSE_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [find, isLooking, words]);

  const results = orderResults<ResultRow>(words, {
    search:
      words && wordsHref
        ? {
            href: `${wordsHref}${encodeURIComponent(words)}`,
            label: `Search ${wordsLabel} for “${words}”`,
            icon: 'search',
          }
        : null,
    found: words ? (own?.found ?? []) : [],
    pages: findPlaces(places, words).filter((place) => words || place.href !== pathname),
  });

  const isFailed = Boolean(words) && own?.found === null;
  const said = isFailed
    ? 'The search did not work just now. Try again.'
    : results.length > 0
      ? null
      : isLooking
        ? 'Looking…'
        : find
          ? 'Nothing here has that name.'
          : 'No page has that name.';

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
        aria-label={label}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K"
        onClick={open}
      >
        <Icon name="search" />
        {/* Short enough never to be cut; the full name is on the button. */}
        <span>{wordsLabel ? `Search ${wordsLabel}` : label}</span>
      </button>
      <Overlay isOpen={isOpen} onClose={() => setOpen(false)} label={label} className={styles.box}>
        <div className={styles.field}>
          <Icon name="search" />
          <input
            type="text"
            role="combobox"
            aria-label={wordsLabel ? label : 'Page'}
            aria-expanded={results.length > 0}
            aria-controls={`${id}list`}
            aria-activedescendant={results[at] ? `${id}${at}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder={label}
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
              {result.hint ? <small>{result.hint}</small> : null}
            </li>
          ))}
        </ul>
        <p className={styles.none} role="status" hidden={!said}>
          {said}
        </p>
      </Overlay>
    </>
  );
}
