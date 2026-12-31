'use client';

import { useRouter } from 'next/navigation';
import { useOptimistic, useState, useTransition } from 'react';
import { Button, Drawer, Icon, SelectField } from '@/components/ui';
import { ENGAGEMENT_LABEL, ENGAGEMENTS, type Engagement } from '@/lib/engagement';
import { peopleHref, type PeopleFilters as Filters } from '../filters';
import phone from '@/components/ui/phone.module.css';
import styles from './people.module.css';

const YEARS = [2, 4, 6, 8, 10, 15];
const NOTICE = [0, 15, 30, 45, 60, 90];

/** One row over the list; behind one button where there is no room for it. */
export function PeopleFilters({
  roles,
  roleId,
  filters: saved,
  cities,
  roleSkills,
  shown,
  everyone,
}: {
  roles: { roleId: number; title: string }[];
  roleId: number;
  filters: Filters;
  cities: string[];
  roleSkills: string[];
  shown: number;
  everyone: number;
}) {
  const router = useRouter();
  const [isOpen, setOpen] = useState(false);
  const [isPending, start] = useTransition();
  const [filters, setFilters] = useOptimistic(saved);
  const go = (change: Partial<Filters>) => {
    const next = { ...filters, ...change };
    start(() => {
      setFilters(next);
      router.replace(peopleHref(roleId, next), { scroll: false });
    });
  };
  const clear = () =>
    go({ work: null, minYears: null, city: null, isRemote: false, skills: [], maxNotice: null });
  const { work, minYears, city, isRemote, skills, maxNotice } = filters;
  const count =
    [work, minYears, city, maxNotice].filter((value) => value !== null).length +
    Number(isRemote) +
    skills.length;
  const picks = (
    <>
      <SelectField
        label="Kind of work"
        name="work"
        value={work ?? ''}
        data-on={work !== null || undefined}
        onChange={(event) => go({ work: (event.target.value || null) as Engagement | null })}
      >
        <option value="">Any kind of work</option>
        {ENGAGEMENTS.map((kind) => (
          <option key={kind} value={kind}>
            {ENGAGEMENT_LABEL[kind]}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Years of work"
        name="years"
        value={minYears ?? ''}
        data-on={minYears !== null || undefined}
        onChange={(event) => go({ minYears: Number(event.target.value) || null })}
      >
        <option value="">Any years</option>
        {YEARS.map((each) => (
          <option key={each} value={each}>
            {each} years or more
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Place"
        name="place"
        value={isRemote ? 'remote' : (city ?? '')}
        data-on={city !== null || isRemote || undefined}
        onChange={(event) => {
          const { value } = event.target;
          go({ isRemote: value === 'remote', city: value && value !== 'remote' ? value : null });
        }}
      >
        <option value="">Any place</option>
        <option value="remote">Open to remote</option>
        {[...new Set([...cities, ...(city ? [city] : [])])].map((each) => (
          <option key={each} value={each}>
            {each}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Notice period"
        name="notice"
        value={maxNotice ?? ''}
        data-on={maxNotice !== null || undefined}
        onChange={(event) =>
          go({ maxNotice: event.target.value === '' ? null : Number(event.target.value) })
        }
      >
        <option value="">Any notice</option>
        {NOTICE.map((each) => (
          <option key={each} value={each}>
            {each === 0 ? 'Can join at once' : `Up to ${each} days`}
          </option>
        ))}
      </SelectField>
    </>
  );
  const skillPicks =
    roleSkills.length > 0 ? (
      <div className={styles.must} role="group" aria-label="Must have the skill">
        <span>Must have</span>
        {roleSkills.map((name) => {
          const isOn = skills.includes(name);
          return (
            <button
              key={name}
              type="button"
              aria-pressed={isOn}
              onClick={() =>
                go({ skills: isOn ? skills.filter((each) => each !== name) : [...skills, name] })
              }
            >
              {name}
            </button>
          );
        })}
      </div>
    ) : null;
  return (
    <div className={styles.filters} data-testid="people-filters">
      <div className={styles.search}>
        <label className={styles.role}>
          <span>People for</span>
          <select
            aria-label="Role to search for"
            value={roleId}
            onChange={(event) => router.push(peopleHref(Number(event.target.value)))}
          >
            {roles.map((role) => (
              <option key={role.roleId} value={role.roleId}>
                {role.title}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.picks}>{picks}</div>
        <Button className={styles.more} aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <Icon name="sliders" size="sm" />
          Filters
          {count > 0 ? <b>{count}</b> : null}
        </Button>
      </div>
      <div className={styles.wide}>{skillPicks}</div>
      <p className={styles.found} role="status" data-busy={isPending || undefined}>
        <span>
          {count > 0 ? (
            <>
              <b>{shown}</b> of {everyone} people
              {maxNotice === null ? '' : '. Notice finds only people who share it'}
            </>
          ) : (
            <>
              <b>{everyone}</b> {everyone === 1 ? 'person' : 'people'}
              <span className={phone.wide}>. Most of what the role asks for comes first.</span>
            </>
          )}
        </span>
        {count > 0 ? (
          <button type="button" onClick={clear}>
            Clear filters
          </button>
        ) : null}
      </p>
      <Drawer
        title="Filters"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button variant="primary" busy={isPending} onClick={() => setOpen(false)}>
              {shown === 0 ? 'Nobody fits' : `Show ${shown} ${shown === 1 ? 'person' : 'people'}`}
            </Button>
            <Button variant="quiet" disabled={count === 0} onClick={clear}>
              Clear all
            </Button>
          </>
        }
      >
        <div className={styles.sheet}>
          {picks}
          {skillPicks}
        </div>
      </Drawer>
    </div>
  );
}
