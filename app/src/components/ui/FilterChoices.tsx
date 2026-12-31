'use client';

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';
import {
  chosenIn,
  commonFirst,
  offeredIn,
  type FilterCounts,
  type FilterGroup,
  type FilterOption,
  type Picked,
} from './filtering';
import styles from './Filters.module.css';

/** Choices as they are tried, before they count. */
export interface Trying {
  now: Picked;
  counts: FilterCounts;
  change: (next: Picked) => void;
}

/** Longer than this and a list shows its first few, with a field to find the others. */
const SHORT = 8;

function Find({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className={styles.find}>
      <Icon name="search" size="sm" />
      <input
        type="search"
        aria-label={label}
        placeholder={hint}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event: KeyboardEvent) => event.key === 'Enter' && event.preventDefault()}
      />
    </div>
  );
}

/** One choice: a box or a dot, what it is, and how many it finds. */
function Row({
  kind,
  name,
  label,
  about,
  count,
  isOn,
  isPartly,
  onPress,
}: {
  kind: FilterGroup['kind'];
  name?: string;
  label: string;
  about?: string | undefined;
  count?: number | undefined;
  isOn: boolean;
  /** Something within it is on. */
  isPartly?: boolean;
  onPress: () => void;
}) {
  const isMany = kind === 'many';
  return (
    <label className={styles.choice} data-partly={isPartly || undefined}>
      <input type={isMany ? 'checkbox' : 'radio'} name={name} checked={isOn} onChange={onPress} />
      <i aria-hidden="true">{isMany ? <Icon name="check" size="sm" /> : null}</i>
      <span>
        {label}
        {about ? <small>{about}</small> : null}
      </span>
      {count === undefined ? null : <b>{count.toLocaleString('en-IN')}</b>}
    </label>
  );
}

/** The choices of one part, each group under its name. */
export function Groups({
  groups,
  draft,
  find,
  isAlone,
}: {
  groups: FilterGroup[];
  draft: Trying;
  /** One field that finds in all of them. */
  find?: string | undefined;
  /** The heading over it says what it is: its own name is only heard. */
  isAlone?: boolean;
}) {
  const [typed, setTyped] = useState('');
  const wanted = typed.trim().toLowerCase();
  const isFoundNowhere =
    wanted !== '' &&
    groups.every(
      (group) =>
        findIn(group, offeredIn(group, draft.counts[group.key] ?? {}, []), wanted).length === 0,
    );
  const choices = groups.map((group) => (
    <Choices
      key={group.key}
      shared={find === undefined ? undefined : wanted}
      group={group}
      counts={draft.counts[group.key] ?? {}}
      chosen={chosenIn(group, draft.now)}
      isAlone={isAlone}
      onChange={(values) =>
        draft.change({
          ...draft.now,
          ...Object.fromEntries((group.clears ?? []).map((key) => [key, []])),
          [group.key]: values,
        })
      }
    />
  ));
  if (find === undefined) return choices;
  return (
    <>
      <Find label={find} hint={find} value={typed} onChange={setTyped} />
      {choices}
      {isFoundNowhere ? (
        <p className={styles.note}>None there with the filters that are on.</p>
      ) : null}
    </>
  );
}

const findIn = <Option extends FilterOption>(
  group: FilterGroup,
  options: Option[],
  wanted: string,
): Option[] =>
  options.filter((option) =>
    `${option.label} ${group.sectionOf?.(option.value) ?? ''}`.toLowerCase().includes(wanted),
  );

function Choices({
  group,
  counts,
  chosen,
  isAlone,
  shared,
  onChange,
}: {
  group: FilterGroup;
  counts: Record<string, number>;
  chosen: string[];
  isAlone?: boolean | undefined;
  /** What the one field over all the groups looks for. Without one a long group has its own. */
  shared?: string | undefined;
  onChange: (values: string[]) => void;
}) {
  const name = useId();
  const [typed, setTyped] = useState('');
  const [isWhole, setWhole] = useState(false);
  const all = offeredIn(group, counts, chosen);
  if (all.length === 0) return null;
  const wanted = shared ?? typed.trim().toLowerCase();
  const found = findIn(group, all, wanted);
  if (shared && found.length === 0) return null;
  const isLong = all.length > SHORT + 1;
  const shown = isLong && !wanted && !isWhole ? found.slice(0, SHORT) : found;
  const isMany = group.kind === 'many';
  const pick = (value: string) =>
    onChange(
      !isMany
        ? [value]
        : chosen.includes(value)
          ? chosen.filter((each) => each !== value)
          : [...chosen, value],
    );
  // Those of one heading together, the headings in the order of their first choice.
  const sections = new Map<string, typeof shown>();
  for (const option of shown) {
    const title = group.sectionOf?.(option.value) ?? '';
    sections.set(title, [...(sections.get(title) ?? []), option]);
  }
  return (
    <fieldset className={styles.group}>
      <legend className={isAlone ? 'visually-hidden' : undefined}>{group.legend}</legend>
      {isLong && shared === undefined ? (
        <Find
          label={`Find in ${group.legend.toLowerCase()}`}
          hint={`Find in ${all.length}`}
          value={typed}
          onChange={setTyped}
        />
      ) : null}
      {group.any && !wanted ? (
        <Row
          kind="one"
          name={name}
          label={group.any}
          isOn={chosen.length === 0}
          onPress={() => onChange([])}
        />
      ) : null}
      {[...sections].map(([title, options]) => (
        <div key={title} role={title ? 'group' : undefined} aria-label={title || undefined}>
          {title ? <h4>{title}</h4> : null}
          {options.map((option) => (
            <Row
              key={option.value}
              kind={group.kind}
              name={name}
              label={option.label}
              count={group.hasNoCounts ? undefined : option.count}
              isOn={chosen.includes(option.value)}
              onPress={() => pick(option.value)}
            />
          ))}
        </div>
      ))}
      {found.length === 0 && shared === undefined ? (
        <p className={styles.note}>None there with the filters that are on.</p>
      ) : null}
      {isLong && !wanted && !isWhole ? (
        <Button size="sm" variant="tonal" onClick={() => setWhole(true)}>
          Show all {all.length}
        </Button>
      ) : null}
    </fieldset>
  );
}

/** How many cities of India, and how many countries, stand open at first. */
const CITIES_FIRST = 8;
const COUNTRIES_FIRST = 6;

/**
 * One list of places, several at once: from home, India and its cities, then the countries abroad,
 * each opening to its own cities. A country stands for all of it: choosing one of its cities takes
 * that choice over, and the other way round. A list without countries has cities alone.
 */
export function Places({
  groups,
  draft,
  find,
  note,
}: {
  groups: FilterGroup[];
  draft: Trying;
  find: string;
  note?: string | undefined;
}) {
  const [typed, setTyped] = useState('');
  const [isAll, setAll] = useState(false);
  const wanted = typed.trim().toLowerCase();
  const by = (place: FilterGroup['place']) => groups.find((group) => group.place === place);
  const [home, everywhere, country, city] = [
    by('home'),
    by('everywhere'),
    by('country'),
    by('city'),
  ];
  const offered = (group: FilterGroup | undefined) =>
    group ? offeredIn(group, draft.counts[group.key] ?? {}, chosenIn(group, draft.now)) : [];
  const isOn = (group: FilterGroup | undefined, value: string) =>
    group !== undefined && chosenIn(group, draft.now).includes(value);
  const countryOf = (value: string) => city?.sectionOf?.(value) ?? '';
  const cities = offered(city);
  const countries = offered(country);
  const citiesIn = (name: string) => cities.filter(({ value }) => countryOf(value) === name);

  const toggle = (group: FilterGroup, value: string) => {
    const next: Picked = { ...draft.now };
    const now = chosenIn(group, draft.now);
    const isOff = now.includes(value);
    if (!isOff && group.place === 'everywhere') for (const each of groups) next[each.key] = [];
    if (!isOff && group.place !== 'everywhere' && everywhere) next[everywhere.key] = [];
    if (!isOff && group.place === 'country' && city)
      next[city.key] = chosenIn(city, draft.now).filter((each) => countryOf(each) !== value);
    if (!isOff && group.place === 'city' && country)
      next[country.key] = chosenIn(country, draft.now).filter((each) => each !== countryOf(value));
    next[group.key] = isOff ? now.filter((each) => each !== value) : [...now, value];
    draft.change(next);
  };
  const row = (
    group: FilterGroup,
    option: FilterOption & { count?: number },
    more: { about?: string; isPartly?: boolean } = {},
  ) => (
    <Row
      key={option.value}
      kind="many"
      label={option.label}
      count={option.count}
      isOn={isOn(group, option.value)}
      onPress={() => toggle(group, option.value)}
      {...more}
    />
  );
  const cityRows = (name: string, first: number) =>
    city ? (
      <Some
        options={citiesIn(name)}
        first={first}
        chosen={chosenIn(city, draft.now)}
        word="cities"
        row={(option) => row(city, option)}
      />
    ) : null;
  const open = (option: FilterOption & { count: number }, isOpen: boolean) => {
    const own = citiesIn(option.value);
    const isPartly = own.some(({ value }) => isOn(city, value));
    return (
      <Opening
        key={option.value}
        label={option.label}
        isOpen={isOpen || isPartly}
        head={country ? row(country, option, { isPartly }) : null}
      >
        {own.length > 0 ? cityRows(option.value, CITIES_FIRST) : null}
      </Opening>
    );
  };

  const field = <Find label={find} hint={find} value={typed} onChange={setTyped} />;
  if (wanted) {
    const places = [
      ...offered(home).map((option) => ({ group: home!, option })),
      ...countries.map((option) => ({ group: country!, option })),
      ...cities.map((option) => ({ group: city!, option })),
    ].filter(({ group, option }) =>
      ` ${option.label} ${group.wordsOf?.(option.value) ?? ''}`
        .toLowerCase()
        .includes(` ${wanted}`),
    );
    return (
      <>
        {field}
        <fieldset className={styles.group}>
          <legend className="visually-hidden">Places found</legend>
          {places.map(({ group, option }) =>
            row(group, option, group.place === 'city' ? { about: countryOf(option.value) } : {}),
          )}
        </fieldset>
        {places.length === 0 ? (
          <p className={styles.note}>None there with the filters that are on.</p>
        ) : null}
      </>
    );
  }
  const abroad = countries.filter(({ value }) => value !== country?.usualPlace);
  const own = countries.find(({ value }) => value === country?.usualPlace);
  const first = commonFirst(abroad, COUNTRIES_FIRST);
  const shown = isAll
    ? first
    : first.filter(
        ({ value }, index) =>
          index < COUNTRIES_FIRST ||
          isOn(country, value) ||
          citiesIn(value).some((each) => isOn(city, each.value)),
      );
  return (
    <>
      {field}
      <fieldset className={styles.group}>
        <legend className="visually-hidden">Places</legend>
        {offered(home).map((option) => row(home!, option))}
        {country ? (
          own ? (
            open(own, true)
          ) : null
        ) : city ? (
          <Some
            options={cities}
            first={CITIES_FIRST}
            chosen={chosenIn(city, draft.now)}
            word="cities"
            row={(option) => row(city, option)}
          />
        ) : null}
        {abroad.length > 0 ? (
          <div role="group" aria-label="Abroad" className={styles.abroad}>
            <h4>Abroad</h4>
            {offered(everywhere).map((option) => row(everywhere!, option))}
            {shown.map((option) => open(option, false))}
            {shown.length < abroad.length ? (
              <Button size="sm" variant="tonal" onClick={() => setAll(true)}>
                All {abroad.length} countries
              </Button>
            ) : null}
          </div>
        ) : null}
      </fieldset>
      {note ? <p className={styles.note}>{note}</p> : null}
    </>
  );
}

/** The most common first and the rest by name, behind one press. What is chosen is always seen. */
function Some<Option extends FilterOption & { count: number }>({
  options,
  first,
  chosen,
  word,
  row,
}: {
  options: Option[];
  first: number;
  chosen: string[];
  word: string;
  row: (option: Option) => ReactNode;
}) {
  const [isAll, setAll] = useState(false);
  const all = commonFirst(options, first);
  // One more line is no longer than the button that hides it.
  const isShort = all.length <= first + 1;
  return (
    <>
      {all
        .filter(({ value }, index) => isAll || isShort || index < first || chosen.includes(value))
        .map(row)}
      {isAll || isShort ? null : (
        <Button size="sm" variant="tonal" onClick={() => setAll(true)}>
          All {all.length} {word}
        </Button>
      )}
    </>
  );
}

/** A place with others within it, and a press that opens them. */
function Opening({
  label,
  isOpen: startsOpen,
  head,
  children,
}: {
  label: string;
  isOpen: boolean;
  head: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const [isOpen, setOpen] = useState(startsOpen);
  return (
    <div className={styles.opening}>
      <div>
        {head}
        {children ? (
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={id}
            aria-label={`Cities in ${label}`}
            onClick={() => setOpen(!isOpen)}
          >
            <Icon name="down" size="sm" />
          </button>
        ) : null}
      </div>
      {children && isOpen ? (
        <div id={id} role="group" aria-label={`Cities in ${label}`}>
          {children}
        </div>
      ) : null}
    </div>
  );
}
