import type { ResumeFormat } from './types';

/**
 * The templates a resume comes in: who each is for, and what it puts first. How each is drawn is in
 * `pdf/templates` for the file and `components/sheet.module.css` for the screen. Safe to import from
 * client components.
 */

export const RESUME_ROLES = [
  'tech',
  'product',
  'marketing',
  'design',
  'business',
  'leadership',
  'starting',
] as const;
export type ResumeRole = (typeof RESUME_ROLES)[number];

export const ROLE_LABEL: Record<ResumeRole, string> = {
  tech: 'Tech and data',
  product: 'Product',
  marketing: 'Marketing and sales',
  design: 'Design',
  business: 'Business and operations',
  leadership: 'Leadership',
  starting: 'First job or a new field',
};

/** What each kind of role is first looked at for, in one line. */
export const ROLE_TIP: Record<ResumeRole, string> = {
  tech: 'Tools first: the first read checks for the stack.',
  product: 'Results first: what moved, and by how much.',
  marketing: 'Your numbers and your name should be hard to miss.',
  design: 'Show taste in the page itself, and link your portfolio.',
  business: 'Employers, dates and steady growth, easy to follow.',
  leadership: 'A short statement, a few large results, then the career.',
  starting: 'Lead with what you studied and what you can do.',
};

export type ResumePart =
  | 'results'
  | 'proof'
  | 'summary'
  | 'experience'
  | 'projects'
  | 'education'
  | 'achievements'
  | 'skills'
  | 'certificates'
  | 'languages';

export interface ResumeTemplate {
  label: string;
  /** One line on what makes it different. */
  note: string;
  order: ResumePart[];
  /** One column in reading order: what company websites that read resumes by machine handle best. */
  isPlain: boolean;
  /** Skills sorted into languages, tools and so on, where enough of them are known. */
  groupsSkills?: boolean;
  /** Results drawn as large figures, with this many at most. */
  tiles?: number;
}

export const TEMPLATE: Record<ResumeFormat, ResumeTemplate> = {
  classic: {
    label: 'Classic',
    note: 'One column, plain headings. The safest for company websites.',
    order: [
      'summary',
      'experience',
      'projects',
      'achievements',
      'education',
      'skills',
      'certificates',
      'languages',
    ],
    isPlain: true,
  },
  modern: {
    label: 'Modern',
    note: 'Your name in a band, with skills and education at the side.',
    order: [
      'summary',
      'experience',
      'projects',
      'achievements',
      'skills',
      'education',
      'certificates',
      'languages',
    ],
    isPlain: false,
  },
  compact: {
    label: 'Compact',
    note: 'Smaller type and tighter spacing, to fit one page.',
    order: [
      'summary',
      'skills',
      'experience',
      'projects',
      'achievements',
      'education',
      'certificates',
      'languages',
    ],
    isPlain: true,
  },
  impact: {
    label: 'Impact',
    note: 'Your strongest results with a figure come first, then your jobs.',
    order: [
      'results',
      'summary',
      'experience',
      'projects',
      'achievements',
      'skills',
      'education',
      'certificates',
      'languages',
    ],
    isPlain: true,
  },
  engineer: {
    label: 'Engineer',
    note: 'Skills come first, sorted into languages, tools and data.',
    order: [
      'summary',
      'skills',
      'experience',
      'projects',
      'education',
      'achievements',
      'certificates',
      'languages',
    ],
    isPlain: true,
    groupsSkills: true,
  },
  metrics: {
    label: 'Metrics',
    note: 'Three large figures across the top, each with its story.',
    order: [
      'results',
      'summary',
      'experience',
      'projects',
      'achievements',
      'skills',
      'education',
      'certificates',
      'languages',
    ],
    isPlain: false,
    tiles: 3,
  },
  statement: {
    label: 'Statement',
    note: 'A very large name, titles in the margin, big results.',
    order: [
      'summary',
      'results',
      'experience',
      'projects',
      'achievements',
      'skills',
      'education',
      'certificates',
      'languages',
    ],
    isPlain: false,
    tiles: 2,
  },
  studio: {
    label: 'Studio',
    note: 'A full colour side with your name, contact and skills.',
    order: [
      'summary',
      'experience',
      'projects',
      'achievements',
      'skills',
      'education',
      'certificates',
      'languages',
    ],
    isPlain: false,
  },
  consulting: {
    label: 'Consulting',
    note: 'Bookish letters, employer first, the shape consulting firms expect.',
    order: [
      'summary',
      'education',
      'experience',
      'projects',
      'achievements',
      'skills',
      'certificates',
      'languages',
    ],
    isPlain: true,
  },
  leader: {
    label: 'Leader',
    note: 'Opens with a statement, then selected results, then the career.',
    order: [
      'summary',
      'results',
      'experience',
      'projects',
      'achievements',
      'education',
      'skills',
      'certificates',
      'languages',
    ],
    isPlain: true,
  },
  timeline: {
    label: 'Timeline',
    note: 'Dates run down a line at the left, so growth is easy to see.',
    order: [
      'summary',
      'experience',
      'projects',
      'achievements',
      'education',
      'skills',
      'certificates',
      'languages',
    ],
    isPlain: false,
  },
  skills: {
    label: 'Skills first',
    note: 'Each main skill with the work that proves it, then a short job list.',
    order: [
      'summary',
      'proof',
      'experience',
      'projects',
      'achievements',
      'education',
      'skills',
      'certificates',
      'languages',
    ],
    isPlain: true,
  },
  starter: {
    label: 'First job',
    note: 'Education, projects and skills lead, in larger type that fills a page.',
    order: [
      'summary',
      'education',
      'projects',
      'skills',
      'experience',
      'achievements',
      'certificates',
      'languages',
    ],
    isPlain: true,
  },
  campus: {
    label: 'Campus',
    note: 'The placement cell shape: marks first, bands, one line for each point.',
    order: [
      'education',
      'achievements',
      'experience',
      'projects',
      'skills',
      'certificates',
      'languages',
      'summary',
    ],
    isPlain: true,
  },
};

/** The best templates for a role, best first. */
export const FOR_ROLE: Record<ResumeRole, ResumeFormat[]> = {
  tech: ['engineer', 'compact', 'metrics', 'classic', 'skills'],
  product: ['metrics', 'impact', 'modern', 'leader', 'classic'],
  marketing: ['statement', 'metrics', 'studio', 'modern', 'classic'],
  design: ['studio', 'statement', 'modern', 'timeline', 'classic'],
  business: ['consulting', 'timeline', 'impact', 'compact', 'classic'],
  leadership: ['leader', 'consulting', 'timeline', 'impact', 'classic'],
  starting: ['starter', 'campus', 'skills', 'compact', 'classic'],
};

const has = (words: string) => new RegExp(`(?:^|[^\\p{L}])(?:${words})(?![\\p{L}])`, 'iu');
/** In this order: a "Head of Marketing" is a leader before a marketer. */
const ROLE_WORDS: [ResumeRole, RegExp][] = [
  ['starting', has('student|fresher|intern|trainee|graduate|undergraduate')],
  [
    'leadership',
    has(
      'chief|ceo|cto|coo|cfo|cmo|cpo|founder|co-?founder|president|vp|svp|avp|director|head of|general manager|country manager',
    ),
  ],
  [
    'design',
    has(
      'designer|design|ux|ui|illustrator|art director|creative|animator|architect \\(interior\\)',
    ),
  ],
  ['product', has('product (?:manager|owner|lead|analyst|associate)|product management|apm|gpm')],
  [
    'marketing',
    has(
      'marketing|marketer|brand|content|seo|sem|growth|social media|copywriter|communications|sales|business development|account (?:manager|executive)|inside sales',
    ),
  ],
  [
    'tech',
    has(
      'engineer|developer|programmer|sde|sdet|devops|sre|architect|software|data|machine learning|ml|ai|cloud|security|qa|tester|full-?stack|front-?end|back-?end|android|ios',
    ),
  ],
  [
    'business',
    has(
      'operations|finance|analyst|consultant|accountant|accounts|audit|hr|human resources|recruiter|talent|supply chain|procurement|strategy|program manager|project manager|customer success|banking|manager',
    ),
  ],
];

/** The kind of role a person is in, from their own headline and latest title. Null when it says nothing. */
export function roleOf(headline: string | null, title: string | null): ResumeRole | null {
  for (const text of [headline, title]) {
    if (!text) continue;
    // A mechanical or civil engineer is not looked at for a software stack.
    const words = text.replace(
      /\b(?:mechanical|civil|electrical|chemical|production|industrial|sales) engineer(?:ing)?\b/gi,
      'operations',
    );
    const found = ROLE_WORDS.find(([, pattern]) => pattern.test(words));
    if (found) return found[0];
  }
  return null;
}
