'use client';

import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition } from 'react';
import { FilterSheet, Icon, SelectField, type IconName } from '@/components/ui';
import type { InsiderFilters } from '../browse';
import {
  LANGUAGE_LABEL,
  LANGUAGES,
  SESSION_KINDS,
  TOPIC_SHORT,
  TOPICS,
  type Topic,
} from '../constants';
import styles from './meet.module.css';

export const TOPIC_ICON: Record<Topic, IconName> = {
  team: 'people',
  role: 'briefcase',
  interview_process: 'flag',
  career: 'star',
  profile_review: 'eye',
  practice: 'mic',
};

/** What do you want to know, and where. Every press shows at once, and lives in the address. */
export function FindInsiders({
  filters,
  companies,
  found,
}: {
  filters: InsiderFilters;
  companies: { id: number; name: string }[];
  /** How many people that shows. Null when there is more than one page of them. */
  found: number | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [now, setNow] = useOptimistic({ ...filters, page: 1 });
  const go = (change: Partial<InsiderFilters>) => {
    const next = { ...now, ...change };
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value !== null && key !== 'page') query.set(key, String(value));
    }
    const text = query.toString();
    startTransition(() => {
      setNow(next);
      router.replace(text ? `/insiders?${text}` : '/insiders', { scroll: false });
    });
  };
  const isFiltered = Object.entries(now).some(([key, value]) => key !== 'page' && value !== null);
  const inSheet = [now.companyId, now.language, now.minutes, now.mine].filter(
    (value) => value !== null,
  ).length;
  // In the open beside the topics, and in the sheet on a phone.
  const fields = (
    <>
      <SelectField
        label="Company"
        name="companyId"
        value={now.companyId ?? ''}
        onChange={(event) => go({ companyId: Number(event.target.value) || null })}
      >
        <option value="">Any company</option>
        {companies.map((company) => (
          <option key={company.id} value={company.id}>
            {company.name}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Language"
        name="language"
        value={now.language ?? ''}
        onChange={(event) =>
          go({ language: LANGUAGES.find((one) => one === event.target.value) ?? null })
        }
      >
        <option value="">Any language</option>
        {LANGUAGES.map((language) => (
          <option key={language} value={language}>
            {LANGUAGE_LABEL[language]}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Length"
        name="minutes"
        value={now.minutes ?? ''}
        onChange={(event) => go({ minutes: Number(event.target.value) || null })}
      >
        <option value="">Any length</option>
        {SESSION_KINDS.map((kind) => (
          <option key={kind.minutes} value={kind.minutes}>
            {kind.minutes} minutes
          </option>
        ))}
      </SelectField>
      <label className={styles.mine}>
        <input
          type="checkbox"
          checked={now.mine === '1'}
          onChange={(event) => go({ mine: event.target.checked ? '1' : null })}
        />
        <span>Only companies I have a match or pitch with</span>
      </label>
    </>
  );
  return (
    <section className={styles.find} aria-label="Find an insider" data-busy={pending || undefined}>
      <div className={styles.findTop}>
        <h2 id="want">What do you want to find out?</h2>
        <FilterSheet
          set={inSheet}
          isBusy={pending}
          show={
            found === null
              ? 'Show people'
              : found === 0
                ? 'Nobody fits'
                : `Show ${found} ${found === 1 ? 'person' : 'people'}`
          }
          onClear={() => go({ companyId: null, language: null, minutes: null, mine: null })}
        >
          {fields}
        </FilterSheet>
      </div>
      <div className={styles.wants} role="group" aria-labelledby="want">
        {TOPICS.map((topic) => (
          <button
            key={topic}
            type="button"
            aria-pressed={now.topic === topic}
            onClick={() => go({ topic: now.topic === topic ? null : topic })}
          >
            <Icon name={TOPIC_ICON[topic]} size="sm" />
            {TOPIC_SHORT[topic]}
          </button>
        ))}
      </div>
      <div className={styles.where}>
        {fields}
        {isFiltered ? (
          <button
            type="button"
            className={styles.clear}
            onClick={() =>
              go({ companyId: null, topic: null, language: null, minutes: null, mine: null })
            }
          >
            Clear
          </button>
        ) : null}
      </div>
    </section>
  );
}
