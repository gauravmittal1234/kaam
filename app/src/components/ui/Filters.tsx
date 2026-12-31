'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type ToggleEvent,
} from 'react';
import { Button } from './Button';
import { Sideways } from './Deck';
import { Icon, type IconName } from './Icon';
import { Drawer } from './Overlay';
import {
  chosenIn,
  countSet,
  offeredIn,
  pillText,
  withoutGroups,
  type FilterCounts,
  type FilterGroup,
  type FilterOption,
  type FilterPart,
  type Picked,
} from './filtering';
import styles from './Filters.module.css';

/** A list that can be narrowed: what is on now, what each choice finds, and how to change it. */
export interface Filtering {
  picked: Picked;
  counts: FilterCounts;
  total: number;
  /** "job", "jobs": what the button says it will show. */
  noun: readonly [one: string, many: string];
  /** What would be found with these choices. Null: it cannot be said now. */
  countFor: (next: Picked) => Promise<{ total: number; counts?: FilterCounts } | null>;
  onApply: (next: Picked) => void;
  isPending?: boolean;
}

/** Long enough that a few ticks in a row are counted once. */
const WAIT_MS = 120;
/** Longer than this and a list shows its first few, with a field to find the others. */
const SHORT = 8;

/** Choices that are tried out: nothing in the list changes until they are applied. */
function useDraft({ picked, counts, total, countFor }: Filtering) {
  const [draft, setDraft] = useState<Picked | null>(null);
  const [told, setTold] = useState<{ total: number; counts?: FilterCounts } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const turn = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (next: Picked) => {
    setDraft(next);
    clearTimeout(timer.current);
    const own = ++turn.current;
    timer.current = setTimeout(async () => {
      const found = await countFor(next);
      if (own === turn.current && found) setTold(found);
    }, WAIT_MS);
  };
  const drop = () => {
    clearTimeout(timer.current);
    turn.current += 1;
    setDraft(null);
    setTold(null);
  };
  return {
    now: draft ?? picked,
    counts: { ...counts, ...told?.counts },
    total: told?.total ?? total,
    change,
    drop,
  };
}
type Draft = ReturnType<typeof useDraft>;

function Foot({
  draft,
  groups,
  filtering,
  onDone,
}: {
  draft: Draft;
  groups: FilterGroup[];
  filtering: Filtering;
  onDone: () => void;
}) {
  const [one, many] = filtering.noun;
  return (
    <>
      <Button
        variant="ghost"
        className={styles.none}
        disabled={countSet(groups, draft.now) === 0}
        onClick={() => draft.change(withoutGroups(groups, draft.now))}
      >
        Reset
      </Button>
      <Button
        variant="primary"
        className={styles.show}
        onClick={() => {
          const next = draft.now;
          onDone();
          filtering.onApply(next);
        }}
      >
        <span aria-live="polite">
          {draft.total === 0
            ? `No ${many} fit`
            : `Show ${draft.total.toLocaleString('en-IN')} ${draft.total === 1 ? one : many}`}
        </span>
      </Button>
    </>
  );
}

function PillButton({
  id,
  name,
  icon,
  text,
  isOn,
  isSort,
}: {
  id: string;
  name: string;
  icon?: IconName | undefined;
  text: { first: string; more: number } | null;
  isOn: boolean;
  isSort?: boolean | undefined;
}) {
  return (
    <button
      type="button"
      popoverTarget={id}
      aria-haspopup="dialog"
      className={styles.pill}
      data-on={isOn || undefined}
    >
      {icon ? <Icon name={icon} size="sm" /> : null}
      {text ? (
        <>
          <span>
            {isSort ? (
              <span className={styles.says}>Sort: </span>
            ) : (
              <span className="visually-hidden">{name}: </span>
            )}
            {text.first}
          </span>
          {text.more > 0 ? (
            <b>
              +{text.more}
              <span className="visually-hidden"> more</span>
            </b>
          ) : null}
        </>
      ) : (
        <span>{name}</span>
      )}
      <Icon name="down" size="sm" />
    </button>
  );
}

/** One pill: what is on, and under it the choices, which count when they are applied. */
function Pill({
  part,
  filtering,
  icon,
  isAtEnd,
  isSort,
}: {
  part: FilterPart;
  filtering: Filtering;
  icon?: IconName;
  isAtEnd?: boolean;
  /** An order: its answer stands on it also while it is the usual one. */
  isSort?: boolean;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const draft = useDraft(filtering);
  const { groups, name, note } = part;
  const on = pillText(groups, filtering.picked);
  const [first] = groups;
  const usual =
    isSort && first
      ? {
          first:
            first.options?.find(({ value }) => chosenIn(first, filtering.picked).includes(value))
              ?.label ?? name,
          more: 0,
        }
      : null;
  if (
    !on &&
    groups.every((group) => offeredIn(group, filtering.counts[group.key] ?? {}, []).length === 0)
  ) {
    return null;
  }
  return (
    <>
      <PillButton
        id={id}
        name={name}
        icon={icon}
        text={on ?? usual}
        isOn={on !== null}
        isSort={isSort}
      />
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={name}
        className={styles.panel}
        data-at-end={isAtEnd || undefined}
        onToggle={(event: ToggleEvent<HTMLDivElement>) => {
          if (event.newState === 'closed') draft.drop();
        }}
      >
        <div className={styles.body}>
          <Groups groups={groups} draft={draft} find={part.find} />
          {note ? <p className={styles.note}>{note}</p> : null}
        </div>
        <footer>
          <Foot
            draft={draft}
            groups={groups}
            filtering={filtering}
            onDone={() => panel.current?.hidePopover()}
          />
        </footer>
      </div>
    </>
  );
}

/**
 * The filters of a list in one row: a pill for each of the common ones, all of them behind the
 * last, and a way to have none. On a phone the last one stands alone.
 */
export function FilterRow({
  label,
  parts,
  sort,
  filtering,
  children,
  onReset,
}: {
  label: string;
  parts: FilterPart[];
  /** The order. It has its own pill, `SortPill`; among all the filters it comes first. */
  sort?: FilterGroup;
  filtering: Filtering;
  /** Before the parts among all the filters: a search, on a phone. */
  children?: ReactNode;
  /** What else goes when everything goes. */
  onReset?: () => void;
}) {
  const [isOpen, setOpen] = useState(false);
  const draft = useDraft(filtering);
  const groups = parts.flatMap((part) => part.groups);
  const set = countSet(groups, filtering.picked);
  const close = () => {
    setOpen(false);
    draft.drop();
  };
  const all = [...(sort ? [{ name: 'Sort by', groups: [sort] }] : []), ...parts];
  return (
    <div
      role="group"
      aria-label={label}
      className={styles.row}
      data-busy={filtering.isPending || undefined}
    >
      <Sideways className={styles.pills}>
        {parts
          .filter((part) => !part.isTucked)
          .map((part) => (
            <Pill key={part.name} part={part} filtering={filtering} />
          ))}
      </Sideways>
      <button
        type="button"
        className={`${styles.pill} ${styles.all}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setOpen(true)}
      >
        <Icon name="sliders" size="sm" />
        <span className={styles.word}>All filters</span>
        {set > 0 ? (
          <b>
            {set}
            <span className="visually-hidden"> set</span>
          </b>
        ) : null}
      </button>
      {set > 0 ? (
        <button
          type="button"
          className={styles.reset}
          onClick={() => {
            onReset?.();
            filtering.onApply(withoutGroups(groups, filtering.picked));
          }}
        >
          Reset
        </button>
      ) : null}
      <Drawer
        title="All filters"
        isOpen={isOpen}
        onClose={close}
        actions={
          <Foot
            draft={draft}
            groups={all.flatMap((part) => part.groups)}
            filtering={filtering}
            onDone={close}
          />
        }
      >
        <div className={styles.sheet}>
          {children}
          {all.map((part) => (
            <Part key={part.name} part={part} draft={draft} />
          ))}
        </div>
      </Drawer>
    </div>
  );
}

function Part({ part, draft }: { part: FilterPart; draft: Draft }) {
  const isEmpty = part.groups.every(
    (group) =>
      offeredIn(group, draft.counts[group.key] ?? {}, chosenIn(group, draft.now)).length === 0,
  );
  if (isEmpty) return null;
  return (
    <section aria-label={part.name}>
      <h3>{part.name}</h3>
      <Groups
        groups={part.groups}
        draft={draft}
        find={part.find}
        isAlone={part.groups.length === 1}
      />
      {part.note ? <p className={styles.note}>{part.note}</p> : null}
    </section>
  );
}

/** The order of a list, as one more pill. */
export function SortPill({ sort, filtering }: { sort: FilterGroup; filtering: Filtering }) {
  return (
    <div className={styles.sort}>
      <Pill
        part={{ name: 'Sort by', groups: [sort] }}
        filtering={filtering}
        icon="sort"
        isAtEnd
        isSort
      />
    </div>
  );
}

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

function Groups({
  groups,
  draft,
  find,
  isAlone,
}: {
  groups: FilterGroup[];
  draft: Draft;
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
      {isFoundNowhere ? <p className={styles.note}>Nothing here has that name.</p> : null}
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
  const row = (option: FilterOption & { count?: number }, isOn: boolean, press: () => void) => (
    <label key={option.value} className={styles.choice}>
      <input type={isMany ? 'checkbox' : 'radio'} name={name} checked={isOn} onChange={press} />
      <i aria-hidden="true">{isMany ? <Icon name="check" size="sm" /> : null}</i>
      <span>{option.label}</span>
      {option.count === undefined || group.hasNoCounts ? null : (
        <b>{option.count.toLocaleString('en-IN')}</b>
      )}
    </label>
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
      {group.any && !wanted
        ? row({ value: '', label: group.any }, chosen.length === 0, () => onChange([]))
        : null}
      {[...sections].map(([title, options]) => (
        <div key={title} role={title ? 'group' : undefined} aria-label={title || undefined}>
          {title ? <h4>{title}</h4> : null}
          {options.map((option) =>
            row(option, chosen.includes(option.value), () => pick(option.value)),
          )}
        </div>
      ))}
      {found.length === 0 && shared === undefined ? (
        <p className={styles.note}>Nothing here has that name.</p>
      ) : null}
      {isLong && !wanted && !isWhole ? (
        <Button size="sm" variant="tonal" onClick={() => setWhole(true)}>
          Show all {all.length}
        </Button>
      ) : null}
    </fieldset>
  );
}
