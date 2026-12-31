'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition, type KeyboardEvent } from 'react';
import { suggestJobsAction } from '@/app/actions/jobs';
import { reach } from '@/components/forms';
import { barClass, Icon, type IconName } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { toQuery, type JobFilters } from '../filters';
import type { Suggestion } from '../search';
import styles from './jobs.module.css';

const KIND: Record<Suggestion['kind'], { icon: IconName; label: string }> = {
  title: { icon: 'briefcase', label: 'Job title' },
  company: { icon: 'people', label: 'Company' },
  skill: { icon: 'star', label: 'Skill' },
  place: { icon: 'pin', label: 'Place' },
};
/** Long enough that a word typed at one go is asked for once. */
const WAIT_MS = 140;

/**
 * The search over all jobs. While typing it offers titles, companies and skills that are really
 * among the open jobs, each with how many. It is a plain form underneath, and works as one.
 */
export function SearchBar({ filters }: { filters: JobFilters }) {
  const router = useRouter();
  const id = useId();
  const box = useRef<HTMLFormElement>(null);
  const [isPending, start] = useTransition();
  const [typed, setTyped] = useState(filters.q);
  const [found, setFound] = useState<Suggestion[]>([]);
  const [isOpen, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  // The address changed by something else than this field: a chip taken off, "Back".
  const [was, setWas] = useState(filters.q);
  if (was !== filters.q) {
    setWas(filters.q);
    setTyped(filters.q);
  }

  useEffect(() => {
    if (!isOpen || typed.trim().length < 2) return;
    let isLate = false;
    const timer = setTimeout(async () => {
      const result = await reach(() => suggestJobsAction(typed));
      if (isLate || !result.ok) return;
      setFound(result.found);
      setAt(-1);
    }, WAIT_MS);
    return () => {
      isLate = true;
      clearTimeout(timer);
    };
  }, [typed, isOpen]);

  // "/" goes to the search, as on many sites, unless something is being typed.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const on = document.activeElement;
      if (on?.matches('input, textarea, select, [contenteditable]')) return;
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      box.current?.querySelector('input')?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const shown = isOpen && typed.trim().length >= 2 ? found : [];
  const go = (change: Partial<JobFilters>) => {
    setOpen(false);
    setAt(-1);
    start(() =>
      router.push(`/jobs${toQuery(filters, { isDeep: false, page: 1, ...change })}`, {
        scroll: false,
      }),
    );
  };
  const choose = (one: Suggestion) => {
    if (one.kind === 'title') {
      setTyped(one.label);
      return go({ q: one.label });
    }
    // A company or a skill is a filter: the field is free for the next word.
    setTyped('');
    if (one.place) {
      const [key, value] =
        'city' in one.place
          ? (['city', one.place.city] as const)
          : (['country', one.place.country] as const);
      return go({ q: '', [key]: [...new Set([...filters[key], value])] });
    }
    if (one.kind === 'skill')
      return go({ q: '', skill: [...new Set([...filters.skill, one.label])] });
    return go({ q: '', company: [...new Set([...filters.company, String(one.companyId)])] });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step && shown.length > 0) {
      event.preventDefault();
      setAt((at + step + shown.length + (at < 0 && step < 0 ? 1 : 0)) % shown.length);
    } else if (event.key === 'Enter' && shown[at]) {
      event.preventDefault();
      choose(shown[at]);
    } else if (event.key === 'Escape' && shown.length > 0) {
      event.preventDefault();
      setOpen(false);
    }
  };
  const rest = [...new URLSearchParams(toQuery(filters, { q: '', isDeep: false, page: 1 }))];

  return (
    <form
      ref={box}
      method="get"
      action="/jobs"
      role="search"
      aria-label="Search all jobs"
      className={`${barClass} ${styles.search}`}
      aria-busy={isPending}
      onSubmit={(event) => {
        event.preventDefault();
        go({ q: typed.trim() });
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      {rest.map(([name, value], index) => (
        <input key={`${name}${index}`} type="hidden" name={name} value={value} />
      ))}
      <Icon name="search" />
      <label htmlFor={`${id}q`} className="visually-hidden">
        Search all jobs
      </label>
      <input
        id={`${id}q`}
        name="q"
        type="text"
        role="combobox"
        aria-expanded={shown.length > 0}
        aria-controls={`${id}list`}
        aria-autocomplete="list"
        aria-activedescendant={shown[at] ? `${id}${at}` : undefined}
        autoComplete="off"
        enterKeyHint="search"
        maxLength={80}
        placeholder="Title, company, skill or place"
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {typed ? (
        <button
          type="button"
          className={styles.wipe}
          aria-label="Clear the search"
          onClick={() => {
            setTyped('');
            box.current?.querySelector<HTMLInputElement>('[role="combobox"]')?.focus();
            if (filters.q) go({ q: '' });
          }}
        >
          <Icon name="x" size="sm" />
        </button>
      ) : (
        <kbd aria-hidden="true">/</kbd>
      )}
      <button type="submit" className={styles.go} aria-label="Search">
        <Icon name="search" size="sm" />
      </button>
      <ul id={`${id}list`} role="listbox" aria-label="Suggestions" hidden={shown.length === 0}>
        {shown.map((one, index) => (
          <li
            key={`${one.kind}${one.label}`}
            id={`${id}${index}`}
            role="option"
            aria-selected={index === at}
            onMouseEnter={() => setAt(index)}
            onMouseDown={(event) => {
              // Before the field loses the keyboard, which would close the list.
              event.preventDefault();
              choose(one);
            }}
          >
            <Icon name={KIND[one.kind].icon} size="sm" />
            <span>{shownName(one.label)}</span>
            <small>{KIND[one.kind].label}</small>
            <b>
              {one.count.toLocaleString('en-IN')}
              <span className="visually-hidden"> open</span>
            </b>
          </li>
        ))}
      </ul>
    </form>
  );
}
