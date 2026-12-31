'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import {
  changeSearchAction,
  lookedAtSearchAction,
  removeSearchAction,
  saveSearchAction,
  setFollowEmailAction,
} from '@/app/actions/jobs';
import { ConfirmButton, Problem, reach, useRun } from '@/components/forms';
import {
  Button,
  ButtonLink,
  CompanyMark,
  Dialog,
  Drawer,
  Field,
  Icon,
  Segmented,
  useToast,
} from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { EmailEvery } from '../store';
import styles from './kept.module.css';

export interface ShownSearch {
  id: number;
  name: string;
  href: string;
  email: EmailEvery;
  isPaused: boolean;
  newCount: number;
  total: number;
}

/** A company they follow that has open jobs. */
export interface ShownFollowed {
  id: number;
  name: string;
  logo: string | null;
  href: string;
  newCount: number;
  total: number;
}

const EVERY: { value: EmailEvery; label: string }[] = [
  { value: 'off', label: 'No email' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
];
const WHEN: Record<EmailEvery, string> = {
  off: 'New jobs are counted here, on this page. No email is sent.',
  daily: 'On weekday mornings, only when something is new. Every email has a link that stops it.',
  weekly: 'On Monday morning, only when something is new. Every email has a link that stops it.',
};

/** Keep this search. The name is a start; the email is off unless they choose it. */
export function SaveSearch({
  query,
  suggested,
  isPill,
  label = 'Save search',
  startsWith = 'off',
  variant = 'outline',
}: {
  query: string;
  suggested: string;
  /** In the line over the list, beside the other pills. */
  isPill?: boolean;
  label?: string;
  /** What the choice of email starts at. Only where the button itself speaks of an email. */
  startsWith?: EmailEvery;
  variant?: 'outline' | 'primary';
}) {
  const [isOpen, setOpen] = useState(false);
  const [name, setName] = useState(suggested);
  const [email, setEmail] = useState<EmailEvery>(startsWith);
  const { pending, error, run } = useRun();
  const toast = useToast();
  const open = () => {
    setName(suggested);
    setEmail(startsWith);
    setOpen(true);
  };
  const save = () =>
    run(
      () => saveSearchAction({ name, query, email }),
      () => {
        setOpen(false);
        toast(email === 'off' ? 'Search saved.' : 'Search saved. We email you when jobs are new.');
      },
    );
  return (
    <>
      <Button
        size="sm"
        variant={variant}
        className={isPill ? styles.save : undefined}
        onClick={open}
      >
        <Icon name="bookmark" size="sm" />
        {label}
      </Button>
      <Dialog
        title="Save this search"
        isOpen={isOpen}
        isLocked={pending}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button variant="primary" type="submit" form="save-search" busy={pending}>
              Save search
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
          </>
        }
      >
        <form
          id="save-search"
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <Field
            name="name"
            label="Name"
            value={name}
            maxLength={80}
            required
            missing="Give the search a name."
            onChange={(event) => setName(event.target.value)}
          />
          <EmailChoice label="Email me new jobs" value={email} onChange={setEmail} />
          <Problem error={error} />
        </form>
      </Dialog>
    </>
  );
}

function EmailChoice({
  label,
  value,
  onChange,
}: {
  label: string;
  value: EmailEvery;
  onChange: (value: EmailEvery) => void;
}) {
  return (
    <div className={styles.choice}>
      <p>{label}</p>
      <Segmented label={label} options={EVERY} current={value} onChange={onChange} isBlock />
      <small>{WHEN[value]}</small>
    </div>
  );
}

/**
 * What they keep: searches, each with what is new, and the companies they follow. With room one
 * pill with a panel under it; on a phone the searches are a row of buttons.
 */
export function KeptSearches({
  searches,
  currentId,
  followEmail,
  followed,
  followedCount,
}: {
  searches: ShownSearch[];
  currentId: number | null;
  followEmail: EmailEvery;
  followed: ShownFollowed[];
  followedCount: number;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  // The list is in front of them: the next visit starts from here. The mark stays for this one.
  useEffect(() => {
    if (currentId !== null) void reach(() => lookedAtSearchAction(currentId));
  }, [currentId]);
  // The search over the whole site leads here: to the panel itself.
  useEffect(() => {
    const show = () => {
      const panel = document.getElementById(id);
      if (window.location.hash === '#saved' && !panel?.matches(':popover-open'))
        panel?.showPopover?.();
    };
    show();
    window.addEventListener('hashchange', show);
    return () => window.removeEventListener('hashchange', show);
  }, [id]);
  const isKept = searches.length > 0;
  const hasAny = isKept || followedCount > 0;
  const fresh = searches.reduce(
    (sum, { newCount, isPaused }) => sum + (isPaused ? 0 : newCount),
    0,
  );
  const hide = () => document.getElementById(id)?.hidePopover?.();
  const close = () => {
    setOpen(false);
    // What opened it was in the panel, which is closed by now: the pill takes the keyboard.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) button.current?.focus();
    });
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-haspopup="dialog"
        className={styles.open}
      >
        <Icon name="bookmark" size="sm" />
        Saved searches
        {fresh > 0 ? <b>{fresh.toLocaleString('en-IN')} new</b> : null}
        <Icon name="down" size="sm" />
      </button>
      <section
        id={id}
        popover="auto"
        className={styles.kept}
        aria-label="Saved searches"
        data-kept={isKept || undefined}
        data-empty={!hasAny || undefined}
      >
        <h2>Your searches</h2>
        {isKept ? (
          <ul>
            {[...searches]
              .sort((a, b) => Number(a.isPaused) - Number(b.isPaused))
              .map((search) => (
                <li key={search.id}>
                  <Link
                    href={search.href}
                    scroll={false}
                    aria-current={search.id === currentId ? 'true' : undefined}
                    onClick={hide}
                  >
                    <span>{search.name}</span>
                    {search.isPaused ? (
                      <small>Paused</small>
                    ) : search.newCount > 0 ? (
                      <b>{search.newCount.toLocaleString('en-IN')} new</b>
                    ) : (
                      <small>{search.total.toLocaleString('en-IN')}</small>
                    )}
                  </Link>
                </li>
              ))}
          </ul>
        ) : (
          <p>Save a search, and it is here with how many jobs are new.</p>
        )}
        {followedCount > 0 ? (
          <div className={styles.followed}>
            <h2>Companies you follow</h2>
            {followed.length > 0 ? (
              <ul>
                {followed.map((company) => (
                  <li key={company.id}>
                    <Link href={company.href} scroll={false} onClick={hide}>
                      <CompanyMark name={company.name} logo={company.logo} size="sm" />
                      <span>{shownName(company.name)}</span>
                      {company.newCount > 0 ? (
                        <b>{company.newCount.toLocaleString('en-IN')} new</b>
                      ) : (
                        <small>{company.total.toLocaleString('en-IN')}</small>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p>None of them has an open job now.</p>
            )}
          </div>
        ) : null}
        {hasAny ? (
          <footer>
            {followed.length > 1 ? (
              <ButtonLink
                href="/jobs?followed=1"
                scroll={false}
                size="sm"
                className={styles.theirs}
                onClick={hide}
              >
                All their jobs
              </ButtonLink>
            ) : null}
            <Button
              size="sm"
              variant="tonal"
              aria-haspopup="dialog"
              aria-label="Edit searches and emails"
              onClick={() => setOpen(true)}
            >
              <Icon name="bell" size="sm" />
              <span className={styles.word}>Edit</span>
            </Button>
          </footer>
        ) : null}
      </section>
      <Drawer title="Your searches and alerts" isOpen={isOpen} onClose={close}>
        <div className={styles.manage}>
          {searches.map((search) => (
            <Manage key={search.id} search={search} />
          ))}
          {followedCount > 0 ? <FollowEmail value={followEmail} count={followedCount} /> : null}
        </div>
      </Drawer>
    </>
  );
}

function Manage({ search }: { search: ShownSearch }) {
  const { pending, error, run } = useRun();
  const [name, setName] = useState(search.name);
  const toast = useToast();
  const change = (what: Parameters<typeof changeSearchAction>[1], done?: string) =>
    run(
      () => changeSearchAction(search.id, what),
      () => done && toast(done),
    );
  return (
    <section
      className={styles.one}
      data-paused={search.isPaused || undefined}
      aria-label={search.name}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          change({ name }, 'Name saved.');
        }}
      >
        <Field
          name="name"
          label="Name"
          value={name}
          maxLength={80}
          required
          missing="Give the search a name."
          onChange={(event) => setName(event.target.value)}
        />
        {name.trim() && name !== search.name ? (
          <Button type="submit" size="sm" busy={pending}>
            Save name
          </Button>
        ) : null}
      </form>
      {search.isPaused ? (
        <p>Paused. Nothing is counted and no email comes.</p>
      ) : (
        <EmailChoice
          label="Email me new jobs"
          value={search.email}
          onChange={(email) => change({ email })}
        />
      )}
      <div>
        <ButtonLink href={search.href} size="sm" variant="tonal">
          Open and edit the filters
        </ButtonLink>
        <Button size="sm" busy={pending} onClick={() => change({ isPaused: !search.isPaused })}>
          {search.isPaused ? 'Start again' : 'Pause'}
        </Button>
        <ConfirmButton
          label="Delete"
          title="Delete this search?"
          question="It goes for good, and so does its email. The jobs in it stay where they are."
          confirmLabel="Delete search"
          keepLabel="Keep it"
          isDestructive
          variant="ghost"
          action={() => removeSearchAction(search.id)}
        />
      </div>
      <Problem error={error} />
    </section>
  );
}

/** One email for all the companies they follow. */
export function FollowEmail({ value, count }: { value: EmailEvery; count: number }) {
  const { error, run } = useRun();
  return (
    <section className={styles.one} aria-label="Companies you follow">
      <h3>{count === 1 ? 'The company you follow' : `The ${count} companies you follow`}</h3>
      <EmailChoice
        label="Email me their new jobs"
        value={value}
        onChange={(email) => run(() => setFollowEmailAction(email))}
      />
      <Problem error={error} />
    </section>
  );
}

/** A search that was opened from the list and changed since: keep the change, or keep both. */
export function UpdateSearch({ id, name, query }: { id: number; name: string; query: string }) {
  const { pending, run } = useRun();
  const toast = useToast();
  return (
    <Button
      size="sm"
      busy={pending}
      onClick={() =>
        run(
          () => changeSearchAction(id, { query }),
          () => toast(`“${name}” is changed.`),
        )
      }
    >
      Update “{name.length > 24 ? `${name.slice(0, 23)}…` : name}”
    </Button>
  );
}

/** The same choice, from the directory of companies. */
export function FollowEmailButton({ value, count }: { value: EmailEvery; count: number }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="bell" size="sm" />
        {value === 'off'
          ? 'Email me new jobs'
          : value === 'daily'
            ? 'Daily email on'
            : 'Weekly email on'}
      </Button>
      <Dialog
        title="New jobs at companies you follow"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
      >
        <FollowEmail value={value} count={count} />
      </Dialog>
    </>
  );
}
