import {
  NEW_FOR_DAYS,
  tipMark,
  TIPS_AGAIN,
  type CandidateFacts,
  type Facts,
  type HiringFacts,
  type TipView,
} from './types';

/**
 * Every tip there is: who it is for, where it stands, when it is no longer of use, and its
 * words. The order is the order on a page: the first that applies is the only one shown.
 *
 * To add one, add it here. The control needs no change if a selector finds it; else give it
 * `data-tip="the-id"`. Words: say what is not on the screen already. Title up to 5 words, text
 * up to 16, and true for everybody who can see it.
 */
interface TipOf<F extends Facts> extends TipView {
  who: F['kind'];
  /** They have already used what it is about. */
  isUsed: (facts: F) => boolean;
}
export type Tip = TipOf<CandidateFacts> | TipOf<HiringFacts>;

export const TIPS: readonly Tip[] = [
  {
    id: 'job-score',
    who: 'candidate',
    path: '/matches',
    anchor: '[data-testid="match-row"] [data-testid="match-score"]',
    use: '[data-testid="match-row"] a',
    title: 'Best fits come first',
    text: 'The number is how well your profile and wishes match the job, out of 100.',
    isUsed: (facts) => facts.hasPitch || facts.sent > 0,
  },
  {
    id: 'job-pitch',
    who: 'candidate',
    path: '/matches/:id',
    // On a phone the button is in the bar at the foot.
    anchor: ':is([data-tip="job-pitch"], [data-phone-only]) button',
    title: 'Start here when you like it',
    text: 'We draft an email, a case study and a resume for this job. Nothing is sent.',
    isUsed: (facts) => facts.hasPitch || facts.sent > 0,
  },
  {
    id: 'pitch-parts',
    who: 'candidate',
    path: '/pitches/:id',
    anchor: '#tab-email',
    use: '[role="tablist"]:has(#tab-email) [role="tab"]',
    title: 'Three parts, all yours to edit',
    text: 'Read each one first. Nothing goes until you approve it and press Send.',
    isUsed: (facts) => facts.sent > 0,
  },
  {
    id: 'application-stage',
    who: 'candidate',
    path: '/tracker/:id',
    anchor: 'ol[aria-label="Stage"]:has(button)',
    title: 'Keep this up to date',
    text: 'After a call or an interview, press the stage you reached.',
    isUsed: () => false,
  },
  {
    id: 'resume-review',
    who: 'candidate',
    path: '/resume',
    anchor: 'main a[href="/resume/review"]',
    title: 'See what to make stronger',
    text: 'Review goes through your resume and shows what to improve.',
    isUsed: () => false,
  },
  {
    id: 'plan-goal',
    who: 'candidate',
    path: '/progress',
    anchor: 'input[type="range"]',
    title: 'Set your own pace',
    text: 'Drag it, and the plan shows where that pace leads.',
    isUsed: (facts) => facts.hasGoal,
  },
  {
    id: 'role-found',
    who: 'hiring',
    path: '/hiring/roles/:id',
    anchor: 'main a[href$="/edit"]',
    title: 'You can change it any time',
    text: 'Candidates find this role in their jobs, and read it as it is now.',
    isUsed: (facts) => facts.applicants > 0,
  },
  {
    id: 'applicant-board',
    who: 'hiring',
    path: '/hiring/applicants',
    query: { name: 'view', value: 'board' },
    anchor: '[data-testid="applicant-card"]',
    title: 'Open a person to move them',
    text: 'You choose the stage there, and see what they are told before it happens.',
    isUsed: () => false,
  },
  {
    id: 'applicant-answer',
    who: 'hiring',
    path: '/hiring/applicants',
    anchor: '[data-tip="applicant-answer"] :is(a, button)',
    title: 'Answer from here',
    text: 'They are told the stage they reached. Your notes stay with your team.',
    isUsed: (facts) => facts.answered > 0,
  },
  {
    id: 'applicant-stage',
    who: 'hiring',
    path: '/hiring/applications/:id',
    anchor: '[data-tip="applicant-stage"]',
    title: 'Every stage is in here',
    text: 'Move them on, back or out. You see what they are told first.',
    isUsed: () => false,
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;
export const isNew = (joinedAt: Date, now: Date): boolean =>
  now.getTime() - joinedAt.getTime() < NEW_FOR_DAYS * DAY_MS;

/** The tips this person may still see, on any page. The browser shows one a page at most. */
export function tipsFor(
  facts: Facts,
  marks: ReadonlySet<string>,
  { joinedAt, now }: { joinedAt: Date; now: Date },
): TipView[] {
  const isAgain = marks.has(TIPS_AGAIN);
  if (!isAgain && !isNew(joinedAt, now)) return [];
  return TIPS.filter((tip) => {
    if (tip.who !== facts.kind || marks.has(tipMark(tip.id))) return false;
    return isAgain || !(tip.isUsed as (facts: Facts) => boolean)(facts);
  }).map(({ id, path, query, anchor, use, title, text }) => ({
    id,
    path,
    ...(query ? { query } : {}),
    anchor,
    ...(use ? { use } : {}),
    title,
    text,
  }));
}

/** Whether a page is the one a tip belongs to. */
export function isTipOn(tip: TipView, pathname: string, query: URLSearchParams): boolean {
  const pattern = new RegExp(`^${tip.path.replaceAll(':id', '\\d+')}$`);
  return pattern.test(pathname) && (!tip.query || query.get(tip.query.name) === tip.query.value);
}
