'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useOptimistic, useRef, useState, useTransition } from 'react';
import { searchApplicantsAction } from '@/app/actions/hiring';
import { Button, Drawer, Field, Icon, SelectField } from '@/components/ui';
import { isNarrowed, NOT_NARROWED, type NarrowChoices, type Narrowing } from '../narrow';
import { applicantsHref, type ApplicantsPlace } from './applicants-place';
import styles from './applicant-filters.module.css';

/** Long enough to finish a word. */
const PAUSE_MS = 350;

const SORT_LABEL = {
  waiting: 'Waiting for you first',
  newest: 'Newest first',
  years: 'Most years first',
} as const;

/**
 * Finding somebody among many: a search over what they sent, the few facts that can be compared,
 * and the order. The facts and the order are behind one button; on a phone the search is too.
 */
export function ApplicantFilters({
  place,
  choices,
  shown,
  everyone,
}: {
  place: ApplicantsPlace;
  choices: NarrowChoices;
  /** How many the list or the board has now. */
  shown: number;
  everyone: number;
}) {
  const router = useRouter();
  const [isOpen, setOpen] = useState(false);
  const [isPending, start] = useTransition();
  // What was chosen shows at once; the list follows.
  const [chosen, setChosen] = useOptimistic(place.narrowing);
  const go = (change: Partial<Narrowing>) => {
    const narrowing = { ...chosen, ...change };
    start(async () => {
      setChosen(narrowing);
      if (narrowing.words !== chosen.words) await searchApplicantsAction(narrowing.words);
      start(() => {
        router.replace(applicantsHref({ ...place, narrowing }), { scroll: false });
        router.refresh();
      });
    });
  };

  const { sort, minYears, city, maxNotice, answer } = chosen;
  const setCount = [minYears, city, maxNotice, answer].filter((value) => value !== null).length;
  const facts = (
    <>
      <Pick
        label="Years of experience"
        any="Any years"
        value={minYears === null ? '' : String(minYears)}
        choices={choices.years}
        named={(value) => `${value} years or more`}
        onPick={(value) => go({ minYears: value ? Number(value) : null })}
      />
      <Pick
        label="City"
        any="Any city"
        value={city ?? ''}
        choices={choices.cities}
        named={(value) => value}
        onPick={(value) => go({ city: value || null })}
      />
      <Pick
        label="Notice period"
        any="Any notice period"
        value={maxNotice === null ? '' : String(maxNotice)}
        choices={choices.notice}
        named={(value) => `Up to ${value} days`}
        onPick={(value) => go({ maxNotice: value ? Number(value) : null })}
      />
      {choices.answers.length > 0 || answer ? (
        <SelectField
          label="An answer"
          name="answer"
          value={answer ? `${answer.questionId}.${answer.value}` : ''}
          data-on={answer !== null || undefined}
          onChange={(event) => {
            const [questionId, value] = event.target.value.split('.');
            go({ answer: questionId && value ? { questionId: Number(questionId), value } : null });
          }}
        >
          <option value="">Any answer</option>
          {choices.answers.map((question) => (
            <optgroup key={question.questionId} label={question.prompt}>
              {question.choices.map((choice) => (
                <option key={choice.value} value={`${question.questionId}.${choice.value}`}>
                  {choice.label} ({choice.count})
                </option>
              ))}
            </optgroup>
          ))}
        </SelectField>
      ) : null}
      <SelectField
        label="Order"
        name="sort"
        value={sort}
        onChange={(event) => go({ sort: event.target.value as Narrowing['sort'] })}
      >
        {Object.entries(SORT_LABEL).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
    </>
  );
  const isLeftOut = city !== null || maxNotice !== null;
  return (
    <div data-testid="applicant-filters" className={styles.filters}>
      <div className={styles.bar}>
        <Search words={chosen.words} onSearch={(words) => go({ words })} />
        <Button
          className={styles.more}
          aria-haspopup="dialog"
          aria-label="Search and filters"
          onClick={() => setOpen(true)}
        >
          <span className={styles.asSearch}>
            <Icon name="search" />
          </span>
          <span className={styles.asFilters}>
            <Icon name="sliders" size="sm" />
            Filters
          </span>
          {setCount > 0 ? <b>{setCount}</b> : null}
        </Button>
      </div>
      <p className={styles.found} role="status" data-busy={isPending || undefined}>
        {isNarrowed(place.narrowing) ? (
          <>
            <span>
              <b>{shown}</b> of {everyone} people
            </span>
            <Button size="sm" variant="quiet" onClick={() => go({ ...NOT_NARROWED, sort })}>
              Clear
            </Button>
          </>
        ) : null}
      </p>
      <Drawer
        title="Search and filters"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button variant="primary" busy={isPending} onClick={() => setOpen(false)}>
              {shown === 0 ? 'Nobody fits' : `Show ${shown} ${shown === 1 ? 'person' : 'people'}`}
            </Button>
            <Button
              variant="quiet"
              disabled={setCount === 0 && sort === 'waiting'}
              onClick={() => go({ ...NOT_NARROWED, words: chosen.words })}
            >
              Clear all
            </Button>
          </>
        }
      >
        <div className={styles.sheet}>
          <Search words={chosen.words} onSearch={(words) => go({ words })} />
          {facts}
          {isLeftOut ? (
            <p className={styles.note}>City and notice period find only people who shared them.</p>
          ) : null}
        </div>
      </Drawer>
    </div>
  );
}

/** Everybody again, from a list nobody fits. */
export function ShowEveryone({ place }: { place: ApplicantsPlace }) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  return (
    <Button
      busy={isPending}
      onClick={() =>
        start(async () => {
          await searchApplicantsAction('');
          start(() => {
            router.replace(applicantsHref({ ...place, narrowing: NOT_NARROWED }));
            router.refresh();
          });
        })
      }
    >
      Clear search and filters
    </Button>
  );
}

/** Follows the typing after a pause. Enter does not wait. */
function Search({ words, onSearch }: { words: string; onSearch: (words: string) => void }) {
  const [typed, setTyped] = useState(words);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // What was last asked for: when the page says otherwise, it was changed elsewhere ("Clear").
  const [asked, setAsked] = useState(words);
  if (words !== asked && typed.trim() === asked) {
    setAsked(words);
    setTyped(words);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  const ask = (value: string) => {
    clearTimeout(timer.current);
    const next = value.replace(/\s+/g, ' ').trim();
    if (next === asked) return;
    setAsked(next);
    onSearch(next);
  };
  return (
    <form
      role="search"
      className={styles.search}
      onSubmit={(event) => {
        event.preventDefault();
        ask(typed);
      }}
    >
      <Icon name="search" size="sm" />
      <Field
        label="Search applicants"
        hideLabel
        name="applicant-words"
        type="search"
        placeholder="Name, idea, skill"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={80}
        value={typed}
        onChange={(event) => {
          const { value } = event.target;
          setTyped(value);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => ask(value), PAUSE_MS);
        }}
      />
    </form>
  );
}

/** One fact to choose by. Left out when it cannot tell these people apart. */
function Pick({
  label,
  any,
  value,
  choices,
  named,
  onPick,
}: {
  label: string;
  any: string;
  value: string;
  choices: NarrowChoices['years'];
  /** For a choice that is on and no longer one of them. */
  named: (value: string) => string;
  onPick: (value: string) => void;
}) {
  if (choices.length === 0 && value === '') return null;
  const isListed = value === '' || choices.some((choice) => choice.value === value);
  return (
    <SelectField
      label={label}
      name={label}
      value={value}
      data-on={value !== '' || undefined}
      onChange={(event) => onPick(event.target.value)}
    >
      <option value="">{any}</option>
      {isListed ? null : <option value={value}>{named(value)}</option>}
      {choices.map((choice) => (
        <option key={choice.value} value={choice.value}>
          {choice.label}
        </option>
      ))}
    </SelectField>
  );
}
