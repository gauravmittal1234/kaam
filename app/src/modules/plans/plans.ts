/**
 * What is free, what a pass adds and what it costs. The one place to change any of it.
 * Safe to import from client components.
 *
 * The prices are settled for this build (30 December 2026); the founder can still change them before
 * PLANS_OPEN_FROM is set. The reasons and the prices of others: docs/research/17-pricing.md.
 *
 * - A pass is paid for once and ends by itself. Nothing renews: a repeating payment needs an
 *   approval of its own in India, and is not built.
 * - A pass ADDS to what is free each month. It never replaces it.
 * - `extras` are for the whole pass, to use on any of its days.
 * - What was sold is copied to the purchase, so a change here never reaches a pass already bought.
 */

export type Audience = 'candidate' | 'hiring';
export type FeatureKey =
  | 'pitch'
  | 'prep'
  | 'practice_answer'
  | 'linkedin_rewrite'
  | 'role_post'
  | 'people_invite'
  | 'scorecard_role';

export interface Feature {
  key: FeatureKey;
  audience: Audience;
  /** At the head of its row. */
  label: string;
  /** "1 pitch", "2 pitches". */
  one: string;
  many: string;
  /** What one of them is, in a few words. */
  about: string;
  /** Free in each calendar month (India). */
  freePerMonth: number;
  /** What uses one up, and what never does. */
  counts: string;
  /** What is not counted, and what stays when it is used up. */
  stays: string;
  /**
   * False while nothing calls `takeOne` for it: it is then neither limited, shown nor sold. Turn
   * it on in the same change that adds the call.
   */
  isReady: boolean;
  /** It was there before plans, so who joined before them has no monthly limit on it. */
  isFromBefore: boolean;
  /** The most one is expected to cost Rolish, in paise. See COSTS below. */
  costPaise: number;
}

/**
 * COSTS, at ₹100 to the dollar (dearer than the ₹90 used elsewhere, to be careful) and with the
 * list prices in `modules/ai-spend/prices.ts`. All are estimates but the preparation, which was
 * measured. Check them against the staff desk's figures before opening.
 *
 * - pitch: $0.35 with the full case study ($0.30 before it). Sonnet, about 40,000 tokens in and 14,000 out over four calls (write, list the
 *   claims, screen, verify) is $0.22; the rest is for a second round after unsupported claims.
 * - prep: $0.26, measured: $0.22 for a company nobody asked about before, $0.04 for the person.
 * - practice_answer: $0.02. Haiku reads a spoken answer Gemini wrote down (3 minutes: $0.01).
 * - linkedin_rewrite: $0.05. Sonnet, 4,000 in and 3,000 out, once more for its check.
 * - role_post, people_invite, scorecard_role: emails and Haiku notes, rounded far up.
 */
export const FEATURES: readonly Feature[] = [
  {
    key: 'pitch',
    audience: 'candidate',
    label: 'Pitches',
    one: 'pitch',
    many: 'pitches',
    about: 'An idea page, an email and a resume for one job',
    counts:
      'Starting a pitch uses one. Changing it, sending it and trying a failed draft again do not.',
    freePerMonth: 5,
    stays:
      'Every pitch you have started stays open: edit it, send it, follow it up. Trying a failed draft again is not counted.',
    isReady: true,
    isFromBefore: true,
    costPaise: 35_00,
  },
  {
    key: 'prep',
    audience: 'candidate',
    label: 'Interview preparations',
    one: 'preparation',
    many: 'preparations',
    about: 'The company, likely questions and your own answers',
    counts: 'A preparation uses one, but never for an interview in your calendar on Rolish.',
    freePerMonth: 2,
    stays:
      'An interview that is in your calendar on Rolish can always be prepared for. It is never counted.',
    isReady: true,
    isFromBefore: true,
    costPaise: 26_00,
  },
  {
    key: 'practice_answer',
    audience: 'candidate',
    label: 'Practice answers',
    one: 'practice answer',
    many: 'practice answers',
    about: 'Answer aloud or in writing, and hear what to change',
    counts: 'Each practice answer uses one, and a practice you began can always be finished.',
    freePerMonth: 20,
    stays: 'The questions, your answers and the feedback you have stay open.',
    isReady: true,
    isFromBefore: false,
    costPaise: 2_00,
  },
  {
    key: 'linkedin_rewrite',
    audience: 'candidate',
    label: 'LinkedIn rewrites',
    one: 'LinkedIn rewrite',
    many: 'LinkedIn rewrites',
    about: 'Headline, about and job lines from your own facts',
    counts: 'A LinkedIn rewrite uses one only when the words are written.',
    freePerMonth: 1,
    stays: 'What was written for you stays, to copy whenever you like.',
    isReady: true,
    isFromBefore: false,
    costPaise: 5_00,
  },
  {
    key: 'role_post',
    audience: 'hiring',
    label: 'New roles',
    one: 'new role',
    many: 'new roles',
    about: 'Posted on Rolish and matched to people it fits',
    counts: 'Posting a role uses one. Changing, closing and opening it again do not.',
    freePerMonth: 5,
    stays:
      'Roles that are open stay open. Changing, closing and opening them again is not counted.',
    isReady: true,
    isFromBefore: true,
    costPaise: 5_00,
  },
  {
    key: 'people_invite',
    audience: 'hiring',
    label: 'Invitations',
    one: 'invitation',
    many: 'invitations',
    about: 'Ask somebody who chose to be found if they want to talk',
    counts: 'Each invitation you send uses one. Writing to who said yes does not.',
    freePerMonth: 10,
    stays: 'Invitations you have sent can still be answered, and you can write to who said yes.',
    isReady: true,
    isFromBefore: false,
    costPaise: 1_00,
  },
  {
    key: 'scorecard_role',
    audience: 'hiring',
    label: 'Roles with a scorecard',
    one: 'role with a scorecard',
    many: 'roles with a scorecard',
    about: 'One shared scorecard, and candidates side by side',
    counts: 'A role uses one when you first give it a scorecard, however many people you score.',
    freePerMonth: 2,
    stays: 'Scorecards you have started can always be filled in and read.',
    isReady: true,
    isFromBefore: false,
    costPaise: 2_00,
  },
];

export type Extras = Partial<Record<FeatureKey, number>>;

export interface Plan {
  key: string;
  audience: Audience;
  name: string;
  days: number;
  /** What the buyer pays in all. Whether tax is inside it: TAX_LINE. */
  pricePaise: number;
  extras: Extras;
}

/** A unit test refuses any plan whose full use could cost more than it brings in. */
export const PLANS: readonly Plan[] = [
  {
    key: 'candidate-30',
    audience: 'candidate',
    name: '30-day pass',
    days: 30,
    pricePaise: 999_00,
    extras: { pitch: 12, prep: 5, practice_answer: 40, linkedin_rewrite: 4 },
  },
  {
    key: 'candidate-90',
    audience: 'candidate',
    name: '90-day pass',
    days: 90,
    pricePaise: 2_499_00,
    extras: { pitch: 33, prep: 14, practice_answer: 110, linkedin_rewrite: 11 },
  },
  {
    key: 'hiring-30',
    audience: 'hiring',
    name: '30-day team pass',
    days: 30,
    pricePaise: 2_999_00,
    extras: { role_post: 15, people_invite: 60, scorecard_role: 15 },
  },
  {
    key: 'hiring-90',
    audience: 'hiring',
    name: '90-day team pass',
    days: 90,
    pricePaise: 7_499_00,
    extras: { role_post: 45, people_invite: 200, scorecard_role: 45 },
  },
];

/**
 * TO BE WRITTEN BY THE FOUNDER with an accountant, for example "Includes 18% GST". No company is
 * registered yet, so nothing may be said about tax. While it is null the pages say only that the
 * price is the whole amount, and a receipt says that it is not a tax invoice.
 */
export const TAX_LINE: string | null = null;

/** Decision 723. Staff decide each one; see `/staff/plans`. */
export const REFUND_DAYS = 7;
export const REFUND_LINE = `A pass nobody has used is refunded in full if you ask within ${REFUND_DAYS} days of paying.`;

/** What nobody is ever asked to pay for. Shown on the page, so keep it true. */
export const ALWAYS_FREE: Record<Audience, { title: string; text: string }[]> = {
  candidate: [
    { title: 'Your data', text: 'Read, copy and delete everything you put in or were given.' },
    { title: 'Finding jobs', text: 'Matches, their scores, and jobs you add yourself.' },
    { title: 'Your resume', text: 'Every template, the review, and your resume on the web.' },
    {
      title: 'Sending and replies',
      text: 'Every pitch you started, its follow-ups, every answer.',
    },
    { title: 'Interviews and offers', text: 'Times, reminders, comparing and answering an offer.' },
    { title: 'People', text: 'Your network and your groups.' },
  ],
  hiring: [
    { title: 'Everyone who applies', text: 'Each idea, email and resume, with no cap.' },
    { title: 'Talking to them', text: 'Messages, interviews and offers.' },
    { title: 'Roles that are open', text: 'Change, close and open them again.' },
    { title: 'Your whole team', text: 'Every colleague with a checked work email.' },
  ],
};

export const REMIND_DAYS_BEFORE = 5;

/**
 * The founding offer: what one 90-day team pass adds, twice, over six months, for nothing. The
 * number of places is also a check in the database (`founding_places`): change both or neither.
 */
export const FOUNDING = {
  places: 100,
  months: 6,
  plan: 'hiring-90',
  /** Six months hold two passes of 90 days. */
  passes: 2,
  /** Working days, Monday to Friday, in which each applicant gets an answer. */
  replyDays: 5,
  /** Longer than for a bought pass: a team has to plan for it. */
  remindDaysBefore: 14,
} as const;

export function foundingExtras(): Extras {
  const extras = planOf(FOUNDING.plan)?.extras ?? {};
  return Object.fromEntries(
    Object.entries(extras).map(([key, count]) => [key, count * FOUNDING.passes]),
  );
}

// --- the way back to the work ------------------------------------------------------------

/** Where work can stop at a limit. Any other path is dropped: it comes from the address bar. */
const WORK_PATHS: { path: RegExp; label: string }[] = [
  { path: /^\/pitches\/new\?role=[1-9]\d{0,9}$/, label: 'Go on with your pitch' },
  { path: /^\/prep\/new$/, label: 'Go on with your preparation' },
  { path: /^\/prep\/practice$/, label: 'Go on practising' },
  { path: /^\/resume\/linkedin$/, label: 'Go on with your LinkedIn profile' },
  { path: /^\/hiring\/roles\/new$/, label: 'Go on with your role' },
  { path: /^\/hiring\/people(\?role=[1-9]\d{0,9})?$/, label: 'Go on finding people' },
  { path: /^\/hiring\/roles\/[1-9]\d{0,9}$/, label: 'Go on with your scorecard' },
];

export function workAt(path: unknown): { href: string; label: string } | null {
  if (typeof path !== 'string') return null;
  const work = WORK_PATHS.find((one) => one.path.test(path));
  return work ? { href: path, label: work.label } : null;
}

export const plansHome = (audience: Audience): string =>
  audience === 'hiring' ? '/hiring/plans' : '/plans';

/** The page to choose on, which keeps the way back to the work. */
export const choosePath = (audience: Audience, back?: string): string =>
  `${plansHome(audience)}/choose${workAt(back) ? `?back=${encodeURIComponent(back as string)}` : ''}`;

// --- reading the lists -------------------------------------------------------------

export const readyFeatures = (audience: Audience): Feature[] =>
  FEATURES.filter((feature) => feature.audience === audience && feature.isReady);

export function featureOf(key: FeatureKey): Feature {
  const feature = FEATURES.find((one) => one.key === key);
  if (!feature) throw new Error(`There is no feature called ${key}.`);
  return feature;
}

export const plansFor = (audience: Audience): Plan[] =>
  PLANS.filter((plan) => plan.audience === audience);

export const planOf = (key: string): Plan | undefined => PLANS.find((plan) => plan.key === key);

/** "12 pitches", "5 preparations": what a pass adds, in the order of the page. */
export const addsOf = (audience: Audience, extras: Extras): string[] =>
  readyFeatures(audience).flatMap((feature) => {
    const count = extras[feature.key] ?? 0;
    return count > 0 ? [countOf(feature, count)] : [];
  });

export const countOf = (feature: Pick<Feature, 'one' | 'many'>, count: number): string =>
  `${count} ${count === 1 ? feature.one : feature.many}`;

// --- what a plan brings in and costs -------------------------------------------------

/** 18% GST taken as inside the price: the worst case until an accountant has answered. */
const TAX = 0.18;
/** Razorpay's 2% and the GST on it. */
const GATEWAY = 0.02 * 1.18;

export const netPaise = (pricePaise: number): number =>
  Math.floor(pricePaise / (1 + TAX) - pricePaise * GATEWAY);

/** Everything the pass adds, used to the last one. */
export const fullUseCostPaise = (plan: Plan): number =>
  Object.entries(plan.extras).reduce(
    (sum, [key, count]) => sum + featureOf(key as FeatureKey).costPaise * count,
    0,
  );

// --- how much would I need? ----------------------------------------------------------

export interface Need {
  /** Of the main thing: pitches, new roles. */
  perWeek: number;
  weeks: number;
}

/** Where each one comes from, week by week in the order they are used. */
export type Source = 'free' | 'pass' | 'none';
export const WEEKS_IN_MONTH = 4;

/** Free starts again every four weeks here; a pass covers only the whole weeks it runs. */
export function drawNeed(audience: Audience, need: Need, plan: Plan | null): Source[][] {
  const [feature] = readyFeatures(audience);
  if (!feature) return [];
  let free = 0;
  let pass = plan?.extras[feature.key] ?? 0;
  const passWeeks = plan ? Math.floor(plan.days / 7) : 0;
  return Array.from({ length: need.weeks }, (_, week) => {
    if (week % WEEKS_IN_MONTH === 0) free = feature.freePerMonth;
    return Array.from({ length: need.perWeek }, (): Source => {
      if (free > 0) {
        free -= 1;
        return 'free';
      }
      if (week < passWeeks && pass > 0) {
        pass -= 1;
        return 'pass';
      }
      return 'none';
    });
  });
}

export interface Answer {
  /** `short`: more than any one pass holds; `plan` is then the largest. */
  kind: 'free' | 'plan' | 'short';
  plan: Plan | null;
  total: number;
  free: number;
  pass: number;
  /** Week by week, for the picture. */
  weeks: Source[][];
}

/** The least that covers a search: free where that is enough, else the cheapest pass that does. */
export function whatCovers(audience: Audience, need: Need): Answer {
  const plans = plansFor(audience).sort((a, b) => a.pricePaise - b.pricePaise);
  const tries = [null, ...plans].map((plan) => {
    const weeks = drawNeed(audience, need, plan);
    const count = (source: Source) => weeks.flat().filter((one) => one === source).length;
    return { plan, weeks, free: count('free'), pass: count('pass'), none: count('none') };
  });
  const found = tries.find((one) => one.none === 0) ?? tries[tries.length - 1];
  if (!found) throw new Error('There is nothing to choose from.');
  const { none, ...rest } = found;
  return {
    kind: none > 0 ? 'short' : found.plan ? 'plan' : 'free',
    total: need.perWeek * need.weeks,
    ...rest,
  };
}
