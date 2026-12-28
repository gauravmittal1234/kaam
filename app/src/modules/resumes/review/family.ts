import type { Family } from './types';

/** What kind of work a title names, and what readers of that kind of resume look for. */

const TITLES: [Family, RegExp][] = [
  ['first', /\b(?:intern|internship|trainee|apprentice|fresher|student|graduate)\b/i],
  [
    'design',
    /\b(?:designer|ux|ui|user experience|design (?:lead|manager|director)|head of design|illustrator|art director)\b/i,
  ],
  [
    'people',
    /\b(?:recruit(?:er|ing|ment)|talent acquisition|hr|hrbp|human resources?|people (?:ops|operations|partner))\b/i,
  ],
  [
    'finance',
    /\b(?:financ\w*|accountant|accounts (?:executive|manager|officer)|accounting|controller|tax\w*|treasury|audit\w*|fp&a|payroll|chartered)\b/i,
  ],
  [
    'product',
    /\b(?:product (?:manager|owner|lead|management|analyst|head|director)|(?:head|director|vp|chief) of product|chief product|apm|gpm)\b/i,
  ],
  [
    'tech',
    /\b(?:engineer\w*|developer|sde|swe|programmer|architect|devops|sre|qa|tester|tech(?:nical)? lead|data (?:scien\w*|analy\w*)|machine learning|ml|bi)\b/i,
  ],
  [
    'marketing',
    /\b(?:marketing|growth|brand|content|seo|sem|communications?|social media|copywriter|community)\b/i,
  ],
  [
    'sales',
    /\b(?:sales|account (?:executive|manager)|business development|bd[er]|sdr|partnerships?|relationship manager|inside sales)\b/i,
  ],
  [
    'operations',
    /\b(?:operations|ops|program(?:me)? manager|project manager|supply chain|logistics|procurement|warehouse|store manager|customer (?:success|support|service|care)|business analyst|chief of staff)\b/i,
  ],
];

export function familyOf(title: string): Family | null {
  return TITLES.find(([, pattern]) => pattern.test(title))?.[0] ?? null;
}

interface LinkWanted {
  label: string;
  title: string;
  why: string;
  weight: number;
  /** Whether a link already on the resume is one. */
  isIt: (host: string) => boolean;
}
const LINKEDIN = /(?:^|\.)linkedin\.com$/;
const CODE =
  /(?:^|\.)(?:github|gitlab|bitbucket|kaggle|huggingface|stackoverflow|leetcode)\.(?:com|org|co)$/;
const SOCIAL = /(?:^|\.)(?:linkedin|facebook|x|twitter|instagram|github)\.com$/;

/** The one link a reader of this kind of resume opens first. */
export function linkWanted(family: Family | null): LinkWanted {
  switch (family) {
    case 'design':
      return {
        label: 'Link to your portfolio',
        title: 'Add your portfolio',
        why: 'For a design job, your work is looked at before your words.',
        weight: 84,
        isIt: (host) => !SOCIAL.test(host),
      };
    case 'tech':
      return {
        label: 'Link to your GitHub or your own site',
        title: 'Add a link to your code',
        why: 'Technical readers like to see something you have built.',
        weight: 44,
        isIt: (host) => CODE.test(host) || !SOCIAL.test(host),
      };
    default:
      return {
        label: 'Link to your LinkedIn profile',
        title: 'Add your LinkedIn link',
        why: 'Most recruiters look you up there. A link takes them to the right person.',
        weight: 38,
        isIt: (host) => LINKEDIN.test(host) || !SOCIAL.test(host),
      };
  }
}
