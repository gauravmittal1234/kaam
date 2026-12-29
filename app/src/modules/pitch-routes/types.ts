/** How a pitch for one job can go out today. Safe to import from client components. */
export interface PitchRoute {
  /**
   * rolish: the job takes applications here. person, inbox: an address is known. none: no
   * address yet. closed: nothing can go to this company, or the job is gone.
   */
  kind: 'rolish' | 'person' | 'inbox' | 'none' | 'closed';
  /** It can go today. */
  isOpen: boolean;
  /** Who gets the first email. Null for every other kind. */
  to: { name: string | null; email: string } | null;
  /** Only with an address that has had its pitches for now: from when, and why. */
  opensOn: Date | null;
  reason: string | null;
  /** The company's own page for this job, where there is one. */
  applyUrl: string | null;
}

/**
 * A pitch started today can be used today: by email or on Rolish, or, with no address, with the
 * application on the company's own page.
 */
export const canStartToday = (route: PitchRoute | null | undefined): boolean =>
  route?.isOpen === true || route?.kind === 'none';

/** "5 Jan": the year is only in the way for a wait of days. */
export const shortDay = (date: Date): string =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date);

/** The route in a few words, for a card. */
export function routeText(route: PitchRoute): string {
  switch (route.kind) {
    case 'rolish':
      return 'Apply on Rolish';
    case 'person':
    case 'inbox':
      if (route.opensOn) return `Email can go from ${shortDay(route.opensOn)}`;
      return route.kind === 'inbox'
        ? 'Goes to their careers inbox'
        : `Goes to ${route.to?.name ?? 'a person there'}`;
    case 'none':
      return route.applyUrl ? 'Apply on their site' : 'No address yet';
    case 'closed':
      return 'Cannot be pitched now';
  }
}

/**
 * Where jobs stand best first and one of them cannot be pitched today, it keeps its place and
 * says why. Null: there is nothing to wait for.
 */
export const waitText = (route: PitchRoute | null | undefined): string | null =>
  !route || canStartToday(route) ? null : routeText(route);

/** The same in one sentence, on the page of the job: how a pitch for it goes out. */
export function routeLine(route: PitchRoute, companyName: string): string {
  switch (route.kind) {
    case 'rolish':
      return 'They take applications on Rolish. Your pitch goes straight to the hiring team.';
    case 'person':
    case 'inbox': {
      const who = route.kind === 'inbox' ? 'their careers inbox' : (route.to?.name ?? 'a person');
      return route.opensOn
        ? `An email to ${who} can go from ${shortDay(route.opensOn)}. You can write it today.`
        : `Your pitch goes to ${who} by email, from you.`;
    }
    case 'none':
      return route.applyUrl
        ? 'We look for an inbox while we write. If there is none, use your pitch on their page.'
        : 'We look for an inbox while we write. You can also add somebody who works there.';
    case 'closed':
      return route.reason ?? `${companyName} cannot be pitched now.`;
  }
}
