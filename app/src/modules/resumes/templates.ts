import type { ResumeFormat, Special } from './types';

/**
 * The types a resume comes in: who each is for, when to leave it, and what it needs that a profile
 * does not hold. How each is drawn is in `layout/templates`. Why these and no others:
 * `docs/research/16-resume-types.md`. Safe to import from client components.
 */

export const STORIES = [
  'steady',
  'change',
  'first',
  'numbers',
  'making',
  'academic',
  'leading',
  'government',
  'abroad',
] as const;
export type Story = (typeof STORIES)[number];
export const STORY: Record<Story, { label: string; tip: string }> = {
  steady: { label: 'Steady career', tip: 'One job led to the next. Let the dates do the work.' },
  change: {
    label: 'Change or comeback',
    tip: 'A new field, or time away. Lead with what carries over.',
  },
  first: { label: 'First job', tip: 'Study, projects and marks before work.' },
  numbers: { label: 'Showing numbers', tip: 'You can count what you did, so it is counted first.' },
  making: { label: 'Things I made', tip: 'The work itself is the argument.' },
  academic: { label: 'Research and teaching', tip: 'Publications, posts and teaching, in full.' },
  leading: { label: 'Leading people', tip: 'Posts held and results, for a board to read.' },
  government: { label: 'Government forms', tip: 'Numbered, complete and signed.' },
  abroad: { label: 'Going abroad', tip: 'What employers outside India expect to see.' },
};

/** What a type has a place for and a profile does not. A name in `Special`, or a part typed beside it. */
export type Need = keyof Special | 'photo' | 'aim' | 'projects' | 'marks' | 'languages';

export interface ResumeTemplate {
  label: string;
  /** What makes it different, in one line. */
  note: string;
  /** Whom it suits, and when to choose another. */
  suits: string;
  avoid: string;
  /** Read top to bottom, with every job a plain block: what online forms handle best. */
  isPlain: boolean;
  /** Its own story first. */
  stories: Story[];
  needs: Need[];
}

export const TEMPLATE: Record<ResumeFormat, ResumeTemplate> = {
  classic: {
    label: 'Classic',
    note: 'Newest job first, one plain column.',
    suits: 'Anyone with a steady run of jobs, and every company website.',
    avoid: 'Your best work was long ago, or your last job is not what you want next.',
    isPlain: true,
    stories: ['steady', 'government', 'abroad'],
    needs: [],
  },
  harvard: {
    label: 'Campus classic',
    note: 'Study at the top, centred headings, employer before title.',
    suits: 'Consulting, finance and banks, and people a few years out of college.',
    avoid: 'Your degree is old or says little about the job.',
    isPlain: true,
    stories: ['steady', 'first', 'abroad'],
    needs: ['responsibilities'],
  },
  sidebar: {
    label: 'Side column',
    note: 'A coloured side holds contact, skills and study. Work runs beside it.',
    suits: 'A page a person opens from an email.',
    avoid: 'An online form will read it: a machine can mix the two columns.',
    isPlain: false,
    stories: ['steady'],
    needs: [],
  },
  timeline: {
    label: 'Timeline',
    note: 'Years down the left, joined by a line.',
    suits: 'Showing growth, year after year, without gaps.',
    avoid: 'There is a gap you would rather explain in words.',
    isPlain: false,
    stories: ['steady'],
    needs: [],
  },
  combination: {
    label: 'Results, then jobs',
    note: 'Your strongest lines and skills in a panel, then the history.',
    suits: 'People with proof from more than one job for the same kind of role.',
    avoid: 'You have only one job to draw from.',
    isPlain: false,
    stories: ['change', 'steady', 'leading'],
    needs: [],
  },
  targeted: {
    label: 'Made for one job',
    note: 'A table: what they ask for, and where you have done it.',
    suits: 'One job you really want.',
    avoid: 'You will send the same file to many companies.',
    isPlain: false,
    stories: ['change', 'steady'],
    needs: ['aim'],
  },
  skills: {
    label: 'By skill',
    note: 'Work told under each skill. Jobs become a short table.',
    suits: 'Moving to a new field with skills that carry over.',
    avoid: 'Your last job is close to the one you want. Many recruiters look for dates first.',
    isPlain: false,
    stories: ['change'],
    needs: [],
  },
  returner: {
    label: 'Coming back',
    note: 'Says you are ready first, and gives the break its own dated entry.',
    suits: 'Returning after care, study, health or travel.',
    avoid: 'The gap was only a few months.',
    isPlain: false,
    stories: ['change'],
    needs: ['next', 'pause'],
  },
  defence: {
    label: 'Leaving the services',
    note: 'Each service role beside what it means in a company.',
    suits: 'Officers and soldiers moving to a company.',
    avoid: 'You are applying inside the services.',
    isPlain: false,
    stories: ['change', 'government'],
    needs: ['service', 'next', 'responsibilities'],
  },
  starter: {
    label: 'First steps',
    note: 'A wide head, study and skills at the left, projects before jobs.',
    suits: 'Students and people in their first year of work.',
    avoid: 'You have three years of work or more.',
    isPlain: false,
    stories: ['first'],
    needs: ['next', 'projects', 'marks'],
  },
  campus: {
    label: 'Placement',
    note: 'Marks in a table, then positions of responsibility, on one page.',
    suits: 'Campus placements and internships.',
    avoid: 'Your college gives its own form. Use that one.',
    isPlain: false,
    stories: ['first'],
    needs: ['schooling', 'marks', 'responsibilities', 'projects'],
  },
  bschool: {
    label: 'Business school grid',
    note: 'One ruled grid: labels at the left, years at the right.',
    suits: 'MBA placements, and anyone asked for one page of facts.',
    avoid: 'You want room to explain.',
    isPlain: false,
    stories: ['numbers', 'first'],
    needs: ['schooling', 'marks', 'responsibilities'],
  },
  metrics: {
    label: 'Big numbers',
    note: 'Three large figures across the top.',
    suits: 'Product, growth and operations people with clear results.',
    avoid: 'Fewer than two of your lines have a number.',
    isPlain: false,
    stories: ['numbers'],
    needs: [],
  },
  scorecard: {
    label: 'Targets and results',
    note: 'Target, result and share met, period by period.',
    suits: 'Sales, collections and account managers.',
    avoid: 'Your targets are confidential.',
    isPlain: false,
    stories: ['numbers'],
    needs: ['targets'],
  },
  charts: {
    label: 'Drawn',
    note: 'Your years as bars, and your changes as small charts.',
    suits: 'Analysts, and roles where showing data is the job.',
    avoid: 'An online form will read it: charts are pictures to a machine.',
    isPlain: false,
    stories: ['numbers', 'making'],
    needs: [],
  },
  stories: {
    label: 'Three or four stories',
    note: 'A few pieces of work told whole: the problem, what you did, what came of it.',
    suits: 'Roles where how you think matters more than how many jobs you had.',
    avoid: 'You are asked for a full history.',
    isPlain: false,
    stories: ['making', 'leading', 'numbers'],
    needs: ['stories'],
  },
  projects: {
    label: 'Project list',
    note: 'A numbered list of work, with who it was for and when.',
    suits: 'Civil, site and IT services people who move from project to project.',
    avoid: 'You did one steady job.',
    isPlain: false,
    stories: ['making'],
    needs: ['projects'],
  },
  freelance: {
    label: 'For hire',
    note: 'What you are hired for, who has hired you, then each engagement.',
    suits: 'Freelancers, consultants and contractors.',
    avoid: 'You want a permanent job and never worked for yourself.',
    isPlain: false,
    stories: ['making'],
    needs: ['clients', 'next'],
  },
  engineer: {
    label: 'Engineer',
    note: 'Tools sorted by kind at the top, then work and projects, tight.',
    suits: 'Software, data and hardware roles.',
    avoid: 'Your tools are not what you are hired for.',
    isPlain: true,
    stories: ['making', 'steady'],
    needs: ['projects'],
  },
  columns: {
    label: 'Two columns',
    note: 'Narrow facts at the left, work at the right, thin letters.',
    suits: 'Early engineers and designers with many small facts.',
    avoid: 'An online form will read it.',
    isPlain: false,
    stories: ['making', 'first'],
    needs: ['projects', 'languages'],
  },
  portfolio: {
    label: 'Portfolio cover',
    note: 'A very large name, your links, and each job as a numbered plate.',
    suits: 'Designers, writers and film people with work to show.',
    avoid: 'You have no link to show.',
    isPlain: false,
    stories: ['making'],
    needs: ['projects'],
  },
  leader: {
    label: 'For a board',
    note: 'Posts held, selected results, then the career, in ruled rows.',
    suits: 'Heads, directors and founders.',
    avoid: 'You lead no one yet.',
    isPlain: false,
    stories: ['leading'],
    needs: ['responsibilities'],
  },
  biography: {
    label: 'Biography',
    note: 'One page in sentences, as someone else would introduce you.',
    suits: 'Speakers, board seats, partners and event pages.',
    avoid: 'A job asks for a resume. Send this beside one.',
    isPlain: false,
    stories: ['leading', 'academic'],
    needs: ['publications'],
  },
  academic: {
    label: 'Academic CV',
    note: 'Every post, paper and course, as long as it needs to be.',
    suits: 'Research, teaching and fellowships.',
    avoid: 'A company job. Use a one or two page type.',
    isPlain: false,
    stories: ['academic'],
    needs: ['research', 'publications', 'teaching'],
  },
  licence: {
    label: 'Licence first',
    note: 'Registrations with numbers and dates before anything else.',
    suits: 'Nurses, pharmacists, teachers, pilots, electricians and drivers.',
    avoid: 'Your work needs no licence.',
    isPlain: false,
    stories: ['steady', 'abroad'],
    needs: ['licences'],
  },
  biodata: {
    label: 'Government bio-data',
    note: 'Numbered fields, oldest job first, a declaration and a place to sign.',
    suits: 'Deputation and public sector posts that ask for a bio-data.',
    avoid: 'The notice has its own form. Copy these answers into it.',
    isPlain: false,
    stories: ['government'],
    needs: ['personal', 'schooling', 'marks'],
  },
  european: {
    label: 'European CV',
    note: 'Labels in a left margin, language levels in a table.',
    suits: 'Jobs and study in Europe.',
    avoid: 'They ask for the official Europass file. This is not it.',
    isPlain: false,
    stories: ['abroad'],
    needs: ['languages', 'personal', 'photo'],
  },
  gulf: {
    label: 'Gulf CV',
    note: 'Nationality, visa and languages under your name, then the work.',
    suits: 'The Emirates, Saudi Arabia, Qatar and nearby.',
    avoid: 'The company says to leave personal details out.',
    isPlain: true,
    stories: ['abroad'],
    needs: ['personal', 'languages', 'photo'],
  },
  handbill: {
    label: 'One-page flyer',
    note: 'Three results, what to ask you about, and how to reach you.',
    suits: 'Job fairs, meetups and a friend who offers to pass it on.',
    avoid: 'A job asks for a resume.',
    isPlain: false,
    stories: ['leading', 'making'],
    needs: ['next'],
  },
  letter: {
    label: 'Letter and resume',
    note: 'A short letter, then the plain resume behind it.',
    suits: 'A named person, or a job that asks for a cover letter.',
    avoid: 'The form has its own box for the letter.',
    isPlain: true,
    stories: ['change', 'steady'],
    needs: ['letter', 'aim'],
  },
};

/** The kinds of role a person's own words can place them in. */
export type ResumeRole =
  'tech' | 'product' | 'marketing' | 'design' | 'business' | 'leadership' | 'starting';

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
