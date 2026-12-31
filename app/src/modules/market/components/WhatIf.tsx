'use client';

import { useRouter } from 'next/navigation';
import {
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import { Button, Icon } from '@/components/ui';
import { isChanged, marketHref, MOST_CITIES, MOST_ROLES, MOST_YEARS, type Asked } from '../address';
import styles from './market.module.css';

interface Now {
  roles: string[];
  cities: string[];
  isRemote: boolean;
  years: number | null;
}

/**
 * What the whole page is about, as a sentence whose parts can be changed: the kinds of work, the
 * places and the years. A change is tried, never saved; the address holds it.
 */
export function WhatIf({
  asked,
  now,
  offered,
  children,
}: {
  asked: Asked;
  now: Now;
  offered: { roles: string[]; cities: string[] };
  /** What this gives, under the sentence. Dimmed while it is counted again. */
  children: ReactNode;
}) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [shown, show] = useOptimistic(now);
  const [change, note] = useOptimistic(asked);
  const askId = useId();
  const go = (next: Partial<Asked>) => {
    const to = { ...change, ...next };
    start(() => {
      note(to);
      show({
        roles: to.roles ?? shown.roles,
        cities: to.cities ?? shown.cities,
        isRemote: to.isRemote ?? shown.isRemote,
        years: to.years ?? shown.years,
      });
      router.replace(marketHref(to), { scroll: false });
    });
  };
  const cities = (list: string[]) =>
    go({ cities: list, ...(list.length === 0 ? { isRemote: true } : {}) });
  // One place at least stays: a job is somewhere, or remote.
  const isLastPlace = shown.cities.length + Number(shown.isRemote) === 1;

  const [isAsking, setAsking] = useState(false);
  const places = [...shown.cities, ...(shown.isRemote ? ['remote'] : [])];

  return (
    <>
      <div className={styles.wish}>
        <p>
          <b>{shown.roles.join(' or ')}</b>
          {places.join(', ')}
          {shown.years === null
            ? ''
            : `, ${shown.years} ${shown.years === 1 ? 'year' : 'years'} of work`}
        </p>
        <Button
          size="sm"
          aria-expanded={isAsking}
          aria-controls={askId}
          onClick={() => setAsking(!isAsking)}
        >
          {isAsking ? 'Done' : 'Change'}
        </Button>
      </div>
      <div
        id={askId}
        className={styles.ask}
        data-open={isAsking || undefined}
        role="group"
        aria-label="Try other roles, places or years"
      >
        <span>I look for</span>
        {shown.roles.map((role) => (
          <Part
            key={role}
            label={role}
            onRemove={
              shown.roles.length > 1
                ? () => go({ roles: shown.roles.filter((each) => each !== role) })
                : undefined
            }
          />
        ))}
        {shown.roles.length < MOST_ROLES ? (
          <Add
            label={shown.roles.length === 1 ? 'or another role' : 'role'}
            field="A job title"
            options={offered.roles.filter((role) => !shown.roles.includes(role))}
            isFree
            onPick={(role) => go({ roles: [...shown.roles, role] })}
          />
        ) : null}
        <span>in</span>
        {shown.cities.map((city) => (
          <Part
            key={city}
            label={city}
            onRemove={
              isLastPlace ? undefined : () => cities(shown.cities.filter((each) => each !== city))
            }
          />
        ))}
        {shown.cities.length < MOST_CITIES ? (
          <Add
            label="place"
            field="A city or a country"
            options={offered.cities.filter((city) => !shown.cities.includes(city))}
            onPick={(city) => cities([...shown.cities, city])}
          />
        ) : null}
        <button
          type="button"
          className={styles.toggle}
          aria-pressed={shown.isRemote}
          disabled={shown.isRemote && isLastPlace}
          onClick={() => go({ isRemote: !shown.isRemote })}
        >
          <Icon name={shown.isRemote ? 'check' : 'plus'} size="sm" />
          remote
        </button>
        <span>with</span>
        <span className={styles.years} role="group" aria-label="Years of work">
          <button
            type="button"
            aria-label="One year less"
            disabled={!shown.years}
            onClick={() => go({ years: (shown.years ?? 1) - 1 })}
          >
            <Icon name="dash" size="sm" />
          </button>
          <output>{shown.years ?? '?'}</output>
          <button
            type="button"
            aria-label="One year more"
            disabled={(shown.years ?? 0) >= MOST_YEARS}
            onClick={() => go({ years: (shown.years ?? 0) + 1 })}
          >
            <Icon name="plus" size="sm" />
          </button>
        </span>
        <span>{shown.years === 1 ? 'year' : 'years'} of work</span>
        {isChanged(change) ? (
          <button
            type="button"
            className={styles.reset}
            onClick={() => go({ roles: null, cities: null, isRemote: null, years: null })}
          >
            Back to mine
          </button>
        ) : null}
      </div>
      <div className={styles.found} aria-busy={isPending} aria-live="polite">
        {children}
      </div>
    </>
  );
}

function Part({ label, onRemove }: { label: string; onRemove?: () => void }) {
  return (
    <span className={styles.part} data-fixed={!onRemove || undefined}>
      {label}
      {onRemove ? (
        <button type="button" onClick={onRemove}>
          <Icon name="x" size="sm" />
          <span className="visually-hidden">Leave out {label}</span>
        </button>
      ) : null}
    </span>
  );
}

const SHOWN = 8;

/** A button that opens a field with what can be picked under it. */
function Add({
  label,
  field,
  options,
  isFree,
  onPick,
}: {
  label: string;
  field: string;
  options: string[];
  /** Words of their own may be used too. */
  isFree?: boolean;
  onPick: (value: string) => void;
}) {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (isOpen) input.current?.focus();
  }, [isOpen]);
  const typed = text.trim();
  const found = options
    .filter((option) => option.toLowerCase().includes(typed.toLowerCase()))
    .sort(
      (a, b) =>
        Number(b.toLowerCase().startsWith(typed.toLowerCase())) -
        Number(a.toLowerCase().startsWith(typed.toLowerCase())),
    )
    .slice(0, SHOWN);
  const isOwn =
    isFree && typed.length >= 2 && !found.some((one) => one.toLowerCase() === typed.toLowerCase());
  const list = isOwn ? [...found, typed] : found;
  const close = (isFocusKept: boolean) => {
    setOpen(false);
    setText('');
    setAt(0);
    if (isFocusKept) opener.current?.focus();
  };
  const pick = (value: string | undefined) => {
    if (!value) return;
    close(true);
    onPick(value);
  };
  return (
    <span
      className={styles.add}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close(false);
      }}
    >
      <button
        ref={opener}
        type="button"
        aria-expanded={isOpen}
        onClick={() => (isOpen ? close(true) : setOpen(true))}
      >
        <Icon name="plus" size="sm" />
        {label}
      </button>
      {isOpen ? (
        <span className={styles.pick}>
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-label={field}
            aria-expanded
            aria-controls={`${id}-list`}
            aria-activedescendant={list[at] === undefined ? undefined : `${id}-${at}`}
            autoComplete="off"
            placeholder={field}
            maxLength={80}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setAt(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') return close(true);
              if (event.key === 'Enter') {
                event.preventDefault();
                return pick(list[at]);
              }
              const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
              if (!step) return;
              event.preventDefault();
              setAt((at + step + list.length) % Math.max(1, list.length));
            }}
          />
          <span role="listbox" id={`${id}-list`} aria-label={field}>
            {list.map((option, index) => (
              <button
                key={option}
                type="button"
                role="option"
                id={`${id}-${index}`}
                tabIndex={-1}
                aria-selected={index === at}
                onPointerEnter={() => setAt(index)}
                onClick={() => pick(option)}
              >
                {isOwn && index === list.length - 1 ? `Use “${option}”` : option}
              </button>
            ))}
            {list.length === 0 ? <small>Nothing by that name.</small> : null}
          </span>
        </span>
      ) : null}
    </span>
  );
}
