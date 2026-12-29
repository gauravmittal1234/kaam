/** How many are compared at once, and the address of it. Safe in client components. */
export const FEWEST_COMPARED = 2;
export const MOST_COMPARED = 4;

/** Only the numbers of the applications: no name is ever in an address. */
export const compareHref = (applicationIds: number[]) =>
  `/hiring/applicants/compare?with=${applicationIds.join('.')}`;
export const comparedFrom = (raw: string | undefined): number[] =>
  /^\d{1,9}(\.\d{1,9}){1,9}$/.test(raw ?? '') ? (raw as string).split('.').map(Number) : [];
