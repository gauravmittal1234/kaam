import { ENGAGEMENT_LABEL, engagementText, workKindOf, type Engagement } from '@/lib/engagement';
import { familyByName, isSameWork } from '@/lib/title-words';
import type { Preferences } from '@/modules/profile';
import { indiaCityOf, type MatchableRole } from '@/modules/roles';
import { scoreCeiling, type Dimension, type MatchReason, type ReasonKind } from './types';
import { asksText, isForFreshers, levelFor, readYears, yearsText, type YearsAsked } from './years';

/**
 * Scores one role for one candidate with fixed rules. No AI, no randomness: the same
 * inputs always give the same score and the same reasons, and every point is explained.
 *
 * The posting's text is only ever searched for words. Nothing in it can change a rule.
 */

export const WEIGHTS: Record<Dimension, number> = {
  title: 35,
  skills: 20,
  seniority: 15,
  location: 15,
  engagement: 10,
  industry: 5,
  funding_stage: 5,
  company_size: 5,
  pay: 10,
};

export interface ScoreInput {
  /** `years`: whole years of work. Null or left out: the profile does not say. */
  profile: { skills: string[]; years?: number | null };
  preferences: Preferences;
  /** The candidate's own minimum, whole rupees a year. Never written into a reason. */
  minimumPayInr: number | null;
  role: MatchableRole;
  company: { industry: string | null; fundingStage: string | null; sizeBand: string | null };
  /** What `readSkills` found, when the posting was read before: its text is not searched again. */
  reading?: SkillReading;
  /** What `readYears` found, for the same reason. Null: the posting does not say. */
  asks?: YearsAsked | null;
}

/** Which of somebody's skills a posting names, and which common ones it names that they lack. */
export interface SkillReading {
  found: string[];
  lacking: string[];
}

export interface ScoreResult {
  score: number;
  isOutsidePreferences: boolean;
  reasons: MatchReason[];
  /** The same without the pay comparison: nothing in it depends on the private minimum. */
  scoreWithoutPay: number;
  isOutsideWithoutPay: boolean;
}

// ---------------------------------------------------------------------------
// Kind of role
// ---------------------------------------------------------------------------

/** Checked in order; the first that fits wins, so the narrower kinds come first. */
const FAMILIES: [string, RegExp][] = [
  [
    'design',
    /\b(designer|ux|ui|user experience|design (lead|manager|director)|head of design|illustrator|creative director)\b/,
  ],
  ['legal', /\b(legal|counsel|attorney|paralegal|compliance)\b/],
  [
    'people',
    /\b(recruit(er|ing|ment)|talent|hr|hrbp|human resources|people (ops|operations|partner))\b/,
  ],
  [
    'finance',
    /\b(financ\w*|accountant|accounting|controller|tax|treasury|audit\w*|fp&a|payroll|collections|underwrit\w*)/,
  ],
  [
    'data',
    /\b(data scien\w*|data analy\w*|analytics|analyst|machine learning|ml|business intelligence|bi)\b/,
  ],
  [
    'engineering',
    /\b(engineer\w*|developer|sde|sdet|swe|mts|member of technical staff|programmer|architect|devops|sre|qa|tester|tech(nical)? lead)\b/,
  ],
  [
    'product',
    /\b(product (manager|owner|lead|management|ops|operations|director|head)|(head|director|vp|chief) of product|vp,? product|chief product|group product|apm|gpm)\b/,
  ],
  ['marketing', /\b(marketing|growth|brand|content|seo|communications|demand gen\w*|community)\b/],
  [
    'customer',
    /\b(customer (success|support|experience|service)|support|implementation|onboarding|technical account)\b/,
  ],
  [
    'sales',
    /\b(sales|account (executive|manager|director)|key accounts? manage\w*|kam|business development|bdr|sdr|partnerships?|revenue|pre-?sales)\b/,
  ],
  [
    'operations',
    /\b(operations|program manager|project manager|chief of staff|strategy|supply chain|logistics|procurement)\b/,
  ],
];

/** "SDE3" and "SDE-3" are "sde 3": one spelling for every rule below. */
const spaced = (title: string) =>
  title.toLowerCase().replace(/\b(sde|sdet|swe|mts)[-_]?(?=[1-5iv]+\b)/g, '$1 ');

export function roleFamilyOf(title: string): string | null {
  // Names used in India come first: an "accounts executive" is not an account executive.
  const named = familyByName(title);
  if (named) return named;
  const text = spaced(title);
  for (const [family, pattern] of FAMILIES) if (pattern.test(text)) return family;
  return familyByName(title, true);
}

// ---------------------------------------------------------------------------
// Level
// ---------------------------------------------------------------------------

export const LEVEL_NAMES = [
  'Internship',
  'Junior',
  'Mid',
  'Senior',
  'Lead or staff',
  'Director',
  'Executive',
] as const;

const LEVELS: [number, RegExp][] = [
  [6, /\b(vp|svp|evp|vice president|chief|c[eotfmp]o|general manager)\b/],
  [5, /\b(director|head of|head)\b/],
  [4, /\b(lead|staff|principal|group|engineering manager)\b/],
  // A graduate engineer trainee or management trainee has a full-time job.
  [0, /\b(intern|internship|apprentice|(summer|industrial) trainee)\b/],
  [3, /\b(senior|sr|architect)\b/],
  [1, /\b(junior|jr|associate|assistant(?! manager)|entry|trainee|graduate|fresher)\b/],
];

/**
 * The number after the name of a job: "SDE 3", "Software Engineer II", "Analyst (III)". Not a
 * number of years, openings or anything else that is counted.
 */
const NUMBERED =
  /\b(?:sde|sdet|swe|mts|engineer|developer|programmer|analyst|scientist|designer|manager|consultant|specialist|tester|accountant|writer|pm|qa|(?:in|of) test|technical staff) ?[-–—,(/]? ?(iii|ii|iv|i|v|[1-5])\b(?! ?(?:[-–—+.,/]|to\b) ?\d| ?\+| ?(?:years?|yrs?|months?|days?|positions?|openings?|roles?|vacanc\w+|x|shifts?)\b)/;
/** "Software Engineer, Payments III": Roman, and the last word. */
const NUMBERED_LAST = /\b(?:engineer|developer|analyst|scientist|designer)\b.* (iii|ii|iv)\)?$/;
const LEVEL_OF_NUMBER: Record<string, number> = {
  ...{ i: 1, ii: 2, iii: 3, iv: 4, v: 4 },
  ...{ 1: 1, 2: 2, 3: 3, 4: 4, 5: 4 },
};

/** 0 (internship) to 6 (executive). A title with no level word or number is mid (2). */
export function levelOf(title: string): number {
  const text = spaced(title).replace(/\s+/g, ' ').trim();
  // Here "staff" is everybody, not a level.
  const words = text.replace(/\bmembers? of (?:the )?technical staff\b/, 'mts');
  for (const [level, pattern] of LEVELS) if (pattern.test(words)) return level;
  const number = (NUMBERED.exec(words) ?? NUMBERED_LAST.exec(words))?.[1];
  return number === undefined ? 2 : (LEVEL_OF_NUMBER[number] ?? 2);
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

const LEVEL_WORDS = new Set(
  'senior sr junior jr lead staff principal associate assistant head director vp chief intern internship trainee group i ii iii iv 1 2 3 4 of and the for in at to a an'.split(
    ' ',
  ),
);

function coreTokens(title: string): string[] {
  return [
    ...new Set(
      spaced(title)
        .replace(/\b(?:sde|swe)\b/g, 'software engineer')
        .split(/[^a-z0-9+#&]+/)
        .filter((token) => token && !LEVEL_WORDS.has(token)),
    ),
  ];
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * One pattern per term, built once. Scoring asks the same eighty or so questions of every
 * role, and building a pattern costs far more than using it.
 */
const PATTERNS = new Map<string, RegExp>();
const PATTERNS_MAX = 5000;

const buildPattern = (term: string, exact: boolean) =>
  exact
    ? new RegExp(`(?<![A-Za-z0-9+#.-])${escape(term)}(?![A-Za-z0-9+#-])`)
    : new RegExp(`(?<![a-z0-9+#])${escape(term.toLowerCase())}(?![a-z0-9+#])`);

function patternFor(term: string, exact: boolean): RegExp {
  const key = `${exact ? 'x' : 'i'}:${term}`;
  let pattern = PATTERNS.get(key);
  if (!pattern) {
    pattern = buildPattern(term, exact);
    // Candidates' own skill names end up here too: the store is kept to a fixed size.
    if (PATTERNS.size >= PATTERNS_MAX) PATTERNS.clear();
    PATTERNS.set(key, pattern);
  }
  return pattern;
}

/** Whole-word search. Very short names ("Go", "R", "C") must match exactly, letter case included. */
export function mentions(
  haystack: string,
  haystackLower: string,
  term: string,
  pattern = patternFor,
): boolean {
  const cleaned = term.trim();
  if (!cleaned) return false;
  return cleaned.length <= 2
    ? pattern(cleaned, true).test(haystack)
    : pattern(cleaned, false).test(haystackLower);
}

/**
 * Different names for one skill, in small letters. Having any of a group is having the skill:
 * a gap that is not one costs trust in the whole score.
 */
const SAME_SKILL: string[][] = [
  [
    'a/b testing',
    'ab testing',
    'a/b tests',
    'experiment design',
    'experimentation',
    'split testing',
  ],
  ['golang', 'go'],
  ['javascript', 'js'],
  ['typescript', 'ts'],
  ['postgresql', 'postgres'],
  ['kubernetes', 'k8s'],
  ['aws', 'amazon web services'],
  ['gcp', 'google cloud', 'google cloud platform'],
  ['ci/cd', 'continuous integration'],
  ['machine learning', 'ml'],
];
export const namesOf = (skill: string): string[] => {
  const name = skill.trim().toLowerCase();
  return SAME_SKILL.find((group) => group.includes(name)) ?? [name];
};

/** Whether a text names this skill, under any of its names. */
export const namesSkill = (
  text: string,
  lower: string,
  skill: string,
  pattern = patternFor,
): boolean =>
  // Two letters are looked for only as they are written: "go" is also a word.
  [skill, ...namesOf(skill).filter((name) => name.length > 2)].some((name) =>
    mentions(text, lower, name, pattern),
  );

/** The same question about a stranger's skill: nothing of it is kept once it is answered. */
export const namesSkillUnkept = (text: string, skill: string): boolean =>
  namesSkill(text, text.toLowerCase(), skill, buildPattern);

/** Common skills a posting may name. Used only to point out what the profile lacks. */
const SKILL_VOCABULARY = [
  'Python',
  'Java',
  'JavaScript',
  'TypeScript',
  'Golang',
  'Rust',
  'C++',
  'C#',
  'Ruby',
  'PHP',
  'Kotlin',
  'Swift',
  'Scala',
  'SQL',
  'NoSQL',
  'PostgreSQL',
  'MySQL',
  'MongoDB',
  'Redis',
  'Kafka',
  'Spark',
  'Hadoop',
  'Airflow',
  'dbt',
  'Snowflake',
  'BigQuery',
  'Redshift',
  'Tableau',
  'Power BI',
  'Looker',
  'Excel',
  'AWS',
  'Azure',
  'GCP',
  'Docker',
  'Kubernetes',
  'Terraform',
  'Jenkins',
  'Linux',
  'Git',
  'React',
  'Angular',
  'Vue',
  'Node.js',
  'Django',
  'Flask',
  'Spring Boot',
  '.NET',
  'GraphQL',
  'Microservices',
  'Machine learning',
  'Deep learning',
  'NLP',
  'PyTorch',
  'TensorFlow',
  'Data modeling',
  'ETL',
  'A/B testing',
  'Figma',
  'Sketch',
  'User research',
  'Wireframing',
  'Prototyping',
  'Agile',
  'Scrum',
  'Jira',
  'Salesforce',
  'HubSpot',
  'SEO',
  'SEM',
  'Google Analytics',
  'Content marketing',
  'CRM',
  'Forecasting',
  'Financial modelling',
  'Financial modeling',
  'GST',
  'Tally',
  'SAP',
  'Stakeholder management',
];

/** Tools with the name of an everyday word: only with a capital, and not at the head of advice. */
const EVERYDAY = new Map(
  ['Sketch', 'Excel', 'Spark', 'Swift', 'React', 'Rust', 'Git', 'Looker'].map((skill) => [
    skill,
    new RegExp(`(?<![A-Za-z0-9])${skill}(?![A-Za-z0-9])(?! (?:at|in|by|to|with|quickly)\\b)`),
  ]),
);

/** The common skills a text names, in the order of the vocabulary. */
export function commonSkillsIn(text: string): string[] {
  const lower = text.toLowerCase();
  return SKILL_VOCABULARY.filter(
    (skill) => EVERYDAY.get(skill)?.test(text) ?? mentions(text, lower, skill),
  );
}

/** The common skills a text asks for that somebody does not list, under any of their names. */
export function skillsLacking(text: string, skills: string[]): string[] {
  const have = new Set(skills.flatMap(namesOf));
  return commonSkillsIn(text).filter((skill) => !have.has(skill.toLowerCase()));
}

/**
 * The text of a posting that skills are looked for in. Many list who invested in them, and one
 * of those funds carries the name of a skill.
 */
const wordsOf = (role: Pick<MatchableRole, 'title' | 'descriptionText'>) =>
  `${role.title}\n${role.descriptionText}`.replace(/\bSalesforce Ventures\b/gi, '');

export function readSkills(
  role: Pick<MatchableRole, 'title' | 'descriptionText'>,
  skills: string[],
): SkillReading {
  const text = wordsOf(role);
  const lower = text.toLowerCase();
  return {
    found: skills.filter((skill) => namesSkill(text, lower, skill)),
    lacking: skillsLacking(text, skills),
  };
}

const list = (values: string[]) => values.join(', ');

// ---------------------------------------------------------------------------
// Years of work
// ---------------------------------------------------------------------------

/** What is left of a score when two years are missing. Each further year takes some more. */
const REACH_SHORT = 0.75;
const REACH_PER_YEAR = 0.1;
const REACH_LEAST = 0.4;
/** Somebody with many years, in a job that names an upper end far below them. */
const REACH_OVER = 0.9;
/** "5+ years" gives no upper end: this many more is still such a job. */
const OPEN_END = 5;

/** "Asks for 5 years. You have 4.", "Open to freshers. You have 2 years." */
const yearsReason = (asks: YearsAsked, years: number) =>
  `${asksText(asks)} You have ${
    years === 0 ? 'less than a year' : isForFreshers(asks) ? yearsText(years) : years
  }.`;

/** One year short is a small gap. Two or more is a job for somebody else, however well it fits. */
function compareYears(
  asks: YearsAsked,
  years: number,
): { share: number; kind: 'fit' | 'gap'; reachOf: number } {
  const short = asks.min - years;
  if (short >= 2) {
    const reachOf = Math.max(REACH_LEAST, REACH_SHORT - REACH_PER_YEAR * (short - 2));
    return { share: 0, kind: 'gap', reachOf };
  }
  if (short === 1) return { share: 0.6, kind: 'gap', reachOf: 1 };
  const over = years - (asks.max ?? asks.min + OPEN_END);
  if (over <= 2) return { share: 1, kind: 'fit', reachOf: 1 };
  if (over <= 4) return { share: 0.5, kind: 'gap', reachOf: 1 };
  return { share: 0.2, kind: 'gap', reachOf: asks.max === null ? 1 : REACH_OVER };
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export function scoreRole(input: ScoreInput): ScoreResult {
  const { preferences, role, company } = input;
  const reasons: MatchReason[] = [];
  let earned = 0;
  let possible = 0;
  /** Under 1 when the job is for somebody with clearly more, or far fewer, years of work. */
  let reach = 1;
  const add = (dimension: Dimension, share: number | null, kind: ReasonKind, text: string) => {
    reasons.push({ kind, dimension, text });
    // `null`: nothing to compare, so the dimension is left out of the total.
    if (share !== null) {
      possible += WEIGHTS[dimension];
      earned += WEIGHTS[dimension] * share;
    }
  };

  // --- Title and kind of role -------------------------------------------------
  const family = roleFamilyOf(role.title);
  const roleTokens = new Set(coreTokens(role.title));
  let bestTitle = { share: 0, wanted: '', covered: 0 };
  for (const wanted of preferences.roleTitles) {
    const tokens = coreTokens(wanted);
    const shared = tokens.length
      ? tokens.filter((token) => roleTokens.has(token)).length / tokens.length
      : 0;
    // Another name for the same job counts nearly as much as the name itself.
    const covered = shared < 0.9 && isSameWork(wanted, role.title) ? 0.9 : shared;
    const wantedFamily = roleFamilyOf(wanted);
    let share: number;
    if (family && wantedFamily) share = family === wantedFamily ? 0.5 + 0.5 * covered : 0;
    else share = covered >= 0.5 ? covered * (family || wantedFamily ? 0.8 : 1) : 0;
    if (share > bestTitle.share) bestTitle = { share, wanted, covered };
  }
  if (bestTitle.share === 0) {
    add(
      'title',
      0,
      'outside',
      `Not a kind of role you asked for. You asked for: ${list(preferences.roleTitles)}.`,
    );
  } else if (bestTitle.covered === 1) {
    add(
      'title',
      bestTitle.share,
      'fit',
      `The title is close to “${bestTitle.wanted}”, a role you asked for.`,
    );
  } else if (family) {
    add(
      'title',
      bestTitle.share,
      'fit',
      `The same kind of work (${family}) as the roles you asked for, under a different title.`,
    );
  } else {
    add(
      'title',
      bestTitle.share,
      'fit',
      `The title shares words with “${bestTitle.wanted}”, a role you asked for.`,
    );
  }

  // --- Skills -----------------------------------------------------------------
  const skills = input.profile.skills;
  const reading = input.reading ?? readSkills(role, skills);
  if (skills.length === 0) {
    add('skills', null, 'note', 'Your profile lists no skills, so skills were not compared.');
  } else {
    const { found } = reading;
    const share = Math.min(1, found.length / Math.min(4, skills.length));
    if (found.length > 0) {
      add(
        'skills',
        share,
        'fit',
        `Mentions ${found.length} of your skills: ${list(found.slice(0, 6))}.`,
      );
    } else {
      add('skills', 0, 'gap', 'The posting mentions none of the skills in your profile.');
    }
  }
  const lacking = reading.lacking.slice(0, 5);
  if (lacking.length > 0) {
    reasons.push({
      kind: 'gap',
      dimension: 'skills',
      text: `The posting mentions ${list(lacking)}, which ${lacking.length === 1 ? 'is' : 'are'} not in your profile.`,
    });
  }

  // --- Years of work, and level by the title where they are not known -----------
  const years = input.profile.years ?? null;
  const asks = input.asks === undefined ? readYears(role) : input.asks;
  if (asks && years !== null) {
    const { share, kind, reachOf } = compareYears(asks, years);
    reach = reachOf;
    add('seniority', share, kind, yearsReason(asks, years));
  } else {
    const level = levelOf(role.title);
    const name = LEVEL_NAMES[level] as string;
    const wantedLevels = preferences.roleTitles.map(levelOf);
    // Somebody who asked for that level by name knows best, unless they have only just started.
    const isTooHigh =
      years !== null &&
      level - levelFor(years) >= 2 &&
      (years < 2 || !wantedLevels.includes(level));
    if (isTooHigh) {
      reach = REACH_SHORT;
      add('seniority', 0, 'gap', `${name} level, usual for more years than you have.`);
    } else if (wantedLevels.length > 0) {
      const nearest = wantedLevels.reduce((best, each) =>
        Math.abs(each - level) < Math.abs(best - level) ? each : best,
      );
      const distance = Math.abs(nearest - level);
      if (distance === 0) {
        add('seniority', 1, 'fit', `${name} level, the same as a role you asked for.`);
      } else {
        add(
          'seniority',
          distance === 1 ? 0.6 : distance === 2 ? 0.2 : 0,
          'gap',
          `${name} level, which is ${level < nearest ? 'below' : 'above'} the roles you asked for (${(LEVEL_NAMES[nearest] as string).toLowerCase()}).`,
        );
      }
    }
    if (asks) {
      add(
        'seniority',
        null,
        'note',
        `${asksText(asks)} Your profile does not say how many you have.`,
      );
    } else if (years !== null) {
      add('seniority', null, 'note', 'The posting does not say how many years.');
    }
  }
  if (reach < 1) {
    const gap = reasons.find((each) => each.dimension === 'seniority');
    if (gap) gap.isFar = true;
  }

  // --- Place ------------------------------------------------------------------
  const wantedCities = preferences.locations.map((place) => indiaCityOf(place) ?? place);
  const wantedKeys = new Set(wantedCities.map((city) => city.toLowerCase()));
  const sharedCities = role.indiaCities.filter((city) => wantedKeys.has(city.toLowerCase()));
  const asked = wantedCities.length ? `You asked for ${list(preferences.locations)}` : '';
  if (sharedCities.length > 0) {
    add('location', 1, 'fit', `In ${list(sharedCities)}, one of your places.`);
  } else if (role.isRemoteIndia && preferences.isOpenToRemote) {
    add('location', 1, 'fit', 'Remote within India, and you are open to remote.');
  } else if (role.isRemoteUnclear && preferences.isOpenToRemote) {
    add(
      'location',
      0.5,
      'note',
      'Remote, but the posting does not say from which countries. Check before you apply.',
    );
  } else if (role.namedPlaces?.length === 0 && !role.isInIndia && !role.isRemoteUnclear) {
    // Only a job the candidate added can come without a place.
    add('location', null, 'note', 'The posting does not say where the work is. Check first.');
  } else if (role.isInIndia && role.indiaCities.length === 0 && !role.isRemoteIndia) {
    add('location', 0.5, 'note', 'In India, but the posting names no city we recognise.');
  } else {
    const where = role.indiaCities.length
      ? `In ${list(role.indiaCities)}`
      : role.isRemoteIndia
        ? 'Remote within India'
        : role.namedPlaces?.length
          ? `In ${list(role.namedPlaces)}`
          : 'Remote, with no country named';
    const wanted = [asked, preferences.isOpenToRemote ? '' : 'are not open to remote']
      .filter(Boolean)
      .join(' and ');
    add('location', 0, 'outside', `${where}. ${wanted || 'You asked for remote roles only'}.`);
  }

  // --- Kind of work: only what the posting says --------------------------------
  const stated = role.engagement ? engagementText(role.engagement, role.contractMonths) : null;
  const isRateWork = role.engagement === 'contract' || role.engagement === 'project';
  if (preferences.engagements.length === 0) {
    if (role.engagement === 'contract') {
      add(
        'engagement',
        null,
        'note',
        `This is a ${(stated as string).toLowerCase()}, not a full-time job.`,
      );
    } else if (role.engagement === 'project') {
      add('engagement', null, 'note', 'This is a one-off project, not a full-time job.');
    }
  } else if (stated === null) {
    add(
      'engagement',
      null,
      'note',
      'The posting does not say if it is full time, a contract or a project. Check before you apply.',
    );
  } else if (preferences.engagements.includes(role.engagement as Engagement)) {
    add('engagement', 1, 'fit', `${stated}, a kind of work you asked for.`);
  } else {
    const wanted = preferences.engagements
      .map((kind) => ENGAGEMENT_LABEL[kind as Engagement].toLowerCase())
      .join(' or ');
    add('engagement', 0, 'outside', `${stated}. You asked for ${wanted}.`);
  }

  // --- Company preferences: compared only when both sides are known -------------
  const soft: [Dimension, string[], string | null, (value: string) => string, string][] = [
    [
      'industry',
      preferences.industries,
      company.industry,
      (v) => `${v}, an industry you prefer.`,
      'Industry',
    ],
    [
      'funding_stage',
      preferences.fundingStages,
      company.fundingStage,
      (v) => `Company stage is ${v}, which you prefer.`,
      'Company stage',
    ],
    [
      'company_size',
      preferences.companySizes,
      company.sizeBand,
      (v) => `Company size is ${v} people, which you prefer.`,
      'Company size',
    ],
  ];
  for (const [dimension, wanted, actual, fitText, label] of soft) {
    if (wanted.length === 0) continue;
    if (actual === null) {
      add(dimension, null, 'note', `${label} is not known, so it was not compared.`);
    } else if (wanted.includes(actual)) {
      add(dimension, 1, 'fit', fitText(actual));
    } else {
      add(dimension, 0, 'gap', `${label} is ${actual}. You prefer ${list(wanted)}.`);
    }
  }

  const total = () =>
    possible > 0
      ? Math.min(scoreCeiling(reasons), Math.round((100 * reach * earned) / possible))
      : 0;
  const isOutside = () => reasons.some((reason) => reason.kind === 'outside');
  const withoutPay = { scoreWithoutPay: total(), isOutsideWithoutPay: isOutside() };

  // --- Pay: only what the posting states, only in rupees -------------------------
  const pay = role.pay;
  if (pay && input.minimumPayInr !== null) {
    const perYear = pay.interval === 'year' ? 1 : pay.interval === 'month' ? 12 : null;
    const top = pay.max ?? pay.min;
    const kind = workKindOf({ ...role, payInterval: pay.interval });
    if (isRateWork) {
      // A rate for some months or one project says nothing about a year's salary.
      add(
        'pay',
        null,
        'note',
        'Pay is a rate for this piece of work, so it was not compared with your yearly minimum.',
      );
    } else if (kind === 'other') {
      add(
        'pay',
        null,
        'note',
        'This is not posted as full-time work, so its pay was not compared with your yearly minimum.',
      );
    } else if (kind === null && pay.interval === 'month') {
      add(
        'pay',
        null,
        'note',
        'The posting does not say if this is full-time work, so its monthly pay was not compared with your yearly minimum.',
      );
    } else if (pay.currency !== 'INR') {
      add(
        'pay',
        null,
        'note',
        `Pay is posted in ${pay.currency}, so it was not compared with your minimum.`,
      );
    } else if (perYear === null || top === null) {
      add(
        'pay',
        null,
        'note',
        'Pay is not posted per year or per month, so it was not compared with your minimum.',
      );
    } else if (top * perYear >= input.minimumPayInr) {
      add('pay', 1, 'fit', 'The posted pay range reaches your minimum.');
    } else if (pay.max === null) {
      // "From ₹18L": a starting figure says nothing about where the range ends.
      add(
        'pay',
        null,
        'note',
        'The posting gives only a starting figure for pay, so it was not compared with your minimum.',
      );
    } else {
      add('pay', 0, 'outside', 'The top of the posted pay range is below your minimum.');
    }
  }

  return {
    score: total(),
    isOutsidePreferences: isOutside(),
    reasons,
    ...withoutPay,
  };
}

/** How a posting's stated pay compares with a figure, by the rules the matches use. */
export function postedPayVerdict(role: ScoreInput['role'], lowestPayInr: number) {
  return scoreRole({
    profile: { skills: [] },
    preferences: {
      roleTitles: [],
      locations: [],
      isOpenToRemote: true,
      industries: [],
      fundingStages: [],
      companySizes: [],
      engagements: [],
      noticePeriodDays: null,
      isSaved: true,
    },
    minimumPayInr: lowestPayInr,
    role,
    company: { industry: null, fundingStage: null, sizeBand: null },
  }).reasons.find((reason) => reason.dimension === 'pay')?.kind;
}
