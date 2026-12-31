'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useOptimistic, useRef, useState, useTransition } from 'react';
import { countApplicantsAction, searchApplicantsAction } from '@/app/actions/hiring';
import { reach } from '@/components/forms';
import {
  Button,
  Field,
  FilterRow,
  Icon,
  SortPill,
  type FilterCounts,
  type FilterGroup,
  type Filtering,
  type FilterPart,
  type Picked,
} from '@/components/ui';
import { otherNamesOf } from '@/modules/roles/place-names';
import {
  APPLICANT_SORTS,
  isNarrowed,
  narrowingQuery,
  NOT_NARROWED,
  type NarrowChoices,
} from '../narrow';
import { applicantsHref, type ApplicantsPlace } from './applicants-place';
import styles from './applicant-filters.module.css';

/** Long enough to finish a word. */
const PAUSE_MS = 350;

const SORT: FilterGroup = {
  key: 'sort',
  legend: 'Sort by',
  kind: 'one',
  usual: ['waiting'],
  isFixed: true,
  hasNoCounts: true,
  options: [
    { value: 'waiting', label: 'Waiting for you' },
    { value: 'newest', label: 'Newest' },
    { value: 'years', label: 'Most years' },
  ],
};

interface RoleChoice {
  roleId: number;
  title: string;
  isOpen: boolean;
  total: number;
}
const one = (value: string | number | null) => (value === null ? [] : [String(value)]);
const toPicked = ({ roleId, narrowing }: ApplicantsPlace): Picked => ({
  role: one(roleId),
  years: one(narrowing.minYears),
  city: narrowing.cities,
  notice: one(narrowing.maxNotice),
  answer: narrowing.answer ? [`${narrowing.answer.questionId}.${narrowing.answer.value}`] : [],
  sort: [narrowing.sort],
});
function fromPicked(picked: Picked, place: ApplicantsPlace): ApplicantsPlace {
  const number = (key: string) => (picked[key]?.[0] ? Number(picked[key][0]) : null);
  const roleId = number('role');
  const [questionId, value] = picked.answer?.[0]?.split('.') ?? [];
  return {
    ...place,
    roleId,
    narrowing: {
      ...place.narrowing,
      minYears: number('years'),
      cities: picked.city ?? [],
      maxNotice: number('notice'),
      // An answer belongs to the questions of one role.
      answer:
        questionId && value && roleId === place.roleId
          ? { questionId: Number(questionId), value }
          : null,
      sort: APPLICANT_SORTS.find((sort) => sort === picked.sort?.[0]) ?? 'waiting',
    },
  };
}

function partsOf(roles: RoleChoice[], choices: NarrowChoices): FilterPart[] {
  const promptOf = (value: string) =>
    choices.answers.find(({ questionId }) => value.startsWith(`${questionId}.`))?.prompt;
  const shared = 'Finds only people who shared it.';
  return [
    {
      name: 'Role',
      groups: [
        {
          key: 'role',
          legend: 'Role',
          kind: 'one',
          any: 'All roles',
          nameOf: () => 'This role',
          options: roles.map((role) => ({
            value: String(role.roleId),
            label: `${role.title}${role.isOpen ? '' : ', closed'}`,
            short: role.title,
          })),
        },
      ],
    },
    {
      name: 'Experience',
      groups: [
        {
          key: 'years',
          legend: 'Years of experience',
          kind: 'one',
          any: 'Any experience',
          nameOf: (value) => `${value} years or more`,
          options: choices.years,
        },
      ],
    },
    {
      name: 'Place',
      find: 'Find a city',
      isPlaces: true,
      note: shared,
      groups: [
        {
          key: 'city',
          place: 'city',
          legend: 'City',
          kind: 'many',
          options: choices.cities,
          wordsOf: (city) =>
            otherNamesOf(choices.cities.find(({ value }) => value === city)?.label ?? city),
        },
      ],
    },
    {
      name: 'Notice',
      note: shared,
      groups: [
        {
          key: 'notice',
          legend: 'Notice period',
          kind: 'one',
          any: 'Any notice period',
          nameOf: (value) => `Up to ${value} days`,
          options: choices.notice,
        },
      ],
    },
    {
      name: 'Answers',
      groups: [
        {
          key: 'answer',
          legend: 'What they answered',
          kind: 'one',
          any: 'Any answer',
          sectionOf: promptOf,
          options: choices.answers.flatMap(({ questionId, choices: given }) =>
            given.map((choice) => ({ ...choice, value: `${questionId}.${choice.value}` })),
          ),
        },
      ],
    },
  ];
}
const countsOf = (roles: RoleChoice[], choices: NarrowChoices): FilterCounts => {
  const by = (options: { value: string; count: number }[]) =>
    Object.fromEntries(options.map(({ value, count }) => [value, count]));
  return {
    role: by(roles.map(({ roleId, total }) => ({ value: String(roleId), count: total }))),
    years: by(choices.years),
    city: by(choices.cities),
    notice: by(choices.notice),
    answer: by(
      choices.answers.flatMap(({ questionId, choices: given }) =>
        given.map(({ value, count }) => ({ value: `${questionId}.${value}`, count })),
      ),
    ),
  };
};

/**
 * Finding somebody among many: a search over what they sent, the role, the few facts that can be
 * compared, and the order. On a phone all of it is behind one button.
 */
export function ApplicantFilters({
  place,
  roles,
  choices,
  shown,
  everyone,
  isRoleOnly,
}: {
  place: ApplicantsPlace;
  roles: RoleChoice[];
  choices: NarrowChoices;
  /** How many the list or the board has now. */
  shown: number;
  everyone: number;
  /** Too few people to search or to put in order. */
  isRoleOnly: boolean;
}) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  // What was applied shows at once; the list follows.
  const [chosen, setChosen] = useOptimistic(place);
  /** A search that got no answer: the list stays, and it can be asked again. */
  const [missed, setMissed] = useState<ApplicantsPlace | null>(null);
  const go = (next: ApplicantsPlace) => {
    setMissed(null);
    start(async () => {
      setChosen(next);
      const { words } = next.narrowing;
      if (words !== chosen.narrowing.words) {
        const kept = await reach(() => searchApplicantsAction(words));
        if (!kept.ok) return setMissed(next);
      }
      start(() => {
        router.replace(applicantsHref(next), { scroll: false });
        router.refresh();
      });
    });
  };
  const { words } = chosen.narrowing;
  const search = (typed: string) =>
    go({ ...chosen, narrowing: { ...chosen.narrowing, words: typed } });
  const parts = partsOf(roles, choices);
  const filtering: Filtering = {
    picked: toPicked(chosen),
    counts: countsOf(roles, choices),
    total: shown,
    noun: ['person', 'people'],
    isPending,
    countFor: async (picked) => {
      const { roleId, stage, view, narrowing } = fromPicked(picked, chosen);
      const found = await reach(() =>
        countApplicantsAction({
          roleId,
          stage: view === 'list' ? stage : null,
          narrowing: narrowingQuery(narrowing),
        }),
      );
      return found.ok ? found : null;
    },
    onApply: (picked) => go(fromPicked(picked, chosen)),
  };
  return (
    <div
      data-testid="applicant-filters"
      className={styles.filters}
      data-short={isRoleOnly || undefined}
    >
      {isRoleOnly ? null : <Search words={words} onSearch={search} />}
      <FilterRow
        label="Filters"
        parts={isRoleOnly ? parts.slice(0, 1) : parts}
        {...(isRoleOnly ? {} : { sort: SORT })}
        filtering={filtering}
      >
        <div className={styles.onPhone}>
          <Search words={words} onSearch={search} />
        </div>
      </FilterRow>
      <p className={styles.found} role="status" data-busy={isPending || undefined}>
        {isNarrowed(place.narrowing) ? (
          <>
            <span>
              <b>{shown}</b> of {everyone} people
            </span>
            {words ? (
              <Button size="sm" variant="quiet" onClick={() => search('')}>
                Clear search
              </Button>
            ) : null}
          </>
        ) : null}
      </p>
      {missed ? (
        <p role="alert" className={styles.missed}>
          Could not load.
          <Button size="sm" onClick={() => go(missed)}>
            Try again
          </Button>
        </p>
      ) : null}
      {isRoleOnly ? null : <SortPill sort={SORT} filtering={filtering} />}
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
