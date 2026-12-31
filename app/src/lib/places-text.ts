/**
 * The places of a role in one line. Names with a comma of their own are told apart by "or", and
 * a country they share is said once: "Dubai or Abu Dhabi, United Arab Emirates".
 */
export function placesText(names: string[]): string {
  if (!names.some((name) => name.includes(','))) return names.join(', ');
  const ends = new Set(names.map((name) => name.slice(name.lastIndexOf(','))));
  const [end = ''] = ends;
  return ends.size === 1 && names.length > 1 && end.startsWith(',')
    ? `${names.map((name) => name.slice(0, -end.length)).join(' or ')}${end}`
    : names.join(' or ');
}
