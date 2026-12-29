/** What the address of the market page may change. Never pay, and nothing taken from the profile. */
export interface Asked {
  /** Null: as in their preferences. */
  roles: string[] | null;
  cities: string[] | null;
  isRemote: boolean | null;
  years: number | null;
  /** Pay of one level up and down too. */
  isWide: boolean;
}

export const MOST_ROLES = 3;
export const MOST_CITIES = 6;
export const MOST_YEARS = 40;

export function marketHref(asked: Asked): string {
  const query = new URLSearchParams();
  for (const role of asked.roles ?? []) query.append('role', role);
  for (const city of asked.cities ?? []) query.append('city', city);
  if (asked.cities?.length === 0) query.set('remote', 'only');
  else if (asked.isRemote !== null) query.set('remote', asked.isRemote ? 'yes' : 'no');
  if (asked.years !== null) query.set('years', String(asked.years));
  if (asked.isWide) query.set('levels', 'wide');
  const text = query.toString();
  return `/market${text ? `?${text}` : ''}`;
}

export const isChanged = (asked: Asked) =>
  asked.roles !== null || asked.cities !== null || asked.isRemote !== null || asked.years !== null;
