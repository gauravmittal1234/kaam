/** What every filter row of the app is made of. Values only, so it can be tried without a page. */

/** What is chosen, by group. */
export type Picked = Record<string, string[]>;
/** How many of the list each choice of a group would show. */
export type FilterCounts = Record<string, Record<string, number>>;

export interface FilterOption {
  value: string;
  label: string;
  /** On the pill, where it stands without its group: "Last 7 days". */
  short?: string;
}

export interface FilterGroup {
  key: string;
  legend: string;
  /** Several at once, or one of them. */
  kind: 'many' | 'one';
  /** Left out: whatever the counts name, the most first. */
  options?: FilterOption[];
  nameOf?: (value: string) => string;
  /** What is chosen while nothing is set. Of `one`: nothing, which `any` puts in words. */
  usual?: string[];
  any?: string;
  /** Offered in the order given, and also where it would find nothing. */
  isFixed?: boolean;
  /** Without `options`: those with a lower number first, whatever they find. */
  rankOf?: (value: string) => number;
  /** The heading a choice stands under, such as the country of a city. */
  sectionOf?: (value: string) => string | undefined;
  /** Groups that lose their choice when this one changes: a figure goes with its currency. */
  clears?: string[];
  /** Of a part that `isPlaces`: which kind of place these are. */
  place?: 'home' | 'everywhere' | 'country' | 'city';
  /** The country that stands first and open. */
  usualPlace?: string;
  /** Other names a choice is found by: "bangalore" for Bengaluru. */
  wordsOf?: (value: string) => string;
  /** No numbers beside the choices: an order leaves nobody out. */
  hasNoCounts?: boolean;
}

/** One pill, and one part of "All filters". */
export interface FilterPart {
  name: string;
  groups: FilterGroup[];
  note?: string;
  /** One field that finds in all the groups at once, with what it says inside. */
  find?: string;
  /** One list of places: countries that open to their cities. */
  isPlaces?: boolean;
  /** Only among all the filters. */
  isTucked?: boolean;
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value));

export const chosenIn = (group: FilterGroup, picked: Picked): string[] =>
  picked[group.key] ?? group.usual ?? [];
export const isSet = (group: FilterGroup, picked: Picked): boolean =>
  !same(chosenIn(group, picked), group.usual ?? []);

/** How many choices are on in these groups. */
export const countSet = (groups: FilterGroup[], picked: Picked): number =>
  groups.reduce(
    (sum, group) => sum + (isSet(group, picked) ? Math.max(1, chosenIn(group, picked).length) : 0),
    0,
  );

/** The same choices with these groups as they are when nothing is set. */
export const withoutGroups = (groups: FilterGroup[], picked: Picked): Picked => ({
  ...picked,
  ...Object.fromEntries(groups.map((group) => [group.key, group.usual ?? []])),
});

const labelOf = (group: FilterGroup, value: string): FilterOption =>
  group.options?.find((option) => option.value === value) ?? {
    value,
    label: group.nameOf?.(value) ?? value,
  };

/** What a pill says when something is on: the first choice, and how many more there are. */
export function pillText(
  groups: FilterGroup[],
  picked: Picked,
): { first: string; more: number } | null {
  const on = groups
    .filter((group) => isSet(group, picked))
    .flatMap((group) => chosenIn(group, picked).map((value) => labelOf(group, value)));
  const [first] = on;
  return first ? { first: first.short ?? first.label, more: on.length - 1 } : null;
}

/** The choices to offer: what would find nothing is left out, unless it is on. */
export function offeredIn(
  group: FilterGroup,
  counts: Record<string, number>,
  chosen: string[],
): (FilterOption & { count: number })[] {
  const values = group.options?.map((option) => option.value) ?? Object.keys(counts);
  const all = [...new Set([...values, ...chosen])]
    .map((value) => ({ ...labelOf(group, value), count: counts[value] ?? 0 }))
    .filter(({ value, count }) => group.isFixed || count > 0 || chosen.includes(value));
  const rank = (value: string) => group.rankOf?.(value) ?? 0;
  return group.options
    ? all
    : all.sort(
        (a, b) =>
          rank(a.value) - rank(b.value) || b.count - a.count || a.label.localeCompare(b.label),
      );
}

/** The few most common first, as the counts order them, and the rest by name. */
export const commonFirst = <Option extends FilterOption>(options: Option[], first: number) => [
  ...options.slice(0, first),
  ...options.slice(first).sort((a, b) => a.label.localeCompare(b.label)),
];
