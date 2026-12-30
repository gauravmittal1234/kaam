'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { searchNotesAction } from '@/app/actions/notetaker';
import { Icon } from '@/components/ui';
import type { FoundWords } from '@/modules/notetaker';
import { formatDayTime } from '@/modules/outreach/format';
import { formatClock } from '../transcript';
import styles from './notetaker.module.css';
import own from './words.module.css';

/** The words around a hit, short enough for one or two lines. */
function around(text: string, find: string) {
  const at = text.toLowerCase().indexOf(find.toLowerCase());
  if (at < 0) return { before: text.slice(0, 160), hit: '', after: '' };
  const from = Math.max(0, at - 60);
  return {
    before: `${from > 0 ? '… ' : ''}${text.slice(from, at)}`,
    hit: text.slice(at, at + find.length),
    after: text.slice(at + find.length, at + find.length + 100),
  };
}

/** Find a word in every interview. The notes below step aside while there is something to find. */
export function SearchNotes({ children }: { children: React.ReactNode }) {
  const [words, setWords] = useState('');
  const [found, setFound] = useState<{ words: string; items: FoundWords[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const wanted = words.trim();
  useEffect(() => {
    if (wanted.length < 2) return;
    const timer = setTimeout(
      () =>
        start(async () => {
          try {
            const result = await searchNotesAction(wanted);
            if (result.ok) setFound({ words: wanted, items: result.found });
            setError(result.ok ? null : result.error);
          } catch {
            setError('That did not reach Rolish. Check your connection and try again.');
          }
        }),
      250,
    );
    return () => clearTimeout(timer);
  }, [wanted]);
  const isSearching = wanted.length >= 2;
  return (
    <div className={own.search}>
      <label className={own.find}>
        <Icon name="search" size="sm" />
        <span className="visually-hidden">Search all interviews</span>
        <input
          type="search"
          value={words}
          placeholder="Search all interviews: a question, a name, a number"
          onChange={(event) => setWords(event.target.value)}
        />
      </label>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {!isSearching ? (
        children
      ) : found && found.items.length > 0 ? (
        <ul className={own.hits} data-testid="hits" aria-busy={pending}>
          {found.items.map((item) => (
            <li key={item.sessionId}>
              <h3>
                {item.title ? `${item.title}, ${item.companyName}` : 'Interview'}{' '}
                <span>{formatDayTime(item.startedAt)}</span>
              </h3>
              <ul>
                {item.places.map((place, index) => {
                  const { before, hit, after } = around(place.text, found.words);
                  return (
                    <li key={index}>
                      <Link
                        href={`/notetaker/${item.sessionId}${place.atMs === null || place.source !== 'said' ? '' : `#t${place.atMs}`}`}
                      >
                        <span>{place.atMs === null ? 'Note' : formatClock(place.atMs)}</span>
                        <span>
                          {before}
                          <mark>{hit}</mark>
                          {after}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.small} role="status">
          {pending || found?.words !== wanted ? 'Looking.' : `No interview has “${wanted}” in it.`}
        </p>
      )}
    </div>
  );
}
