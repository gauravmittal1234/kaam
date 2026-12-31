'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type ToggleEvent,
} from 'react';
import { Button } from './Button';
import { Groups, Places } from './FilterChoices';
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
  /** What would be found with these choices. Null: no answer came. Left out: nothing is counted. */
  countFor?: (next: Picked) => Promise<{ total: number; counts?: FilterCounts } | null>;
  onApply: (next: Picked) => void;
  isPending?: boolean;
}

/** Long enough that a few ticks in a row are counted once. */
const WAIT_MS = 120;

/** Choices that are tried out: nothing in the list changes until they are applied. */
function useDraft({ picked, counts, total, countFor }: Filtering) {
  const [draft, setDraft] = useState<Picked | null>(null);
  const [told, setTold] = useState<{ total: number; counts?: FilterCounts } | null>(null);
  const [state, setState] = useState<'counted' | 'asking' | 'failed'>('counted');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const turn = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  /** Whether an answer came. Only then may the list be asked for: without one the old list stays. */
  const ask = async (next: Picked): Promise<boolean> => {
    clearTimeout(timer.current);
    if (!countFor) return true;
    const own = ++turn.current;
    setDraft(next);
    setState('asking');
    const found = await countFor(next);
    if (own !== turn.current) return false;
    if (found) setTold(found);
    setState(found ? 'counted' : 'failed');
    return found !== null;
  };
  const change = (next: Picked) => {
    turn.current += 1;
    setDraft(next);
    setState('asking');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void ask(next), WAIT_MS);
  };
  const drop = () => {
    clearTimeout(timer.current);
    turn.current += 1;
    setDraft(null);
    setTold(null);
    setState('counted');
  };
  return {
    now: draft ?? picked,
    counts: { ...counts, ...told?.counts },
    total: told ? told.total : total,
    state,
    ask,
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
  if (draft.state === 'failed') return <Failed onAgain={() => void draft.ask(draft.now)} />;
  return (
    <>
      {countSet(groups, draft.now) === 0 ? null : (
        <button
          type="button"
          className={styles.reset}
          onClick={() => draft.change(withoutGroups(groups, draft.now))}
        >
          Reset
        </button>
      )}
      <Button
        variant="primary"
        className={styles.show}
        onClick={async () => {
          const next = draft.now;
          if (draft.state !== 'counted' && !(await draft.ask(next))) return;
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

/** No answer came. The list and what is on stay as they were. */
function Failed({ onAgain }: { onAgain: () => void }) {
  return (
    <>
      <p role="alert" className={styles.failed}>
        Could not load.
      </p>
      <Button size="sm" onClick={onAgain}>
        Try again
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
  says,
}: {
  id: string;
  name: string;
  icon?: IconName | undefined;
  text: { first: string; more: number } | null;
  isOn: boolean;
  /** Said before the answer, also to the eye: "Sort". */
  says?: string | undefined;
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
            {says ? (
              <span className={styles.says}>{says}: </span>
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
  says,
}: {
  part: FilterPart;
  filtering: Filtering;
  icon?: IconName;
  isAtEnd?: boolean;
  /** Its answer stands on it also while it is the usual one, after this word. */
  says?: string;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const draft = useDraft(filtering);
  const { groups, name, note } = part;
  const on = pillText(groups, filtering.picked);
  const [first] = groups;
  // One of a few, and nothing else to choose: the press itself is the answer.
  const only = groups.length === 1 && first?.kind === 'one' ? first : null;
  const usual =
    says && first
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
    <div className={styles.one} data-set={on !== null || undefined}>
      <PillButton
        id={id}
        name={name}
        icon={icon}
        text={on ?? usual}
        isOn={on !== null}
        says={says}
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
          {only ? (
            <OneOf
              group={only}
              filtering={filtering}
              draft={draft}
              onDone={() => panel.current?.hidePopover()}
            />
          ) : part.isPlaces ? (
            <Places groups={groups} draft={draft} find={part.find ?? 'Find a place'} note={note} />
          ) : (
            <Groups groups={groups} draft={draft} find={part.find} />
          )}
          {note && !part.isPlaces ? <p className={styles.note}>{note}</p> : null}
        </div>
        {only && draft.state !== 'failed' ? null : (
          <footer>
            <Foot
              draft={draft}
              groups={groups}
              filtering={filtering}
              onDone={() => panel.current?.hidePopover()}
            />
          </footer>
        )}
      </div>
    </div>
  );
}

/** One of a few, applied at the press. The arrow keys move along it and change nothing by themselves. */
function OneOf({
  group,
  filtering,
  draft,
  onDone,
}: {
  group: FilterGroup;
  filtering: Filtering;
  draft: Draft;
  onDone: () => void;
}) {
  const chosen = chosenIn(group, draft.now);
  const options = offeredIn(group, filtering.counts[group.key] ?? {}, chosen);
  const pick = async (values: string[]) => {
    const next = { ...filtering.picked, [group.key]: values };
    if (!(await draft.ask(next))) return;
    onDone();
    filtering.onApply(next);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const all = [...event.currentTarget.querySelectorAll('button')];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(at + step + all.length) % all.length]?.focus();
  };
  const row = (key: string, label: string, isOn: boolean, values: string[], count?: number) => (
    <button
      key={key}
      type="button"
      role="radio"
      aria-checked={isOn}
      className={styles.pick}
      onClick={() => pick(values)}
    >
      <span>{label}</span>
      {count === undefined ? null : <b>{count.toLocaleString('en-IN')}</b>}
      <Icon name="check" size="sm" />
    </button>
  );
  return (
    <div role="radiogroup" aria-label={group.legend} onKeyDown={onKeyDown}>
      {group.any ? row('', group.any, chosen.length === 0, []) : null}
      {options.map((option) =>
        row(
          option.value,
          option.label,
          chosen.includes(option.value),
          [option.value],
          group.hasNoCounts ? undefined : option.count,
        ),
      )}
    </div>
  );
}

/**
 * Only whole pills stand in the row. Those there is no room for are among all the filters, the last
 * ones first, and one that is on after all that are not.
 */
function useWholePills(line: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const pills = line.current;
    const around = pills?.parentElement?.parentElement;
    if (!pills || !around) return;
    const fit = () => {
      const all = [...pills.children] as HTMLElement[];
      for (const pill of all) pill.hidden = false;
      const goes = [
        ...all.filter((pill) => !pill.dataset.set).reverse(),
        ...all.filter((pill) => pill.dataset.set).reverse(),
      ];
      for (const pill of goes) {
        if (pills.scrollWidth <= pills.clientWidth + 1) break;
        // The one whose panel is open stays under the hand.
        if (!pill.querySelector(':popover-open')) pill.hidden = true;
      }
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(around);
    return () => watch.disconnect();
  });
}

/**
 * The filters of a list in one row: a pill for each of the common ones, those that are on first,
 * all of them behind the last, and a way to have none. On a phone the last one stands alone.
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
  const line = useRef<HTMLDivElement>(null);
  useWholePills(line);
  const [isOpen, setOpen] = useState(false);
  const draft = useDraft(filtering);
  const groups = parts.flatMap((part) => part.groups);
  const set = countSet(groups, filtering.picked);
  const isOn = (part: FilterPart) => countSet(part.groups, filtering.picked) > 0;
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
      <div ref={line} className={styles.pills}>
        {parts
          .filter((part) => !part.isTucked || isOn(part))
          .sort((a, b) => Number(isOn(b)) - Number(isOn(a)))
          .map((part) => (
            <Pill key={part.name} part={part} filtering={filtering} />
          ))}
      </div>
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
          onClick={async () => {
            const next = withoutGroups(groups, filtering.picked);
            // With no answer the panel opens and says so.
            if (!(await draft.ask(next))) return setOpen(true);
            draft.drop();
            onReset?.();
            filtering.onApply(next);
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
        {/* The keyboard starts here, not in the first field: a phone would open its keys. */}
        <div className={styles.sheet} data-autofocus tabIndex={-1}>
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
      {part.isPlaces ? (
        <Places
          groups={part.groups}
          draft={draft}
          find={part.find ?? 'Find a place'}
          note={part.note}
        />
      ) : (
        <>
          <Groups
            groups={part.groups}
            draft={draft}
            find={part.find}
            isAlone={part.groups.length === 1}
          />
          {part.note ? <p className={styles.note}>{part.note}</p> : null}
        </>
      )}
    </section>
  );
}

/** The order of a list, as one more pill. */
export function SortPill({ sort, filtering }: { sort: FilterGroup; filtering: Filtering }) {
  return (
    <div className={styles.sort} data-busy={filtering.isPending || undefined}>
      <Pill
        part={{ name: 'Sort by', groups: [sort] }}
        filtering={filtering}
        icon="sort"
        isAtEnd
        says="Sort"
      />
    </div>
  );
}

/** One setting that a page is drawn by, as the same pill: "Role type: Product". */
export function PickPill({
  name,
  options,
  value,
  onPick,
}: {
  name: string;
  options: FilterOption[];
  value: string;
  onPick: (value: string) => void;
}) {
  const group: FilterGroup = {
    key: 'pick',
    legend: name,
    kind: 'one',
    options,
    usual: [value],
    isFixed: true,
    hasNoCounts: true,
  };
  return (
    <Pill
      part={{ name, groups: [group] }}
      says={name}
      filtering={{
        picked: { pick: [value] },
        counts: {},
        total: 0,
        noun: ['', ''],
        onApply: (chosen) => {
          const [next] = chosen.pick ?? [];
          if (next && next !== value) onPick(next);
        },
      }}
    />
  );
}
