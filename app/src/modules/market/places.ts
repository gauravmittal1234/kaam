import type { CatalogueJob } from '@/modules/job-search';
import { INDIA_CITIES, knownPlace } from '@/modules/roles';

/** Places of the market by the names they are asked by: "Pune", "London", "United Kingdom". */

/** Is a job in this place? A place we do not know has none. */
export function placeTest(place: string): (job: CatalogueJob) => boolean {
  const known = knownPlace(place);
  if (!known) return () => false;
  const { name, abroad } = known;
  if (!abroad) return (job) => job.cities.includes(name);
  return abroad.kind === 'city'
    ? (job) => job.citiesAbroad.includes(abroad.as)
    : (job) => job.countries.includes(abroad.as);
}

/** In any of them. */
export function placesTest(places: string[]): (job: CatalogueJob) => boolean {
  const tests = places.map(placeTest);
  return (job) => tests.some((isThere) => isThere(job));
}

export const isAbroad = (place: string): boolean => Boolean(knownPlace(place)?.abroad);

/** Every place abroad that open jobs name and somebody can ask for, the most common first. */
export function placesAbroadIn(jobs: CatalogueJob[]): string[] {
  const counts = new Map<string, number>();
  for (const job of jobs) {
    for (const place of [...job.citiesAbroad, ...job.countries])
      if (place !== 'India') counts.set(place, (counts.get(place) ?? 0) + 1);
  }
  const names = [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .flatMap(([place]) => knownPlace(place)?.name ?? []);
  const india = new Set<string>(INDIA_CITIES);
  return [...new Set(names)].filter((name) => !india.has(name));
}
