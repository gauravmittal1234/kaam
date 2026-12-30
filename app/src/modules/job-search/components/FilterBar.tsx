'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useOptimistic, useState, useTransition, type ReactNode } from 'react';
import { Button, Drawer, Icon, Segmented } from '@/components/ui';
import { ENGAGEMENT_LABEL, ENGAGEMENTS } from '@/lib/engagement';
import { shownName } from '@/lib/shown-name';
import {
  FAMILY_LABEL,
  NO_FILTERS,
  PAY_FLOORS,
  POSTED_DAYS,
  toQuery,
  YEARS_BANDS,
  type JobFilters,
  type ManyKey,
  type OnFilter,
} from '../filters';
import type { Counts } from '../search';
import styles from './jobs.module.css';

export interface Choice {
  value: string;
  label: string;
}
/** Choices whose names or order the counts do not give. */
export interface Choices {
  companies: Choice[];
  levels: Choice[];
  stages: readonly string[];
  sizes: readonly string[];
}

/** Longer than this and a list gets a field to find something in it. */
const LONG = 9;
const SHOWN = 60;

/**
 * The filters over all jobs, in groups that each open under their own button; on a phone, one
 * button and all of them in a drawer. Every choice says how many jobs it would show with the
 * others as they are, and is written in the address.
 */
export function FilterBar({
  filters,
  counts,
  total,
  on,
  choices,
  sorts,
}: {
  filters: JobFilters;
  counts: Counts;
  total: number;
  on: OnFilter[];
  choices: Choices;
  /** The orders of the list. On a phone they stand first among the filters. */
  sorts: Choice[];
}) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [isOpen, setOpen] = useState(false);
  // What was pressed shows at once; the list and the numbers follow.
  const [shown, show] = useOptimistic(filters);
  const go = (change: Partial<JobFilters>) => {
    const next = { ...shown, ...change, page: 1 };
    start(() => {
      show(next);
      router.push(`/jobs${toQuery(next)}`, { scroll: false });
    });
  };
  const toggle = (key: ManyKey, value: string) =>
    go({
      [key]: shown[key].includes(value)
        ? shown[key].filter((each) => each !== value)
        : [...shown[key], value],
    });

  const list = (key: ManyKey, legend: string, options: Choice[], keepsOrder = false) => (
    <Options
      key={key}
      legend={legend}
      options={options}
      counts={counts[key]}
      picked={shown[key]}
      keepsOrder={keepsOrder}
      onToggle={(value) => toggle(key, value)}
    />
  );
  const same = (values: readonly string[]): Choice[] =>
    values.map((value) => ({ value, label: value }));
  const flag = (key: 'isRemote' | 'isPayStated' | 'isFollowed', label: string, count?: number) => (
    <Tick
      label={label}
      count={count ?? 0}
      isOn={shown[key]}
      onPick={() => go({ [key]: !shown[key] })}
    />
  );
  const isSet = (...keys: (keyof JobFilters)[]) =>
    keys.reduce((sum, key) => {
      const value = shown[key];
      return (
        sum +
        (Array.isArray(value) ? value.length : value === true || typeof value === 'number' ? 1 : 0)
      );
    }, 0);

  const groups: { name: string; set: number; body: ReactNode }[] = [
    {
      name: 'Place',
      set: isSet('isRemote', 'city'),
      body: (
        <>
          {flag('isRemote', 'Remote', counts.remote['1'])}
          {list('city', 'City', same(Object.keys(counts.city)))}
        </>
      ),
    },
    {
      name: 'Kind of work',
      set: isSet('kind', 'work'),
      body: (
        <>
          {list(
            'kind',
            'Field',
            Object.entries(FAMILY_LABEL).map(([value, label]) => ({ value, label })),
          )}
          {list(
            'work',
            'Terms',
            ENGAGEMENTS.map((value) => ({ value, label: ENGAGEMENT_LABEL[value] })),
            true,
          )}
        </>
      ),
    },
    {
      name: 'Level',
      set: isSet('level', 'years'),
      body: (
        <>
          {list('years', 'Experience the posting asks for', [...YEARS_BANDS], true)}
          {list('level', 'Level in the title', choices.levels, true)}
        </>
      ),
    },
    {
      name: 'Pay',
      set: isSet('isPayStated', 'payFrom'),
      body: (
        <>
          {flag('isPayStated', 'Pay is stated', counts.isPayStated.stated)}
          <One
            legend="Reaches at least, a year"
            any="Any"
            value={shown.payFrom}
            options={PAY_FLOORS.map((value) => ({ value, label: `₹${value} lakh` }))}
            counts={counts.payFrom}
            onPick={(payFrom) => go({ payFrom })}
          />
          <p className={styles.note}>Most postings do not state pay. Those are left out here.</p>
        </>
      ),
    },
    {
      name: 'Posted',
      set: isSet('posted'),
      body: (
        <One
          legend="Posted in the last"
          any="Any time"
          value={shown.posted}
          options={POSTED_DAYS.map((value) => ({
            value,
            label: value === 1 ? 'Day' : `${value} days`,
          }))}
          counts={counts.posted}
          onPick={(posted) => go({ posted })}
        />
      ),
    },
    {
      name: 'Skills',
      set: isSet('skill'),
      body: list('skill', 'Asks for all of these', same(Object.keys(counts.skill))),
    },
    {
      name: 'Company',
      set: isSet('isFollowed', 'company', 'stage', 'size', 'industry'),
      body: (
        <>
          {counts.followed['1'] || shown.isFollowed
            ? flag('isFollowed', 'Companies you follow', counts.followed['1'])
            : null}
          {list('company', 'Company', choices.companies)}
          {list('industry', 'Industry', same(Object.keys(counts.industry)))}
          {list('stage', 'Stage', same(choices.stages), true)}
          {list('size', 'People', same(choices.sizes), true)}
        </>
      ),
    },
  ];
  // The words stand in the search itself.
  const chips = on.filter((each) => each.key !== 'q');
  const setCount = chips.length;
  const cleared = toQuery({
    ...NO_FILTERS,
    q: filters.q,
    isDeep: filters.isDeep,
    isWorld: filters.isWorld,
    sort: filters.sort,
  });

  return (
    <div className={styles.filterBar} data-busy={isPending || undefined}>
      <div className={styles.buttons}>
        {groups.map((group) => (
          <Panel key={group.name} name={group.name} set={group.set}>
            {group.body}
          </Panel>
        ))}
      </div>
      <Button
        className={styles.phoneFilters}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setOpen(true)}
      >
        <Icon name="sliders" size="sm" />
        <span className={styles.word}>Filters</span>
        {setCount > 0 ? <span className={styles.setCount}>{setCount}</span> : null}
      </Button>
      {chips.length > 0 ? (
        <ul className={styles.on} aria-label="Filters that are on">
          {chips.map((each) => (
            <li key={each.key}>
              <Link
                href={`/jobs${toQuery(filters, { ...each.without, page: 1 })}`}
                scroll={false}
                aria-label={`Remove ${each.label}`}
              >
                {each.label}
                <Icon name="x" size="sm" />
              </Link>
            </li>
          ))}
          {chips.length > 1 ? (
            <li>
              <Link href={`/jobs${cleared}`} scroll={false} className={styles.clear}>
                Clear all
              </Link>
            </li>
          ) : null}
        </ul>
      ) : null}
      <Drawer
        title="Filters"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button variant="primary" busy={isPending} onClick={() => setOpen(false)}>
              {total === 0
                ? 'No jobs fit'
                : `Show ${total.toLocaleString('en-IN')} ${total === 1 ? 'job' : 'jobs'}`}
            </Button>
            <Button
              variant="quiet"
              disabled={setCount === 0}
              onClick={() =>
                go({
                  ...NO_FILTERS,
                  isWorld: shown.isWorld,
                  sort: shown.sort,
                  q: shown.q,
                  isDeep: shown.isDeep,
                })
              }
            >
              Clear all
            </Button>
          </>
        }
      >
        <div className={styles.sheet}>
          <section aria-label="Sort" className={styles.one}>
            <h3>Sort</h3>
            <div>
              {sorts.map((each) => (
                <label key={each.value}>
                  <input
                    type="radio"
                    name="sort"
                    checked={shown.sort === each.value}
                    onChange={() => go({ sort: each.value as JobFilters['sort'] })}
                  />
                  <span>{each.label}</span>
                </label>
              ))}
            </div>
          </section>
          <section aria-label="Where">
            <h3>Where</h3>
            <Segmented
              label="Where the jobs are"
              current={shown.isWorld ? 'all' : 'near'}
              options={[
                { value: 'near', label: 'India or remote', count: counts.where.near ?? 0 },
                { value: 'all', label: 'Everywhere', count: counts.where.all ?? 0 },
              ]}
              onChange={(where) => go({ isWorld: where === 'all' })}
              isBlock
            />
          </section>
          {groups.map((group) => (
            <section key={group.name} aria-label={group.name}>
              <h3>{group.name}</h3>
              <div className={styles.panelIn}>{group.body}</div>
            </section>
          ))}
        </div>
      </Drawer>
    </div>
  );
}

function Panel({ name, set, children }: { name: string; set: number; children: ReactNode }) {
  const id = useId();
  return (
    <div className={styles.panelRoot}>
      <button
        type="button"
        popoverTarget={id}
        className={styles.panelButton}
        data-set={set > 0 || undefined}
      >
        {name}
        {set > 0 ? (
          <b>
            {set}
            <span className="visually-hidden"> chosen</span>
          </b>
        ) : null}
        <Icon name="down" size="sm" />
      </button>
      <div id={id} popover="auto" role="group" aria-label={name} className={styles.panel}>
        <div className={styles.panelIn}>{children}</div>
      </div>
    </div>
  );
}

function Tick({
  label,
  count,
  most,
  isOn,
  onPick,
}: {
  label: string;
  count: number;
  /** The largest number in its list: its own is drawn against it. */
  most?: number;
  isOn: boolean;
  onPick: () => void;
}) {
  return (
    <label className={styles.tick}>
      {most ? (
        <svg aria-hidden="true" width="100%" height="100%">
          <rect width={`${Math.round((100 * count) / most)}%`} height="100%" rx="6" />
        </svg>
      ) : null}
      <input type="checkbox" checked={isOn} onChange={onPick} />
      <i aria-hidden="true">
        <Icon name="check" size="sm" />
      </i>
      <span>{shownName(label)}</span>
      <b>{count.toLocaleString('en-IN')}</b>
    </label>
  );
}

/** Several of a list. What would show nothing is left out, unless it is on. */
function Options({
  legend,
  options,
  counts,
  picked,
  keepsOrder,
  onToggle,
}: {
  legend: string;
  options: Choice[];
  counts: Record<string, number>;
  picked: string[];
  keepsOrder: boolean;
  onToggle: (value: string) => void;
}) {
  const [typed, setTyped] = useState('');
  const known = new Set(options.map((option) => option.value));
  const all = [
    ...options,
    ...picked.filter((value) => !known.has(value)).map((value) => ({ value, label: value })),
  ].filter((option) => counts[option.value] || picked.includes(option.value));
  if (all.length === 0) return null;
  const count = (option: Choice) => counts[option.value] ?? 0;
  const ordered = keepsOrder
    ? all
    : [...all].sort((a, b) => count(b) - count(a) || a.label.localeCompare(b.label));
  const wanted = typed.trim().toLowerCase();
  const offered = ordered
    .filter((option) => option.label.toLowerCase().includes(wanted))
    .slice(0, SHOWN);
  const most = Math.max(1, ...all.map(count));
  return (
    <fieldset className={styles.options}>
      <legend>{legend}</legend>
      {all.length > LONG ? (
        <input
          type="search"
          className={styles.find}
          aria-label={`Find in ${legend.toLowerCase()}`}
          placeholder={`Find in ${all.length}`}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      ) : null}
      <div className={styles.scroll}>
        {offered.map((option) => (
          <Tick
            key={option.value}
            label={option.label}
            count={count(option)}
            most={most}
            isOn={picked.includes(option.value)}
            onPick={() => onToggle(option.value)}
          />
        ))}
        {offered.length === 0 ? <p className={styles.note}>Nothing here has that name.</p> : null}
      </div>
    </fieldset>
  );
}

/** One of a few. */
function One({
  legend,
  any,
  value,
  options,
  counts,
  onPick,
}: {
  legend: string;
  any: string;
  value: number | null;
  options: { value: number; label: string }[];
  counts: Record<string, number>;
  onPick: (value: number | null) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.one}>
      <legend>{legend}</legend>
      <div>
        {[{ value: null, label: any }, ...options].map((option) => {
          const count = option.value === null ? null : (counts[String(option.value)] ?? 0);
          return (
            <label key={option.label}>
              <input
                type="radio"
                name={name}
                checked={value === option.value}
                disabled={count === 0 && value !== option.value}
                onChange={() => onPick(option.value)}
              />
              <span>{shownName(option.label)}</span>
              {count === null ? null : <b>{count.toLocaleString('en-IN')}</b>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** How the list is ordered. A menu of the system: it is chosen once and left alone. */
export function SortMenu({ filters, options }: { filters: JobFilters; options: Choice[] }) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  return (
    <label className={styles.sort} aria-busy={isPending}>
      <span>Sort</span>
      <select
        value={filters.sort}
        onChange={(event) => {
          const sort = event.target.value as JobFilters['sort'];
          start(() =>
            router.push(`/jobs${toQuery(filters, { sort, page: 1 })}`, { scroll: false }),
          );
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <Icon name="down" size="sm" />
    </label>
  );
}
